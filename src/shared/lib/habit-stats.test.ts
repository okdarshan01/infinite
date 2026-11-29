import { expect, it } from 'vitest';
import type { Habit, HabitLog } from '../../db/models';
import {
  habitCompletion,
  habitRule,
  habitStats,
  isScheduled,
} from './habit-stats';
import type { LocalDate } from './local-date';

function habit(overrides: Partial<Habit> = {}): Habit {
  return {
    habitId: 'reading',
    title: 'Read a study guide',
    createdOn: '2026-03-01',
    startOn: '2026-03-01',
    status: 'active',
    links: [],
    revision: 0,
    schedules: [{ effectiveOn: '2026-03-01', rule: { kind: 'daily' } }],
    ...overrides,
  };
}

function log(day: LocalDate, state: HabitLog['state'] = 'completed'): HabitLog {
  return {
    workspaceId: 'demo',
    sheetId: 'practice',
    habitId: 'reading',
    localDate: day,
    checkedAt: day + 'T02:00:00Z',
    state,
  };
}

it('keeps a daily streak through a skip and the open day, and breaks it on a missed day', () => {
  const record = habit();
  const logs = [
    log('2026-03-06'),
    log('2026-03-07', 'skipped'),
    log('2026-03-08'),
  ];
  expect(habitStats(record, logs, '2026-03-09')).toMatchObject({
    current: 2,
    longest: 2,
    unit: 'days',
  });
  expect(habitStats(record, logs, '2026-03-10')).toMatchObject({
    current: 0,
    longest: 2,
  });
  expect(
    habitStats(record, [...logs, log('2026-03-09')], '2026-03-10'),
  ).toMatchObject({ current: 3, longest: 3 });
});

it('bridges unscheduled days and respects the effective date of schedule edits', () => {
  const record = habit({
    schedules: [
      {
        effectiveOn: '2026-03-01',
        rule: { kind: 'weekdays', days: [1, 3, 5] },
      },
      { effectiveOn: '2026-03-10', rule: { kind: 'daily' } },
    ],
  });
  expect(isScheduled(record, '2026-03-08')).toBe(false);
  expect(isScheduled(record, '2026-03-09')).toBe(true);
  expect(habitRule(record, '2026-03-10')).toEqual({ kind: 'daily' });
  const logs = [
    log('2026-03-04'),
    log('2026-03-06'),
    log('2026-03-09'),
    log('2026-03-10'),
  ];
  expect(habitStats(record, logs, '2026-03-11')).toMatchObject({
    current: 4,
    longest: 4,
  });
});

it('counts completed Monday-start weeks and holds an unfinished current week open', () => {
  const record = habit({
    startOn: '2026-03-04',
    schedules: [
      { effectiveOn: '2026-03-04', rule: { kind: 'weekly', target: 2 } },
    ],
  });
  const logs = ['2026-03-05', '2026-03-08', '2026-03-09', '2026-03-13'].map(
    (day) => log(day as LocalDate),
  );
  expect(habitStats(record, logs, '2026-03-16')).toMatchObject({
    current: 2,
    longest: 2,
    unit: 'weeks',
    weeklyDone: 0,
    weeklyTarget: 2,
  });
  expect(
    habitStats(record, [...logs, log('2026-03-20', 'skipped')], '2026-03-23'),
  ).toMatchObject({ current: 0, longest: 2 });
  expect(
    habitStats(
      record,
      [...logs, log('2026-03-18'), log('2026-03-19'), log('2026-03-25')],
      '2026-03-19',
    ),
  ).toMatchObject({ current: 3, longest: 3, weeklyDone: 2 });
});

it('reads historical streaks through the final scheduled day and excludes skips from daily rates', () => {
  const record = habit({ archivedOn: '2026-03-11', status: 'archived' });
  const logs = [
    log('2026-03-07'),
    log('2026-03-08', 'skipped'),
    log('2026-03-09'),
    log('2026-03-10'),
  ];
  expect(isScheduled(record, '2026-03-11')).toBe(false);
  expect(habitStats(record, logs, '2026-03-13')).toMatchObject({
    current: 3,
    longest: 3,
  });
  expect(habitCompletion(record, logs, '2026-03-06', '2026-03-13')).toEqual({
    completed: 3,
    scheduled: 4,
    rate: 75,
  });
  expect(
    habitCompletion(record, logs, '2026-03-11', '2026-03-13').rate,
  ).toBeNull();
});
