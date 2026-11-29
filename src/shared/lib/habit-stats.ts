import type { Habit, HabitLog, HabitSchedule } from '../../db/models';
import { addDays, datesInRange, startOfWeek, weekday } from './local-date';
import type { LocalDate } from './local-date';

export function habitRule(habit: Habit, day: LocalDate) {
  return (
    habit.schedules.findLast(({ effectiveOn }) => effectiveOn <= day)?.rule ??
    habit.schedules[0]?.rule
  );
}

export function isScheduled(habit: Habit, day: LocalDate) {
  if (
    day < habit.startOn ||
    (habit.endOn && day > habit.endOn) ||
    (habit.archivedOn && day >= habit.archivedOn)
  )
    return false;
  const rule = habitRule(habit, day);
  return Boolean(
    rule && (rule.kind !== 'weekdays' || rule.days.includes(weekday(day))),
  );
}

export function sameRule(a: HabitSchedule | undefined, b: HabitSchedule) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function habitStats(
  habit: Habit,
  logs: readonly HabitLog[],
  today: LocalDate,
) {
  const completed = new Set(
    logs
      .filter(
        (entry) => entry.state === 'completed' && entry.localDate <= today,
      )
      .map(({ localDate }) => localDate),
  );
  const skipped = new Set(
    logs
      .filter((entry) => entry.state === 'skipped')
      .map(({ localDate }) => localDate),
  );
  const unit = habitRule(habit, today)?.kind === 'weekly' ? 'weeks' : 'days';
  const week = startOfWeek(today);
  const weeklyDates = datesInRange(week, addDays(week, 6)).filter((day) =>
    isScheduled(habit, day),
  );
  const weeklyDone = weeklyDates.filter((day) => completed.has(day)).length;
  const weeklyRule = habitRule(habit, today);
  const weeklyTarget =
    weeklyRule?.kind === 'weekly' ? weeklyRule.target : weeklyDates.length;
  const first = [...completed].sort()[0];
  let current = 0;
  let longest = 0;
  if (!first) return { current, longest, unit, weeklyDone, weeklyTarget };

  const through = habit.archivedOn ? addDays(habit.archivedOn, -1) : today;
  const last = habit.endOn && habit.endOn < through ? habit.endOn : through;
  const asOf = last < today ? last : today;
  let previousUnit: typeof unit | undefined;
  const from = unit === 'weeks' ? startOfWeek(first) : first;
  for (const day of datesInRange(from, asOf)) {
    const rule = habitRule(habit, day);
    const segment = rule?.kind === 'weekly' ? 'weeks' : 'days';
    if (segment !== previousUnit) current = 0;
    previousUnit = segment;
    if (segment !== unit || !isScheduled(habit, day)) continue;
    if (rule?.kind === 'weekly') {
      const begin = startOfWeek(day);
      if (day !== begin && day !== habit.startOn) continue;
      const end = addDays(begin, 6);
      const count = datesInRange(day, end).filter(
        (date) =>
          isScheduled(habit, date) &&
          habitRule(habit, date)?.kind === 'weekly' &&
          completed.has(date),
      ).length;
      if (count >= rule.target) current += 1;
      else if (end < today || (asOf < today && asOf <= end)) current = 0;
    } else if (completed.has(day)) current += 1;
    else if (day < today && !skipped.has(day)) current = 0;
    longest = Math.max(longest, current);
  }
  return { current, longest, unit, weeklyDone, weeklyTarget };
}

export function habitCompletion(
  habit: Habit,
  logs: readonly HabitLog[],
  start: LocalDate,
  end: LocalDate,
) {
  const days = new Map(logs.map((log) => [log.localDate, log.state]));
  const weeks = new Map<
    LocalDate,
    { actual: number; target: number; eligible: number }
  >();
  let completed = 0;
  let scheduled = 0;
  for (const day of datesInRange(start, end)) {
    if (!isScheduled(habit, day)) continue;
    const rule = habitRule(habit, day);
    const state = days.get(day);
    if (rule?.kind !== 'weekly') {
      if (state !== 'skipped') scheduled += 1;
      if (state === 'completed') completed += 1;
      continue;
    }
    const week = startOfWeek(day);
    const entry = weeks.get(week) ?? {
      actual: 0,
      target: rule.target,
      eligible: 0,
    };
    entry.actual += Number(state === 'completed');
    entry.eligible += 1;
    weeks.set(week, entry);
  }
  for (const { actual, target, eligible } of weeks.values()) {
    scheduled += Math.min(target, eligible);
    completed += Math.min(actual, target);
  }
  return {
    completed,
    scheduled,
    rate: scheduled ? Math.round((completed / scheduled) * 100) : null,
  };
}

export function groupHabitLogs(logs: readonly HabitLog[]) {
  return Map.groupBy(logs, ({ habitId }) => habitId);
}
