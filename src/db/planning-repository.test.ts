import { afterEach, expect, it } from 'vitest';
import { WorkspaceDatabase } from './database';
import { SettingsRepository } from './settings-repository';
import { NotesRepository } from '../features/notes/notes-repository';
import { PlanningRepository } from './planning-repository';
import type { GoalDraft, HabitDraft } from './planning-repository';
import type { LocalDate } from '../shared/lib/local-date';
import { isScheduled } from '../shared/lib/habit-stats';

let db: WorkspaceDatabase | undefined;
const goalDraft: GoalDraft = {
  title: 'Finish a study guide',
  dueDate: '2026-04-10',
  progressMode: 'milestones',
};
const habitDraft: HabitDraft = {
  title: 'Practice ten minutes',
  links: [],
  startOn: '2026-03-01',
  rule: { kind: 'daily' },
};

async function profile() {
  const database = new WorkspaceDatabase(
    'planning-test-' + crypto.randomUUID(),
  );
  db = database;
  let now: LocalDate = '2026-03-08';
  const {
    workspace: { workspaceId },
  } = await new SettingsRepository(database).read();
  return {
    database,
    workspaceId,
    notes: new NotesRepository(database),
    repo: new PlanningRepository(database, () => now),
    moveDay: (date: LocalDate) => {
      now = date;
    },
  };
}

afterEach(async () => {
  await db?.delete();
  db = undefined;
});

it('versions goals, protects one level of nesting and rejects stale writes', async () => {
  const { repo, workspaceId } = await profile();
  const root = await repo.saveGoal(workspaceId, goalDraft);
  const child = await repo.saveGoal(workspaceId, {
    ...goalDraft,
    title: 'Outline the chapters',
    parentGoalId: root.goalId,
  });
  await expect(
    repo.saveGoal(workspaceId, { ...goalDraft, parentGoalId: child.goalId }),
  ).rejects.toThrow('one level');
  const paused = await repo.changeGoalStatus(workspaceId, root, 'paused');
  await expect(repo.saveGoal(workspaceId, goalDraft, root)).rejects.toThrow(
    'changed in another tab',
  );
  const complete = await repo.changeGoalStatus(workspaceId, paused, 'complete');
  expect(complete.completedOn).toBe('2026-03-08');
  expect(
    (await repo.changeGoalStatus(workspaceId, complete, 'open')).completedOn,
  ).toBeUndefined();
  await expect(
    repo.saveGoal(workspaceId, { ...goalDraft, startOn: '2026-04-11' }),
  ).rejects.toThrow('on or after');
});

it('saves, orders and duplicates milestones, then detaches surviving goals and notes when deleting', async () => {
  const { repo, notes, workspaceId } = await profile();
  const root = await repo.saveGoal(workspaceId, goalDraft);
  const current = async () => (await repo.goal(workspaceId, root.goalId))!;
  await repo.saveMilestone(workspaceId, root, {
    kind: 'add',
    title: 'Read the outline',
  });
  await repo.saveMilestone(workspaceId, await current(), {
    kind: 'add',
    title: 'Write a summary',
  });
  const entries = await repo.milestones(workspaceId, root.goalId);
  await repo.saveMilestone(workspaceId, await current(), {
    kind: 'move',
    milestoneId: entries[1].milestoneId,
    direction: -1,
  });
  await repo.saveMilestone(workspaceId, await current(), {
    kind: 'toggle',
    milestoneId: entries[0].milestoneId,
  });
  expect(
    (await repo.milestones(workspaceId, root.goalId)).map(
      ({ title, completed }) => [title, completed],
    ),
  ).toEqual([
    ['Write a summary', false],
    ['Read the outline', true],
  ]);
  const copy = await repo.duplicateGoal(workspaceId, await current());
  expect(
    (await repo.milestones(workspaceId, copy.goalId)).map(
      ({ completed }) => completed,
    ),
  ).toEqual([false, false]);
  const child = await repo.saveGoal(workspaceId, {
    ...goalDraft,
    parentGoalId: root.goalId,
  });
  const note = await notes.create(workspaceId, { title: 'A test note' });
  await notes.setGoal(workspaceId, note.noteId, note.revision, root.goalId);
  await repo.deleteGoal(workspaceId, await current());
  expect(await repo.milestones(workspaceId, root.goalId)).toEqual([]);
  expect(
    (await repo.goal(workspaceId, child.goalId))?.parentGoalId,
  ).toBeUndefined();
  expect(
    (await notes.getById(workspaceId, note.noteId))?.goalId,
  ).toBeUndefined();
  expect(await repo.goal(workspaceId, copy.goalId)).toBeDefined();
});

it('stores each habit day once, keeps schedule history, and can preserve or delete check-ins', async () => {
  const { repo, workspaceId, moveDay } = await profile();
  const habit = await repo.saveHabit(workspaceId, habitDraft);
  await Promise.all([
    repo.logHabit(workspaceId, habit.habitId, '2026-03-07', 'completed'),
    repo.logHabit(
      workspaceId,
      habit.habitId,
      '2026-03-07',
      'skipped',
      'A planned rest',
    ),
  ]);
  expect(await repo.checkIns(workspaceId)).toMatchObject([
    { localDate: '2026-03-07', state: 'skipped', note: 'A planned rest' },
  ]);
  await expect(
    repo.logHabit(workspaceId, habit.habitId, '2026-03-09', 'completed'),
  ).rejects.toThrow('earlier');
  const next = await repo.saveHabit(
    workspaceId,
    { ...habitDraft, rule: { kind: 'weekdays', days: [2, 4] } },
    habit,
  );
  expect(isScheduled(next, '2026-03-07')).toBe(true);
  expect(isScheduled(next, '2026-03-09')).toBe(false);
  moveDay('2026-03-10');
  await repo.logHabit(workspaceId, habit.habitId, '2026-03-10', 'completed');
  await expect(
    repo.logHabit(workspaceId, habit.habitId, '2026-03-09', 'completed'),
  ).rejects.toThrow('not scheduled');
  await repo.removeHabit(workspaceId, next, 'keep-history');
  expect(await repo.checkIns(workspaceId)).toHaveLength(2);
  const archived = (await repo.habitSheet(workspaceId))!.habits[0];
  expect(archived.status).toBe('archived');
  await repo.removeHabit(workspaceId, archived, 'delete');
  expect(await repo.checkIns(workspaceId)).toEqual([]);
});

it('preserves unavailable link labels and calendar tasks while resetting planning records', async () => {
  const { repo, notes, workspaceId } = await profile();
  const note = await notes.create(workspaceId, { title: 'Practice notes' });
  const link = { kind: 'note' as const, id: note.noteId, label: 'Old label' };
  const goal = await repo.saveGoal(workspaceId, {
    ...goalDraft,
    links: [link],
  });
  const habit = await repo.saveHabit(workspaceId, {
    ...habitDraft,
    goalId: goal.goalId,
    links: [link],
  });
  await repo.logHabit(workspaceId, habit.habitId, '2026-03-08', 'completed');
  const entry = await repo.saveEntry(workspaceId, {
    title: 'Review',
    localDate: '2026-03-08',
    kind: 'task',
    links: [link],
    startTime: '10:00',
    endTime: '10:30',
  });
  await expect(
    repo.saveEntry(workspaceId, { ...entry, endTime: '09:00' }),
  ).rejects.toThrow('end time after');
  await repo.changeEntry(workspaceId, entry, 'toggle');
  const trashed = await notes.trash(workspaceId, note.noteId, note.revision);
  await notes.deletePermanently(workspaceId, note.noteId, trashed.revision);
  expect(await repo.linkOptions(workspaceId)).toEqual([]);
  expect(
    (
      await repo.saveGoal(
        workspaceId,
        { ...goalDraft, links: goal.links },
        goal,
      )
    ).links,
  ).toMatchObject([{ label: 'Practice notes' }]);
  const pending = await repo.entries(workspaceId, '2026-03-08', '2026-03-08');
  expect(pending).toMatchObject([
    {
      completed: true,
      localDate: '2026-03-08',
      links: [{ label: 'Practice notes' }],
    },
  ]);
  await repo.resetGoalsAndHabits(workspaceId);
  expect(await repo.goals(workspaceId)).toEqual([]);
  expect(await repo.habitSheet(workspaceId)).toBeUndefined();
  expect(await repo.checkIns(workspaceId)).toEqual([]);
  expect(
    await repo.entries(workspaceId, '2026-03-08', '2026-03-08'),
  ).toHaveLength(1);
  await expect(repo.saveGoal('retired', goalDraft)).rejects.toThrow(
    'workspace changed',
  );
});

it('commits a range of check-ins atomically and rejects conflicts without partial writes', async () => {
  const { repo, workspaceId } = await profile();
  const habit = await repo.saveHabit(workspaceId, habitDraft);
  const firstDay = { habitId: habit.habitId, localDate: '2026-03-06' as const };
  const secondDay = {
    habitId: habit.habitId,
    localDate: '2026-03-07' as const,
  };
  const past = await repo.logHabit(
    workspaceId,
    habit.habitId,
    firstDay.localDate,
    'completed',
    'A small step',
  );
  await expect(
    repo.updateHabitLogs(workspaceId, [
      { ...firstDay, state: 'skipped', expected: past.saved },
      { ...secondDay, localDate: '2026-03-09', state: 'completed' },
    ]),
  ).rejects.toThrow('earlier date');
  expect(await repo.checkIns(workspaceId)).toEqual([past.saved]);

  const edits = await repo.updateHabitLogs(workspaceId, [
    {
      ...firstDay,
      state: 'skipped',
      note: past.saved?.note,
      expected: past.saved,
    },
    { ...secondDay, state: 'completed', expected: null },
  ]);
  expect(edits).toMatchObject([
    { saved: { state: 'skipped', note: 'A small step' } },
    { saved: { state: 'completed' } },
  ]);
  await expect(
    repo.updateHabitLogs(workspaceId, [
      { ...secondDay, expected: null },
      { ...firstDay },
    ]),
  ).rejects.toThrow('changed');
  expect(await repo.checkIns(workspaceId)).toHaveLength(2);

  const undo = await repo.updateHabitLogs(workspaceId, [
    {
      ...firstDay,
      state: past.saved?.state,
      note: past.saved?.note,
      restoredAt: past.saved?.checkedAt,
      expected: edits[0].saved,
    },
    { ...secondDay, expected: edits[1].saved },
  ]);
  expect(undo[0].saved).toEqual(past.saved);
  expect(await repo.checkIns(workspaceId)).toEqual([past.saved]);
  await repo.setHabitTableHeader(workspaceId, false);
  expect(await repo.habitSheet(workspaceId)).toMatchObject({
    frozenHeader: false,
    habits: [{ habitId: habit.habitId }],
  });
});
