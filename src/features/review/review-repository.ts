import type { Table } from 'dexie';
import type { WorkspaceDatabase } from '../../db/database';
import { database } from '../../db/instance';
import type {
  ReviewAnswers,
  ReviewReminder,
  WeeklyReview,
} from '../../db/models';
import { workspaceWriteLockName } from '../../db/workspace-identifiers';
import {
  addDays,
  deviceClock,
  firstLocalDate,
  lastLocalDate,
  localToday,
  readLocalDate,
} from '../../shared/lib/local-date';
import type { DayClock, LocalDate } from '../../shared/lib/local-date';
import { reviewTrends, weeklyLookBack } from '../planning/progress-summary';
import { NotesRepository } from '../notes/notes-repository';
import {
  defaultReviewReminder,
  focusLabels,
  reviewAnswers,
  reviewWeek,
  weekLabel,
} from './review-domain';
import { reviewDocument } from './review-export';

export class ReviewConflict extends Error {
  constructor() {
    super(
      'This review changed in another tab. Copy your writing before reloading.',
    );
  }
}

export class ReviewRepository {
  private notes: NotesRepository;

  constructor(
    private db: WorkspaceDatabase,
    private clock: DayClock = deviceClock,
  ) {
    this.notes = new NotesRepository(db);
  }

  read(workspaceId: string, week: LocalDate) {
    return this.db.weeklyReviews.get([workspaceId, week]);
  }

  async isDone(workspaceId: string, week: LocalDate) {
    return (await this.read(workspaceId, week))?.status === 'completed';
  }

  editor(workspaceId: string, week: LocalDate) {
    return this.db.transaction(
      'r',
      [this.db.weeklyReviews, this.db.reviewCheckpoints],
      async () => {
        const review = await this.read(workspaceId, week);
        const checkpoint = await this.db.reviewCheckpoints.get([
          workspaceId,
          week,
        ]);
        const recovered =
          review?.status === 'draft' &&
          checkpoint?.reviewId === review.reviewId &&
          checkpoint?.revision === review.revision
            ? checkpoint.answers
            : undefined;
        return { review, recovered };
      },
    );
  }

  start(workspaceId: string, day: LocalDate) {
    if (!readLocalDate(day)) throw new Error('Choose a valid date.');
    const weekStart = reviewWeek(day);
    return this.write(workspaceId, [], async () => {
      const existing = await this.read(workspaceId, weekStart);
      if (existing) return existing;
      if (weekStart > reviewWeek(localToday(this.clock))) {
        throw new Error('Choose this week or an earlier week.');
      }
      const now = this.clock.now().toISOString();
      const review: WeeklyReview = {
        ...reviewAnswers(),
        workspaceId,
        weekStart,
        reviewId: crypto.randomUUID(),
        status: 'draft',
        revision: 0,
        createdAt: now,
        updatedAt: now,
      };
      await this.db.weeklyReviews.add(review);
      return review;
    });
  }

  stage(review: WeeklyReview, answers: ReviewAnswers) {
    const { workspaceId, weekStart, reviewId, revision } = review;
    return this.write(
      workspaceId,
      [],
      async () => {
        const saved = await this.require(review);
        if (saved.status !== 'draft') throw new ReviewConflict();
        await this.db.reviewCheckpoints.put({
          workspaceId,
          weekStart,
          reviewId,
          revision,
          answers: reviewAnswers(answers),
        });
      },
      false,
    );
  }

  update(review: WeeklyReview, answers: ReviewAnswers) {
    return this.write(review.workspaceId, [], async () => {
      const saved = await this.require(review);
      if (saved.status !== 'draft') throw new ReviewConflict();
      return this.put({ ...saved, ...reviewAnswers(answers) });
    });
  }

  complete(review: WeeklyReview) {
    return this.write(review.workspaceId, this.summaryTables(), async () => {
      const saved = await this.require(review);
      if (saved.status === 'completed') return saved;
      const { records, createdAt } = await this.activity(review.workspaceId);
      const lookBack = weeklyLookBack(
        records,
        saved.weekStart,
        localToday(this.clock),
        this.clock.timeZone(),
        createdAt,
      );
      return this.put({
        ...saved,
        status: 'completed',
        completedAt: this.clock.now().toISOString(),
        snapshot: {
          lookBack,
          focusGoals: focusLabels(saved.focusGoalIds, records.goals),
        },
      });
    });
  }

  reopen(review: WeeklyReview) {
    return this.write(review.workspaceId, [], async () => {
      const saved = await this.require(review);
      return saved.status === 'draft'
        ? saved
        : this.put({ ...saved, status: 'draft', completedAt: undefined });
    });
  }

  delete(review: WeeklyReview) {
    return this.write(review.workspaceId, [], async () => {
      const { workspaceId, weekStart } = await this.require(review);
      await this.db.reviewCheckpoints.delete([workspaceId, weekStart]);
      await this.db.weeklyReviews.delete([workspaceId, weekStart]);
    });
  }

  async history(workspaceId: string, before?: LocalDate, size = 12) {
    const rows = await this.db.weeklyReviews
      .where('[workspaceId+weekStart]')
      .between(
        [workspaceId, firstLocalDate],
        [workspaceId, before ?? lastLocalDate],
        true,
        !before,
      )
      .reverse()
      .limit(size + 1)
      .toArray();
    return {
      rows: rows.slice(0, size),
      next: rows.length > size ? rows[size - 1]?.weekStart : undefined,
    };
  }

  async searchRecords(workspaceId: string) {
    const [reviews, goals] = await Promise.all([
      this.inWorkspace(this.db.weeklyReviews, workspaceId),
      this.inWorkspace(this.db.goals, workspaceId),
    ]);
    return reviews
      .map(({ weekStart, focusGoalIds, snapshot, status }) => ({
        weekStart,
        focusGoals:
          status === 'completed' && snapshot
            ? snapshot.focusGoals
            : focusLabels(focusGoalIds, goals),
      }))
      .sort((a, b) => b.weekStart.localeCompare(a.weekStart));
  }

  lookBack(workspaceId: string, week: LocalDate, today: LocalDate) {
    return this.db.transaction('r', this.summaryTables(), async () => {
      const { records, createdAt } = await this.activity(workspaceId);
      return weeklyLookBack(
        records,
        week,
        today,
        this.clock.timeZone(),
        createdAt,
      );
    });
  }

  trends(workspaceId: string, today: LocalDate) {
    const latest = reviewWeek(today);
    return this.db.transaction(
      'r',
      [...this.summaryTables(), this.db.weeklyReviews],
      async () => {
        const [data, reviews] = await Promise.all([
          this.activity(workspaceId),
          this.db.weeklyReviews
            .where('[workspaceId+weekStart]')
            .between(
              [workspaceId, addDays(latest, -49)],
              [workspaceId, latest],
              true,
              true,
            )
            .toArray(),
        ]);
        const snapshots = new Map(
          reviews.flatMap(({ weekStart, status, snapshot }) =>
            status === 'completed' && snapshot
              ? [[weekStart, snapshot.lookBack] as const]
              : [],
          ),
        );
        return reviewTrends(
          data.records,
          today,
          this.clock.timeZone(),
          data.createdAt,
          snapshots,
        );
      },
    );
  }

  saveNote(review: WeeklyReview) {
    return this.write(
      review.workspaceId,
      [this.db.notes, this.db.noteFolders],
      async () => {
        const saved = await this.require(review);
        if (saved.status !== 'completed' || !saved.snapshot)
          throw new Error('Complete this review before saving a note.');
        const existing = await this.db.notes
          .where('[workspaceId+reviewWeekStart]')
          .equals([review.workspaceId, review.weekStart])
          .first();
        if (existing?.trashedAt)
          throw new Error(
            'This review note is in Trash. Restore it from Notes to open it.',
          );
        if (existing) return { noteId: existing.noteId, existing: true };
        const label = 'Weekly Reviews';
        const folders = await this.notes.folders(review.workspaceId);
        const folder =
          folders.find(
            ({ parentId, name }) =>
              !parentId &&
              name.normalize('NFKC').toLocaleLowerCase() ===
                label.toLocaleLowerCase(),
          ) ?? (await this.notes.saveFolder(review.workspaceId, label, null));
        const note = await this.notes.create(review.workspaceId, {
          title: weekLabel(review.weekStart),
          folderId: folder.folderId,
          reviewWeekStart: review.weekStart,
          bodyJson: reviewDocument(saved, saved.snapshot),
        });
        return { noteId: note.noteId, existing: false };
      },
    );
  }

  setReminder(change: Partial<ReviewReminder>) {
    const settings = this.db.deviceSettings;
    return this.db.transaction('rw', settings, async () => {
      const device = await settings.get('device');
      if (!device) throw new Error('Device settings are unavailable.');
      const reviewReminder = {
        ...(device.reviewReminder ?? defaultReviewReminder),
        ...change,
      };
      if (
        !Number.isInteger(reviewReminder.day) ||
        reviewReminder.day < 0 ||
        reviewReminder.day > 6
      )
        throw new Error('Choose a day from Monday through Sunday.');
      await settings.update('device', { reviewReminder });
    });
  }

  private async require(observed: WeeklyReview) {
    const saved = await this.read(observed.workspaceId, observed.weekStart);
    if (
      !saved ||
      saved.reviewId !== observed.reviewId ||
      saved.revision !== observed.revision
    )
      throw new ReviewConflict();
    return saved;
  }

  private async put(review: WeeklyReview) {
    const saved = {
      ...review,
      updatedAt: this.clock.now().toISOString(),
      revision: review.revision + 1,
    };
    await this.db.weeklyReviews.put(saved);
    await this.db.reviewCheckpoints.delete([
      review.workspaceId,
      review.weekStart,
    ]);
    return saved;
  }

  private summaryTables() {
    const {
      workspaceGenerations,
      goals,
      sheets,
      habitLogs,
      calendarItems,
      notes,
      libraryItems,
    } = this.db;
    return [
      workspaceGenerations,
      goals,
      sheets,
      habitLogs,
      calendarItems,
      notes,
      libraryItems,
    ];
  }

  private async activity(workspaceId: string) {
    const db = this.db;
    const [generation, goals, sheets, logs, entries, notes, reading] =
      await Promise.all([
        db.workspaceGenerations.get(workspaceId),
        this.inWorkspace(db.goals, workspaceId),
        this.inWorkspace(db.sheets, workspaceId),
        this.inWorkspace(db.habitLogs, workspaceId),
        this.inWorkspace(db.calendarItems, workspaceId),
        this.inWorkspace(db.notes, workspaceId),
        this.inWorkspace(db.libraryItems, workspaceId),
      ]);
    if (!generation) throw new Error('Your workspace is unavailable.');
    return {
      createdAt: generation.createdAt,
      records: {
        goals,
        habits: sheets.find(({ kind }) => kind === 'habits')?.habits ?? [],
        logs,
        entries,
        notes,
        reading,
      },
    };
  }

  private inWorkspace<T, Key>(table: Table<T, Key>, workspaceId: string) {
    return table.where('workspaceId').equals(workspaceId).toArray();
  }

  private async write<T>(
    workspaceId: string,
    tables: Table[],
    operation: () => Promise<T>,
    revise = true,
  ): Promise<T> {
    const {
      deviceMeta,
      workspaceGenerations,
      weeklyReviews,
      reviewCheckpoints,
    } = this.db;
    const run = () =>
      this.db.transaction(
        'rw',
        [
          deviceMeta,
          workspaceGenerations,
          weeklyReviews,
          reviewCheckpoints,
          ...tables,
        ],
        async () => {
          const meta = await deviceMeta.get('device');
          const generation = await workspaceGenerations.get(workspaceId);
          if (
            meta?.activeWorkspaceId !== workspaceId ||
            generation?.state !== 'active'
          ) {
            throw new Error(
              'The active workspace changed. Reopen the review to continue.',
            );
          }
          const result = await operation();
          if (revise)
            await workspaceGenerations.update(workspaceId, {
              revision: generation.revision + 1,
            });
          return result;
        },
      );
    return navigator.locks
      ? navigator.locks.request(workspaceWriteLockName, run)
      : run();
  }
}

export const reviewRepository = new ReviewRepository(database);
