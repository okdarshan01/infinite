import { expect, it } from 'vitest';
import type {
  CalendarItem,
  Goal,
  GoalMilestone,
  Habit,
  HabitLog,
} from '../../db/models';
import { goalProgress, goalTiming, overlapLayout } from './planning-domain';
import { progressSummary } from './progress-summary';

const record = {
  workspaceId: 'workspace',
  revision: 0,
  createdAt: '2026-11-28T00:00:00Z',
  updatedAt: '2026-11-28T00:00:00Z',
};
const goal: Goal = {
  ...record,
  goalId: 'goal-id',
  title: 'Private goal title',
  description: 'Private description',
  dueDate: '2026-11-28',
  status: 'open',
  progressMode: 'milestones',
};
const milestones: GoalMilestone[] = [true, false, true].map(
  (completed, index) => ({
    ...record,
    goalId: goal.goalId,
    milestoneId: 'step-' + index,
    title: 'Private milestone title',
    completed,
    position: index,
  }),
);
const entry: CalendarItem = {
  ...record,
  calendarItemId: 'entry-id',
  title: 'Private calendar title',
  localDate: '2026-11-28',
  kind: 'task',
  completed: false,
  links: [],
};

it('derives goal progress and uses calm due-date labels only for active goals', () => {
  expect(goalProgress(goal, milestones)).toBe(67);
  expect(goalProgress(goal, [])).toBe(0);
  expect(
    goalProgress(
      { ...goal, progressMode: 'manual', manualProgress: 20 },
      milestones,
    ),
  ).toBe(20);
  expect(goalProgress({ ...goal, status: 'complete' }, milestones)).toBe(100);
  expect(
    goalProgress(
      { ...goal, status: 'archived', completedOn: '2026-11-28' },
      milestones,
    ),
  ).toBe(100);
  expect(goalTiming(goal, '2026-11-29')).toBe('Past target date');
  expect(goalTiming(goal, '2026-11-28')).toBe('Due today');
  expect(goalTiming(goal, '2026-11-27')).toBe('Due within a week');
  expect(
    goalTiming({ ...goal, status: 'paused' }, '2026-11-29'),
  ).toBeUndefined();
});

it('assigns overlapping timed entries separate lanes and reuses a lane when times touch', () => {
  const entries = [
    { ...entry, calendarItemId: 'a', startTime: '08:00', endTime: '09:00' },
    { ...entry, calendarItemId: 'b', startTime: '08:15', endTime: '09:15' },
    { ...entry, calendarItemId: 'c', startTime: '09:00', endTime: '10:00' },
    { ...entry, calendarItemId: 'all' },
  ];
  expect(
    overlapLayout(entries).map(({ item, lane }) => [item.calendarItemId, lane]),
  ).toEqual([
    ['a', 0],
    ['b', 1],
    ['c', 0],
  ]);
});

it('produces bounded aggregate progress without private content, and counts reading by zone', () => {
  const habit: Habit = {
    habitId: 'hidden-habit-id',
    title: 'Private habit title',
    links: [],
    createdOn: '2026-11-26',
    startOn: '2026-11-26',
    status: 'active',
    revision: 0,
    schedules: [{ effectiveOn: '2026-11-26', rule: { kind: 'daily' } }],
  };
  const log: HabitLog = {
    workspaceId: 'workspace',
    sheetId: 'sheet',
    habitId: habit.habitId,
    localDate: '2026-11-28',
    checkedAt: '2026-11-28T01:00:00Z',
    state: 'completed',
    note: 'Private check-in note',
  };
  const result = progressSummary(
    {
      goals: [goal],
      habitSheet: { kind: 'habits' },
      milestones,
      habits: [habit],
      logs: [log, { ...log, localDate: '2026-11-30' }],
      entries: [entry, { ...entry, localDate: '2026-11-29' }],
      notes: [
        { createdOn: '2026-11-29', trashedAt: null },
        { createdOn: '2026-11-28', trashedAt: 'then' },
        { createdOn: '2026-11-30', trashedAt: null },
      ],
      reading: [
        { addedAt: '2026-11-28T18:40:00Z', lastOpenedAt: 'bad date' },
        {
          addedAt: '2026-11-15T00:00:00Z',
          lastOpenedAt: '2026-11-29T18:20:00Z',
        },
      ],
    },
    {
      from: '2026-11-28',
      to: '2026-11-30',
      today: '2026-11-29',
      timeZone: 'Asia/Kolkata',
    },
  );
  expect(result).toEqual({
    range: { from: '2026-11-28', through: '2026-11-29' },
    goals: [{ status: 'open', dueOn: '2026-11-28', progress: 67 }],
    habits: [
      {
        completed: 1,
        scheduled: 2,
        rate: 50,
        currentStreak: 1,
        longestStreak: 1,
        streakUnit: 'days',
      },
    ],
    sheets: { habitTableCount: 1 },
    overdue: { goals: 1, tasks: 1 },
    activity: { notesCreated: 1, pdfsAdded: 1, pdfsLastOpened: 1 },
  });
  expect(JSON.stringify(result)).not.toMatch(/Private|goal-id|hidden-habit-id/);
});
