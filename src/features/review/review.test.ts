import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceDatabase, schemaVersions } from '../../db/database';
import type {
  CalendarItem,
  Goal,
  Habit,
  HabitLog,
  ReviewReminder,
} from '../../db/models';
import { PlanningRepository } from '../../db/planning-repository';
import { SettingsRepository } from '../../db/settings-repository';
import { buildCoachContext } from '../coach/coach-context';
import { selectNotes } from '../notes/note-search';
import { reviewTrends, weeklyLookBack } from '../planning/progress-summary';
import {
  addDays,
  createDaySource,
  localDateAt,
  startOfWeek,
} from '../../shared/lib/local-date';
import type { DayClock, LocalDate } from '../../shared/lib/local-date';
import {
  defaultReviewReminder,
  reviewAnswers,
  reviewReminderTarget,
  reviewWeek,
  weeklyCoachPrompt,
} from './review-domain';
import { reviewMarkdown } from './review-export';
import { ReviewConflict, ReviewRepository } from './review-repository';

const week = '2026-11-23';
const sunday = '2026-11-29';
const stamp = '2026-11-25T13:00:00Z';
const clock: DayClock = {
  now: () => new Date('2026-11-29T12:00:00Z'),
  timeZone: () => 'UTC',
};
const emptyRecords = {
  goals: [],
  habits: [],
  logs: [],
  entries: [],
  notes: [],
  reading: [],
};
let database: WorkspaceDatabase | undefined;

async function setup() {
  database = new WorkspaceDatabase('review-tests-' + crypto.randomUUID());
  const { workspace } = await new SettingsRepository(database).read();
  await database.workspaceGenerations.update(workspace.workspaceId, {
    createdAt: '2026-10-01T09:00:00.000Z',
  });
  return {
    db: database,
    workspaceId: workspace.workspaceId,
    repo: new ReviewRepository(database, clock),
  };
}

afterEach(async () => {
  vi.useRealTimers();
  await database?.delete();
  database = undefined;
});

describe('review weeks and reminders', () => {
  it.each([
    ['UTC', '2026-03-08T23:59:59Z', '2026-03-08', '2026-03-02'],
    ['Asia/Kolkata', '2026-03-08T18:29:59Z', '2026-03-08', '2026-03-02'],
    ['Asia/Kolkata', '2026-03-08T18:30:00Z', '2026-03-09', '2026-03-09'],
    ['America/New_York', '2026-03-08T07:00:00Z', '2026-03-08', '2026-03-02'],
    ['America/New_York', '2026-03-09T03:59:59Z', '2026-03-08', '2026-03-02'],
    ['America/New_York', '2026-03-09T04:00:00Z', '2026-03-09', '2026-03-09'],
    ['Pacific/Auckland', '2026-03-08T10:59:59Z', '2026-03-08', '2026-03-02'],
    ['Pacific/Auckland', '2026-03-08T11:00:00Z', '2026-03-09', '2026-03-09'],
  ])('uses civil boundaries in %s at %s', (zone, time, day, monday) => {
    const local = localDateAt(new Date(time), zone);
    expect(local).toBe(day);
    expect(reviewWeek(local)).toBe(monday);
    expect(startOfWeek(local, 0)).toBe('2026-03-08');
  });

  it('rolls forward at local midnight and snoozes the original review once', () => {
    vi.useFakeTimers({ now: new Date('2026-11-29T04:59:58Z') });
    const source = createDaySource({
      now: () => new Date(),
      timeZone: () => 'America/New_York',
    });
    const changed = vi.fn();
    const stop = source.subscribe(changed);
    expect(reviewReminderTarget(source.getSnapshot())).toBeUndefined();
    vi.advanceTimersByTime(2000);
    expect(changed).toHaveBeenCalledOnce();
    expect(reviewReminderTarget(source.getSnapshot())).toBe(week);
    const snoozed: ReviewReminder = {
      ...defaultReviewReminder,
      snooze: { on: '2026-11-30' as const, weekStart: week },
    };
    expect(reviewReminderTarget(sunday, snoozed)).toBeUndefined();
    expect(reviewReminderTarget('2026-11-30', snoozed)).toBe(week);
    expect(reviewReminderTarget('2026-12-01', snoozed)).toBeUndefined();
    expect(
      reviewReminderTarget('2026-11-30', { enabled: false, day: 1 }),
    ).toBeUndefined();
    expect(reviewReminderTarget('2026-11-26', { enabled: true, day: 4 })).toBe(
      week,
    );
    stop();
  });
});

describe('local review repository', () => {
  it('creates one record for a week even after Calendar switches to Sunday, with stable history pages', async () => {
    const { db, workspaceId, repo } = await setup();
    const [first, same] = await Promise.all([
      repo.start(workspaceId, week),
      repo.start(workspaceId, sunday),
    ]);
    expect(same.reviewId).toBe(first.reviewId);
    await new PlanningRepository(db).setWeekStart(0);
    expect((await repo.start(workspaceId, sunday)).weekStart).toBe(week);
    await repo.start(workspaceId, '2026-11-16');
    await repo.start(workspaceId, '2026-11-09');
    const firstPage = await repo.history(workspaceId, undefined, 2);
    expect(firstPage.rows.map((row) => row.weekStart)).toEqual([
      week,
      '2026-11-16',
    ]);
    expect(
      (await repo.history(workspaceId, firstPage.next, 2)).rows.map(
        (row) => row.weekStart,
      ),
    ).toEqual(['2026-11-09']);
    await expect(repo.start(workspaceId, '2026-12-01')).rejects.toThrow(
      'earlier week',
    );
  });

  it('recovers a checkpoint, rejects stale writes, freezes on completion, and clears data on deletion', async () => {
    const { db, workspaceId, repo } = await setup();
    const draft = await repo.start(workspaceId, week);
    const planning = new PlanningRepository(db);
    const goal = await planning.saveGoal(workspaceId, {
      title: 'Original goal',
      dueDate: sunday,
      links: [],
    });
    const answers = {
      ...reviewAnswers(),
      wins: 'A private reflection',
      energy: 4 as const,
      focusGoalIds: [goal.goalId, goal.goalId, 'two', 'three', 'four'],
    };
    await repo.stage(draft, answers);
    expect((await repo.editor(workspaceId, week)).recovered).toMatchObject({
      wins: answers.wins,
      energy: 4,
    });
    const saved = await repo.update(draft, answers);
    expect(saved.focusGoalIds).toEqual([goal.goalId, 'two', 'three']);
    expect((await repo.editor(workspaceId, week)).recovered).toBeUndefined();
    await expect(repo.update(draft, answers)).rejects.toBeInstanceOf(
      ReviewConflict,
    );
    const completed = await repo.complete(saved);
    expect(await repo.isDone(workspaceId, week)).toBe(true);
    const expected = structuredClone(completed.snapshot);
    await planning.saveGoal(
      workspaceId,
      { ...goal, title: 'Renamed goal', dueDate: '2026-12-30' },
      goal,
    );
    expect((await repo.read(workspaceId, week))?.snapshot).toEqual(expected);
    expect(JSON.stringify(await repo.searchRecords(workspaceId))).not.toContain(
      answers.wins,
    );
    const reopened = await repo.reopen(completed);
    expect(reopened.status).toBe('draft');
    expect(reopened.wins).toBe(answers.wins);
    expect(await repo.isDone(workspaceId, week)).toBe(false);
    await repo.stage(reopened, answers);
    await repo.delete(reopened);
    expect(await repo.editor(workspaceId, week)).toEqual({
      review: undefined,
      recovered: undefined,
    });
  });

  it('migrates v6 text and timestamps into a draft without inventing a completed snapshot', async () => {
    const name = 'review-upgrade-' + crypto.randomUUID();
    const previous = new WorkspaceDatabase(name, schemaVersions.slice(0, 6));
    database = previous;
    const { workspace } = await new SettingsRepository(previous).read();
    await previous.table('weeklyReviews').add({
      workspaceId: workspace.workspaceId,
      weekStart: week,
      reflection: 'Prior reflection',
      nextAction: 'Prior next step',
      savedAt: stamp,
    });
    previous.close();
    database = new WorkspaceDatabase(name);
    const review = await new ReviewRepository(database, clock).read(
      workspace.workspaceId,
      week,
    );
    expect(
      database.tables.some((table) => table.name === 'reviewCheckpoints'),
    ).toBe(true);
    expect(review).toMatchObject({
      reviewId: 'review-' + week,
      status: 'draft',
      wins: 'Prior reflection',
      intention: 'Prior next step',
      createdAt: stamp,
      updatedAt: stamp,
      revision: 0,
    });
    expect(review?.snapshot).toBeUndefined();
  });

  it('writes one structured note and removes review text from search suggestions and Coach defaults', async () => {
    const { db, workspaceId, repo } = await setup();
    const draft = await repo.start(workspaceId, week);
    const secret =
      '<img src=x onerror=alert(1)> private-reflection-sample [link](https://example.invalid)';
    const saved = await repo.update(draft, {
      ...reviewAnswers(),
      wins: secret,
      intention: 'Read the next chapter',
    });
    const completed = await repo.complete(saved);
    const [a, b] = await Promise.all([
      repo.saveNote(completed),
      repo.saveNote(completed),
    ]);
    expect(a.noteId).toBe(b.noteId);
    expect([a.existing, b.existing].sort()).toEqual([false, true]);
    const notes = await db.notes.toArray();
    expect(notes).toHaveLength(1);
    expect(
      notes[0].bodyJson.content?.some(({ type }) => type === 'heading'),
    ).toBe(true);
    expect(notes[0].plainText).toContain(secret);
    expect(selectNotes(notes, { query: 'private-reflection-sample' })).toEqual(
      [],
    );
    const markdown = reviewMarkdown(completed, completed.snapshot!);
    expect(markdown).toContain('## Reflections');
    expect(markdown).toContain('&lt;img');
    expect(markdown).not.toContain('<img');
    expect(markdown).not.toContain('[link](');
    const coach = buildCoachContext({
      model: 'mock',
      message: weeklyCoachPrompt(week),
      allowed: [],
      items: [{ id: 'test', category: 'notes', text: secret }],
    });
    expect(JSON.stringify(coach)).not.toContain('private-reflection-sample');
    expect(await db.noteFolders.count()).toBe(1);
  });
});

const editable = {
  workspaceId: 'workspace',
  createdAt: stamp,
  updatedAt: stamp,
  revision: 0,
};
const habit: Habit = {
  habitId: 'habit',
  title: 'Reading',
  goalId: 'goal',
  createdOn: week,
  startOn: week,
  status: 'active',
  revision: 0,
  links: [],
  schedules: [{ effectiveOn: week, rule: { kind: 'daily' } }],
};
const goal: Goal = {
  ...editable,
  goalId: 'goal',
  title: 'Private goal title',
  dueDate: sunday,
  status: 'complete',
  completedOn: '2026-11-27',
  activity: [{ at: stamp, label: 'Checked off a milestone' }],
};
const entry: CalendarItem = {
  ...editable,
  calendarItemId: 'task',
  kind: 'task',
  localDate: '2026-11-21',
  title: 'A task',
  completed: true,
  completedOn: '2026-11-26',
  links: [],
};
const logs: HabitLog[] = [
  {
    workspaceId: editable.workspaceId,
    sheetId: 'sheet',
    habitId: habit.habitId,
    checkedAt: stamp,
    localDate: '2026-11-25',
    state: 'completed',
  },
];

describe('weekly look-back and trends', () => {
  it('recognizes a quiet or partial first week and has no future totals', () => {
    const empty = weeklyLookBack(
      emptyRecords,
      week,
      '2026-11-26',
      'UTC',
      stamp,
    );
    expect(empty.partialFirstWeek).toBe(true);
    expect(empty.days).toHaveLength(7);
    expect(empty.days.every((day) => day.activity === 0)).toBe(true);
    const partial = weeklyLookBack(
      { ...emptyRecords, habits: [habit], logs },
      week,
      '2026-11-26',
      'UTC',
      stamp,
    );
    expect(partial.habitsScheduled).toBe(2);
    expect(partial.habitsCompleted).toBe(1);
  });

  it('counts recorded activity across a heavy week and returns numeric aggregates only', () => {
    const records = {
      ...emptyRecords,
      habits: [habit],
      logs,
      goals: [goal],
      entries: [
        entry,
        { ...entry, kind: 'event' as const, localDate: '2026-11-24' as const },
      ],
      reading: [
        { addedAt: stamp, updatedAt: stamp, status: 'finished' as const },
      ],
      notes: Array.from({ length: 1000 }, () => ({
        ...editable,
        createdOn: '2026-11-25' as const,
        trashedAt: null,
        goalId: goal.goalId,
      })),
    };
    const data = weeklyLookBack(
      records,
      week,
      sunday,
      'UTC',
      '2026-10-01T09:00:00Z',
    );
    expect(data).toMatchObject({
      goalsProgressed: 1,
      goalsCompleted: 1,
      milestones: 1,
      habitsCompleted: 1,
      habitsScheduled: 7,
      tasksCompleted: 1,
      pastEvents: 1,
      itemsTouched: 1,
      itemsFinished: 1,
      notesCreated: 1000,
      linkedNotes: 1000,
    });
    expect(JSON.stringify(data)).not.toContain(goal.title);
    const completedSummary = { ...data, goalsProgressed: 5 };
    const trends = reviewTrends(
      records,
      sunday,
      'UTC',
      '2026-10-01T09:00:00Z',
      new Map<LocalDate, typeof data>([[week, completedSummary]]),
    );
    expect(trends).toHaveLength(8);
    expect(trends[0].week).toBe(addDays(week, -49));
    expect(trends.at(-1)).toEqual({ week, goals: 5, habits: 14 });
  });
});
