import { workspaceWriteLockName } from './workspace-identifiers';
import type { Table } from 'dexie';
import type { WorkspaceDatabase } from './database';
import { database } from './instance';
import type {
  CalendarItem,
  Goal,
  GoalStatus,
  Habit,
  HabitLog,
  HabitSchedule,
  RecordLink,
  Sheet,
} from './models';
import {
  addDays,
  localToday,
  readLocalDate,
  startOfWeek,
} from '../shared/lib/local-date';
import type { LocalDate, WeekStart } from '../shared/lib/local-date';
import { isScheduled, sameRule } from '../shared/lib/habit-stats';
import {
  PlanningError,
  requireTitle,
  validateEntryTime,
  validateGoalDates,
  validateSchedule,
} from '../features/planning/planning-domain';

export type GoalDraft = Pick<
  Goal,
  | 'title'
  | 'description'
  | 'dueDate'
  | 'startOn'
  | 'horizon'
  | 'area'
  | 'parentGoalId'
  | 'progressMode'
  | 'manualProgress'
  | 'links'
>;
export type HabitDraft = Pick<
  Habit,
  'title' | 'description' | 'goalId' | 'links' | 'startOn' | 'endOn'
> & { rule: HabitSchedule };
export type CalendarDraft = Pick<
  CalendarItem,
  'title' | 'details' | 'localDate' | 'kind' | 'startTime' | 'endTime' | 'links'
>;
export interface HabitLogChange {
  habitId: string;
  localDate: LocalDate;
  state?: HabitLog['state'];
  note?: string;
  expected?: HabitLog | null;
  restoredAt?: string;
}

type Saved = { revision: number };

function now() {
  return new Date().toISOString();
}

function revise<T extends { revision: number; updatedAt: string }>(
  entry: T,
): T {
  return { ...entry, revision: entry.revision + 1, updatedAt: now() };
}

function startRecord(workspaceId: string) {
  const timestamp = now();
  return {
    workspaceId,
    createdAt: timestamp,
    updatedAt: timestamp,
    revision: 0,
  };
}

function verify<R extends Saved>(record: R | undefined, revision?: number): R {
  if (!record) throw new PlanningError('This item is no longer available.');
  if (revision !== undefined && record.revision !== revision)
    throw new PlanningError(
      'This item changed in another tab. Copy your edits, then close and reopen to see the latest version.',
    );
  return record;
}

function goalActivity(goal: Goal, label: string) {
  return [...(goal.activity ?? []), { at: now(), label }].slice(-16);
}

export class PlanningRepository {
  constructor(
    private db: WorkspaceDatabase,
    private today: () => LocalDate = localToday,
  ) {}

  goals(workspaceId: string) {
    return this.workspaceRows(this.db.goals, workspaceId);
  }

  goal(workspaceId: string, goalId: string) {
    return this.db.goals.get([workspaceId, goalId]);
  }

  milestones(workspaceId: string, goalId?: string) {
    if (!goalId) return this.workspaceRows(this.db.goalMilestones, workspaceId);
    return this.db.goalMilestones
      .where('[workspaceId+goalId]')
      .equals([workspaceId, goalId])
      .sortBy('position');
  }

  async saveGoal(
    workspaceId: string,
    draft: GoalDraft,
    existing?: Pick<Goal, 'goalId' | 'revision'>,
  ) {
    return this.write(workspaceId, async () => {
      const current = existing
        ? verify(
            await this.goal(workspaceId, existing.goalId),
            existing.revision,
          )
        : undefined;
      const dateError = validateGoalDates(draft.dueDate, draft.startOn);
      if (dateError) throw new PlanningError(dateError);
      const mustBeRoot =
        current &&
        (await this.goals(workspaceId)).some(
          (goal) => goal.parentGoalId === current.goalId,
        );
      if (draft.parentGoalId) {
        const parent = await this.goal(workspaceId, draft.parentGoalId);
        if (
          !parent ||
          parent.parentGoalId ||
          mustBeRoot ||
          parent.goalId === current?.goalId
        )
          throw new PlanningError(
            'Choose a top-level goal. Goals can be nested one level deep.',
          );
      }
      const manualProgress = draft.manualProgress ?? 0;
      if (
        !Number.isInteger(manualProgress) ||
        manualProgress < 0 ||
        manualProgress > 100
      )
        throw new PlanningError('Choose a progress percentage from 0 to 100.');
      const base = current
        ? revise(current)
        : {
            ...startRecord(workspaceId),
            goalId: crypto.randomUUID(),
            status: 'open' as const,
            title: '',
            dueDate: draft.dueDate,
          };
      const goal: Goal = {
        ...base,
        ...draft,
        manualProgress,
        title: requireTitle(draft.title),
        description: draft.description?.trim().slice(0, 4000),
        area: draft.area?.trim().slice(0, 60),
        links: await this.validateLinks(
          workspaceId,
          draft.links ?? [],
          current?.links ?? [],
        ),
        activity: goalActivity(
          base,
          draft.progressMode === 'manual' &&
            manualProgress > (current?.manualProgress ?? 0)
            ? 'Advanced goal progress'
            : current
              ? 'Updated goal'
              : 'Created goal',
        ),
      };
      await this.db.goals.put(goal);
      return goal;
    });
  }

  changeGoalStatus(workspaceId: string, goal: Goal, status: GoalStatus) {
    return this.write(workspaceId, async () => {
      const current = verify(
        await this.goal(workspaceId, goal.goalId),
        goal.revision,
      );
      if (current.status === status) return current;
      const labels = {
        open: 'Reopened goal',
        paused: 'Paused goal',
        complete: 'Completed goal',
        archived: 'Archived goal',
      };
      const next: Goal = {
        ...revise(current),
        status,
        activity: goalActivity(current, labels[status]),
        completedOn:
          status === 'complete'
            ? this.today()
            : status === 'archived'
              ? current.completedOn
              : undefined,
      };
      await this.db.goals.put(next);
      return next;
    });
  }

  duplicateGoal(workspaceId: string, goal: Goal) {
    return this.write(workspaceId, async () => {
      const current = verify(
        await this.goal(workspaceId, goal.goalId),
        goal.revision,
      );
      const copy: Goal = {
        ...current,
        ...startRecord(workspaceId),
        goalId: crypto.randomUUID(),
        title: current.title.slice(0, 153) + ' (copy)',
        status: 'open',
        manualProgress: 0,
        completedOn: undefined,
        activity: [{ at: now(), label: 'Duplicated goal' }],
      };
      const milestones = await this.milestones(workspaceId, goal.goalId);
      await this.db.goals.add(copy);
      await this.db.goalMilestones.bulkAdd(
        milestones.map((item) => ({
          ...item,
          ...startRecord(workspaceId),
          goalId: copy.goalId,
          milestoneId: crypto.randomUUID(),
          completed: false,
        })),
      );
      return copy;
    });
  }

  deleteGoal(workspaceId: string, goal: Goal) {
    return this.write(workspaceId, async () => {
      verify(await this.goal(workspaceId, goal.goalId), goal.revision);
      await this.db.goalMilestones
        .where('[workspaceId+goalId]')
        .equals([workspaceId, goal.goalId])
        .delete();
      await this.db.notes
        .where('[workspaceId+goalId]')
        .equals([workspaceId, goal.goalId])
        .modify((note) => {
          note.goalId = undefined;
          note.revision += 1;
          note.updatedAt = now();
        });
      await this.db.goals
        .where('workspaceId')
        .equals(workspaceId)
        .and((entry) => entry.parentGoalId === goal.goalId)
        .modify((entry) => {
          entry.parentGoalId = undefined;
          entry.revision += 1;
          entry.updatedAt = now();
        });
      const sheet = await this.habitSheet(workspaceId);
      if (sheet && sheet.habits.some(({ goalId }) => goalId === goal.goalId))
        await this.db.sheets.put({
          ...revise(sheet),
          habits: sheet.habits.map((habit) =>
            habit.goalId === goal.goalId
              ? { ...habit, goalId: undefined, revision: habit.revision + 1 }
              : habit,
          ),
        });
      await this.db.goals.delete([workspaceId, goal.goalId]);
    });
  }

  saveMilestone(
    workspaceId: string,
    goal: Goal,
    command:
      | { kind: 'add'; title: string }
      | { kind: 'toggle' | 'delete'; milestoneId: string }
      | { kind: 'move'; milestoneId: string; direction: -1 | 1 },
  ) {
    return this.write(workspaceId, async () => {
      const current = verify(
        await this.goal(workspaceId, goal.goalId),
        goal.revision,
      );
      const entries = await this.milestones(workspaceId, goal.goalId);
      const next = [...entries];
      let message = 'Added a milestone';
      if (command.kind === 'add') {
        next.push({
          ...startRecord(workspaceId),
          goalId: goal.goalId,
          milestoneId: crypto.randomUUID(),
          title: requireTitle(command.title),
          position: entries.length,
          completed: false,
        });
      } else {
        const index = next.findIndex(
          (item) => item.milestoneId === command.milestoneId,
        );
        if (index === -1)
          throw new PlanningError('This milestone is no longer available.');
        const item = next[index];
        if (command.kind === 'toggle') {
          next[index] = { ...revise(item), completed: !item.completed };
          message = item.completed
            ? 'Reopened a milestone'
            : 'Checked off a milestone';
        } else if (command.kind === 'delete') {
          next.splice(index, 1);
          await this.db.goalMilestones.delete([
            workspaceId,
            goal.goalId,
            item.milestoneId,
          ]);
          message = 'Removed a milestone';
        } else if (command.kind === 'move') {
          const position = index + command.direction;
          if (position < 0 || position >= next.length) return;
          [next[index], next[position]] = [next[position], item];
          message = 'Reordered milestones';
        }
      }
      await this.db.goalMilestones.bulkPut(
        next.map((item, position) =>
          item.position === position ? item : { ...revise(item), position },
        ),
      );
      await this.db.goals.put({
        ...revise(current),
        activity: goalActivity(current, message),
      });
    });
  }

  habitSheet(workspaceId: string) {
    return this.db.sheets
      .where('[workspaceId+kind]')
      .equals([workspaceId, 'habits'])
      .first();
  }

  habitLogs(workspaceId: string, sheetId: string, habitId: string) {
    return this.db.habitLogs
      .where('[workspaceId+sheetId+habitId]')
      .equals([workspaceId, sheetId, habitId])
      .toArray();
  }

  checkIns(workspaceId: string, from?: LocalDate, to?: LocalDate) {
    return from && to
      ? this.db.habitLogs
          .where('[workspaceId+localDate]')
          .between([workspaceId, from], [workspaceId, to], true, true)
          .toArray()
      : this.db.habitLogs.where('workspaceId').equals(workspaceId).toArray();
  }

  saveHabit(workspaceId: string, draft: HabitDraft, existing?: Habit) {
    return this.write(workspaceId, async () => {
      const saved = await this.habitSheet(workspaceId);
      const sheet: Sheet = saved ?? {
        ...startRecord(workspaceId),
        sheetId: crypto.randomUUID(),
        kind: 'habits',
        title: 'Habits',
        frozenHeader: true,
        habits: [],
      };
      const old = existing
        ? verify(
            sheet.habits.find(({ habitId }) => habitId === existing.habitId),
            existing.revision,
          )
        : undefined;
      const today = this.today();
      const problem = validateSchedule(draft.rule);
      if (problem) throw new PlanningError(problem);
      const startOn = old?.startOn ?? draft.startOn;
      if (
        !readLocalDate(startOn) ||
        (draft.endOn && (!readLocalDate(draft.endOn) || draft.endOn < startOn))
      )
        throw new PlanningError(
          'Choose an end date on or after the start date.',
        );
      if (
        old &&
        draft.endOn !== old.endOn &&
        ((draft.endOn && draft.endOn < today) ||
          (old.endOn && old.endOn < today))
      )
        throw new PlanningError(
          'Past dates are part of your habit history. Start a new habit to change this date range.',
        );
      if (draft.goalId && !(await this.goal(workspaceId, draft.goalId)))
        throw new PlanningError('Choose a goal that is still available.');
      const rule =
        draft.rule.kind === 'weekdays'
          ? {
              ...draft.rule,
              days: [...new Set(draft.rule.days)].sort((a, b) => a - b),
            }
          : draft.rule;
      let schedules = old?.schedules ?? [{ effectiveOn: startOn, rule }];
      if (old && !sameRule(old.schedules.at(-1)?.rule, rule)) {
        const current = schedules.findLast(
          (entry) => entry.effectiveOn <= today,
        );
        const activation = !current
          ? startOn
          : current.rule.kind === 'weekly' || rule.kind === 'weekly'
            ? addDays(startOfWeek(today), 7)
            : addDays(today, 1);
        schedules = schedules.filter(
          (entry) =>
            entry.effectiveOn < activation && entry.effectiveOn <= today,
        );
        schedules = [...schedules, { effectiveOn: activation, rule }];
      }
      const habit: Habit = {
        ...old,
        goalId: draft.goalId,
        endOn: draft.endOn,
        title: requireTitle(draft.title),
        description: draft.description?.trim().slice(0, 1000),
        habitId: old?.habitId ?? crypto.randomUUID(),
        startOn,
        createdOn: old?.createdOn ?? today,
        revision: (old?.revision ?? -1) + 1,
        status: old?.status ?? 'active',
        schedules,
        links: await this.validateLinks(
          workspaceId,
          draft.links,
          old?.links ?? [],
        ),
      };
      await this.db.sheets.put({
        ...revise(sheet),
        habits: old
          ? sheet.habits.map((entry) =>
              entry.habitId === habit.habitId ? habit : entry,
            )
          : [...sheet.habits, habit],
      });
      return habit;
    });
  }

  removeHabit(
    workspaceId: string,
    habit: Habit,
    action: 'archive' | 'keep-history' | 'delete',
  ) {
    return this.write(workspaceId, async () => {
      const sheet = verify(await this.habitSheet(workspaceId));
      const saved = verify(
        sheet.habits.find(({ habitId }) => habitId === habit.habitId),
        habit.revision,
      );
      const habits =
        action === 'delete'
          ? sheet.habits.filter(({ habitId }) => habitId !== saved.habitId)
          : sheet.habits.map((entry) =>
              entry.habitId === saved.habitId
                ? {
                    ...entry,
                    status: 'archived' as const,
                    archivedOn: entry.archivedOn ?? addDays(this.today(), 1),
                    revision: entry.revision + 1,
                  }
                : entry,
            );
      await this.db.sheets.put({ ...revise(sheet), habits });
      if (action === 'delete')
        await this.db.habitLogs
          .where('[workspaceId+sheetId+habitId]')
          .equals([workspaceId, sheet.sheetId, habit.habitId])
          .delete();
    });
  }

  async logHabit(
    workspaceId: string,
    habitId: string,
    localDate: LocalDate,
    state?: HabitLog['state'],
    note?: string,
    expected?: HabitLog | null,
  ) {
    const [result] = await this.updateHabitLogs(workspaceId, [
      { habitId, localDate, state, note, expected },
    ]);
    return result;
  }

  updateHabitLogs(workspaceId: string, changes: readonly HabitLogChange[]) {
    if (!changes.length) return Promise.resolve([]);
    return this.write(workspaceId, async () => {
      const sheet = verify(await this.habitSheet(workspaceId));
      const habits = new Map(
        sheet.habits.map((habit) => [habit.habitId, habit]),
      );
      const today = this.today();
      const dateKeys = new Set<string>();
      const keys = changes.map(
        ({ habitId, localDate }): [string, string, string, LocalDate] => {
          verify(habits.get(habitId));
          if (!readLocalDate(localDate) || localDate > today)
            throw new PlanningError('Choose today or an earlier date.');
          const cell = habitId + '|' + localDate;
          if (dateKeys.has(cell))
            throw new PlanningError('Select each habit day only once.');
          dateKeys.add(cell);
          return [workspaceId, sheet.sheetId, habitId, localDate];
        },
      );
      const previousLogs = await this.db.habitLogs.bulkGet(keys);
      const checkedAt = now();
      const results = changes.map(
        ({ habitId, localDate, state, note, expected, restoredAt }, index) => {
          const previous = previousLogs[index];
          if (
            expected !== undefined &&
            (previous?.checkedAt !== expected?.checkedAt ||
              previous?.state !== expected?.state ||
              previous?.note !== expected?.note)
          )
            throw new PlanningError(
              'This check-in changed. Reopen it to make another correction.',
            );
          if (!isScheduled(verify(habits.get(habitId)), localDate) && !previous)
            throw new PlanningError(
              'This habit was not scheduled for that day.',
            );
          const saved: HabitLog | undefined = state
            ? {
                workspaceId,
                sheetId: sheet.sheetId,
                habitId,
                localDate,
                state,
                note: note?.trim().slice(0, 1000),
                checkedAt: restoredAt ?? checkedAt,
              }
            : undefined;
          return { previous, saved };
        },
      );
      const saved = results.flatMap((entry) =>
        entry.saved ? [entry.saved] : [],
      );
      const removed = keys.filter((_, index) => !results[index].saved);
      if (saved.length) await this.db.habitLogs.bulkPut(saved);
      if (removed.length) await this.db.habitLogs.bulkDelete(removed);
      return results;
    });
  }

  setHabitTableHeader(workspaceId: string, frozenHeader: boolean) {
    return this.write(workspaceId, async () => {
      const sheet = verify(await this.habitSheet(workspaceId));
      await this.db.sheets.put({ ...revise(sheet), frozenHeader });
    });
  }

  entries(workspaceId: string, from: LocalDate, to: LocalDate) {
    return this.db.calendarItems
      .where('[workspaceId+localDate]')
      .between([workspaceId, from], [workspaceId, to], true, true)
      .toArray();
  }

  saveEntry(
    workspaceId: string,
    draft: CalendarDraft,
    existing?: CalendarItem,
  ) {
    return this.write(workspaceId, async () => {
      const current = existing
        ? verify(
            await this.db.calendarItems.get([
              workspaceId,
              existing.calendarItemId,
            ]),
            existing.revision,
          )
        : undefined;
      if (!readLocalDate(draft.localDate))
        throw new PlanningError('Choose a valid date.');
      const issue = validateEntryTime(draft.startTime, draft.endTime);
      if (issue) throw new PlanningError(issue);
      const item: CalendarItem = {
        ...(current
          ? revise(current)
          : {
              ...startRecord(workspaceId),
              calendarItemId: crypto.randomUUID(),
            }),
        ...draft,
        title: requireTitle(draft.title),
        details: draft.details?.trim().slice(0, 2000),
        completed: Boolean(draft.kind === 'task' && current?.completed),
        completedOn: draft.kind === 'task' ? current?.completedOn : undefined,
        links: await this.validateLinks(
          workspaceId,
          draft.links,
          current?.links ?? [],
        ),
      };
      await this.db.calendarItems.put(item);
      return item;
    });
  }

  changeEntry(
    workspaceId: string,
    entry: CalendarItem,
    command: 'toggle' | 'delete',
  ) {
    return this.write(workspaceId, async () => {
      const key: [string, string] = [workspaceId, entry.calendarItemId];
      const saved = verify(
        await this.db.calendarItems.get(key),
        entry.revision,
      );
      if (command === 'delete') await this.db.calendarItems.delete(key);
      else {
        if (saved.kind !== 'task')
          throw new PlanningError('Only study tasks can be checked off.');
        await this.db.calendarItems.put({
          ...revise(saved),
          completed: !saved.completed,
          completedOn: saved.completed ? undefined : this.today(),
        });
      }
    });
  }

  async linkOptions(workspaceId: string) {
    const [notes, pdfs, spreadsheets] = await Promise.all([
      this.workspaceRows(this.db.notes, workspaceId),
      this.workspaceRows(this.db.libraryItems, workspaceId),
      this.db.spreadsheets
        .where('[workspaceId+updatedAt]')
        .between([workspaceId, ''], [workspaceId, '\uffff'], true, true)
        .toArray(),
    ]);
    return [
      ...notes
        .filter((note) => !note.trashedAt)
        .map((note) => ({
          kind: 'note' as const,
          id: note.noteId,
          label: note.title.trim() || 'Untitled note',
          goalId: note.goalId,
        })),
      ...spreadsheets
        .filter((sheet) => !sheet.trashedAt && !sheet.archived)
        .map((sheet) => ({
          kind: 'sheet' as const,
          id: sheet.sheetId,
          label: sheet.title,
          goalId: undefined,
        })),
      ...pdfs.map((pdf) => ({
        kind: 'pdf' as const,
        id: pdf.itemId,
        label: pdf.title,
        goalId: undefined,
      })),
    ];
  }

  setWeekStart(calendarWeekStart: WeekStart) {
    return this.db.deviceSettings.update('device', { calendarWeekStart });
  }

  resetGoalsAndHabits(workspaceId: string) {
    return this.write(workspaceId, async () => {
      await Promise.all([
        this.db.goals.where('workspaceId').equals(workspaceId).delete(),
        this.db.goalMilestones
          .where('workspaceId')
          .equals(workspaceId)
          .delete(),
        this.db.habitLogs.where('workspaceId').equals(workspaceId).delete(),
        this.db.sheets.where('workspaceId').equals(workspaceId).delete(),
        this.db.notes
          .where('workspaceId')
          .equals(workspaceId)
          .and((note) => Boolean(note.goalId))
          .modify((note) => {
            note.goalId = undefined;
            note.updatedAt = now();
            note.revision += 1;
          }),
      ]);
    });
  }

  private async validateLinks(
    workspaceId: string,
    links: readonly RecordLink[],
    previous: readonly RecordLink[],
  ) {
    const unique = new Map<string, RecordLink>();
    for (const link of links) {
      const key = link.kind + ':' + link.id;
      const existed = previous.find(
        (entry) => entry.kind === link.kind && entry.id === link.id,
      );
      if (existed) unique.set(key, existed);
      else if (link.kind === 'note') {
        const note = await this.db.notes.get([workspaceId, link.id]);
        if (!note || note.trashedAt)
          throw new PlanningError('That note is no longer available.');
        unique.set(key, {
          ...link,
          label: note.title.trim() || 'Untitled note',
        });
      } else if (link.kind === 'sheet') {
        const sheet = await this.db.spreadsheets.get([workspaceId, link.id]);
        if (!sheet || sheet.trashedAt || sheet.archived)
          throw new PlanningError('That sheet is no longer available.');
        unique.set(key, { ...link, label: sheet.title });
      } else {
        const item = await this.db.libraryItems.get([workspaceId, link.id]);
        if (!item) throw new PlanningError('That PDF is no longer available.');
        unique.set(key, { ...link, label: item.title });
      }
    }
    return [...unique.values()];
  }

  private workspaceRows<T, Key>(table: Table<T, Key>, workspaceId: string) {
    return table.where('workspaceId').equals(workspaceId).toArray();
  }

  private async write<T>(
    workspaceId: string,
    action: () => Promise<T>,
  ): Promise<T> {
    const {
      deviceMeta,
      workspaceGenerations,
      goals,
      goalMilestones,
      sheets,
      habitLogs,
      calendarItems,
      notes,
      libraryItems,
      spreadsheets,
    } = this.db;
    const run = async () =>
      this.db.transaction(
        'rw',
        [
          deviceMeta,
          workspaceGenerations,
          goals,
          goalMilestones,
          sheets,
          habitLogs,
          calendarItems,
          notes,
          libraryItems,
          spreadsheets,
        ],
        async () => {
          const meta = await deviceMeta.get('device');
          const generation = await workspaceGenerations.get(workspaceId);
          if (
            meta?.activeWorkspaceId !== workspaceId ||
            generation?.state !== 'active'
          )
            throw new PlanningError(
              'Your workspace changed. Reopen it before saving.',
            );
          const result = await action();
          await workspaceGenerations.update(workspaceId, {
            revision: generation.revision + 1,
          });
          return result;
        },
      );
    return navigator.locks
      ? await navigator.locks.request(workspaceWriteLockName, run)
      : run();
  }
}

export const planningRepository = new PlanningRepository(database);
