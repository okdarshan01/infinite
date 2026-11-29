import type {
  Goal,
  GoalMilestone,
  CalendarItem,
  HabitSchedule,
} from '../../db/models';
import { addDays, readLocalDate } from '../../shared/lib/local-date';
import type { LocalDate } from '../../shared/lib/local-date';

export function goalProgress(goal: Goal, milestones: readonly GoalMilestone[]) {
  if (
    goal.status === 'complete' ||
    (goal.status === 'archived' && goal.completedOn)
  )
    return 100;
  if (goal.progressMode !== 'milestones') return goal.manualProgress ?? 0;
  return milestones.length
    ? Math.round(
        (milestones.filter((milestone) => milestone.completed).length /
          milestones.length) *
          100,
      )
    : 0;
}

export function goalTiming(goal: Goal, today: LocalDate) {
  if (goal.status !== 'open') return undefined;
  if (goal.dueDate < today) return 'Past target date';
  if (goal.dueDate === today) return 'Due today';
  if (goal.dueDate <= addDays(today, 7)) return 'Due within a week';
  return undefined;
}

export function timeMinutes(time: string) {
  if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(time)) return undefined;
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function overlapLayout(items: readonly CalendarItem[]) {
  const ordered = items
    .flatMap((item) => {
      const start = timeMinutes(item.startTime ?? '');
      const end = timeMinutes(item.endTime ?? '');
      return start === undefined || end === undefined || start >= end
        ? []
        : [{ item, start, end }];
    })
    .sort(
      (a, b) =>
        a.start - b.start ||
        a.end - b.end ||
        a.item.calendarItemId.localeCompare(b.item.calendarItemId),
    );
  const laneEnds: number[] = [];
  return ordered.map((entry) => {
    const available = laneEnds.findIndex((end) => end <= entry.start);
    const lane = available < 0 ? laneEnds.length : available;
    laneEnds[lane] = entry.end;
    return { ...entry, lane };
  });
}

export class PlanningError extends Error {}

export function requireTitle(value: string) {
  const title = value.trim();
  if (!title || title.length > 160)
    throw new PlanningError('Enter a title between 1 and 160 characters.');
  return title;
}

export function requireDay(value?: string) {
  const day = value ? readLocalDate(value) : undefined;
  if (!day) throw new PlanningError('Choose a valid date.');
  return day;
}

export function validateGoalDates(dueDate: LocalDate, startOn?: LocalDate) {
  if (!readLocalDate(dueDate) || (startOn && !readLocalDate(startOn)))
    return 'Choose a valid target date.';
  if (startOn && startOn > dueDate)
    return 'Choose a target date on or after the start date.';
  return undefined;
}

export function validateSchedule(schedule: HabitSchedule) {
  if (
    schedule.kind === 'weekdays' &&
    (!schedule.days.length ||
      schedule.days.some(
        (value) => !Number.isInteger(value) || value < 0 || value > 6,
      ))
  )
    return 'Choose at least one weekday.';
  if (
    schedule.kind === 'weekly' &&
    (!Number.isInteger(schedule.target) ||
      schedule.target < 1 ||
      schedule.target > 7)
  )
    return 'Choose a weekly target from 1 to 7.';
  return undefined;
}

export function validateEntryTime(start?: string, end?: string) {
  if (!start && !end) return;
  const from = timeMinutes(start ?? '');
  const to = timeMinutes(end ?? '');
  if (from === undefined || to === undefined || to <= from)
    return 'Choose an end time after the start time on the same day.';
  return undefined;
}
