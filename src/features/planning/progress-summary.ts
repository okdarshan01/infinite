import type {
  CalendarItem,
  Goal,
  GoalMilestone,
  Habit,
  HabitLog,
  LibraryItem,
  Note,
  ReviewLookBack,
  Sheet,
} from '../../db/models';
import {
  habitCompletion,
  habitStats,
  groupHabitLogs,
} from '../../shared/lib/habit-stats';
import {
  addDays,
  datesInRange,
  localDateAt,
  startOfWeek,
} from '../../shared/lib/local-date';
import type { LocalDate } from '../../shared/lib/local-date';
import { goalProgress } from './planning-domain';

interface SummaryRecords {
  goals: readonly Goal[];
  milestones: readonly GoalMilestone[];
  habits: readonly Habit[];
  logs: readonly HabitLog[];
  entries: readonly CalendarItem[];
  notes: readonly Pick<Note, 'createdOn' | 'trashedAt'>[];
  habitSheet?: Pick<Sheet, 'kind'>;
  reading: readonly Pick<LibraryItem, 'addedAt' | 'lastOpenedAt'>[];
}

export function progressSummary(
  records: SummaryRecords,
  options: {
    from: LocalDate;
    to: LocalDate;
    today: LocalDate;
    timeZone: string;
  },
) {
  const { from, to, today, timeZone } = options;
  const through = to < today ? to : today;
  const inside = (day: LocalDate) => day >= from && day <= through;
  const stampInside = (stamp?: string) => {
    if (!stamp) return false;
    const instant = new Date(stamp);
    return (
      Number.isFinite(instant.getTime()) &&
      inside(localDateAt(instant, timeZone))
    );
  };
  const milestones = Map.groupBy(records.milestones, ({ goalId }) => goalId);
  const logs = groupHabitLogs(records.logs);
  const goals = records.goals
    .filter(
      (goal) =>
        inside(goal.dueDate) ||
        (goal.completedOn && inside(goal.completedOn)) ||
        stampInside(goal.updatedAt),
    )
    .map((goal) => ({
      status: goal.status,
      dueOn: goal.dueDate,
      progress: goalProgress(goal, milestones.get(goal.goalId) ?? []),
    }));
  const habits = records.habits
    .filter(
      (habit) =>
        habit.startOn <= through &&
        (!habit.endOn || habit.endOn >= from) &&
        (!habit.archivedOn || habit.archivedOn > from),
    )
    .map((habit) => {
      const log = logs.get(habit.habitId) ?? [];
      const streak = habitStats(habit, log, through);
      return {
        ...habitCompletion(habit, log, from, through),
        currentStreak: streak.current,
        longestStreak: streak.longest,
        streakUnit: streak.unit,
      };
    });
  return {
    range: { from, through },
    goals,
    habits,
    sheets: { habitTableCount: records.habitSheet ? 1 : 0 },
    overdue: {
      goals: records.goals.filter(
        (goal) =>
          goal.status === 'open' &&
          goal.dueDate >= from &&
          goal.dueDate < through,
      ).length,
      tasks: records.entries.filter(
        (item) =>
          item.kind === 'task' &&
          !item.completed &&
          item.localDate >= from &&
          item.localDate < through,
      ).length,
    },
    activity: {
      notesCreated: records.notes.filter(
        (note) => !note.trashedAt && inside(note.createdOn),
      ).length,
      pdfsAdded: records.reading.filter((item) => stampInside(item.addedAt))
        .length,
      pdfsLastOpened: records.reading.filter((item) =>
        stampInside(item.lastOpenedAt),
      ).length,
    },
  };
}

type ReviewRecords = Pick<
  SummaryRecords,
  'goals' | 'habits' | 'logs' | 'entries'
> & {
  notes: readonly Pick<
    Note,
    | 'createdOn'
    | 'createdAt'
    | 'updatedAt'
    | 'trashedAt'
    | 'goalId'
    | 'reviewWeekStart'
  >[];
  reading: readonly Pick<
    LibraryItem,
    'addedAt' | 'lastOpenedAt' | 'finishedAt' | 'status' | 'updatedAt'
  >[];
};

export function weeklyLookBack(
  records: ReviewRecords,
  week: LocalDate,
  today: LocalDate,
  timeZone: string,
  workspaceCreatedAt: string,
  withStreaks = true,
): ReviewLookBack {
  const end = addDays(week, 6);
  const through = end < today ? end : today;
  const local = (stamp?: string) =>
    stamp && Number.isFinite(Date.parse(stamp))
      ? localDateAt(new Date(stamp), timeZone)
      : undefined;
  const firstDay = local(workspaceCreatedAt);
  const firstObserved = firstDay && firstDay > week ? firstDay : week;
  const days = datesInRange(week, end).map((date) => ({ date, activity: 0 }));
  const byDay = new Map(days.map((day) => [day.date, day]));
  const inside = (day?: LocalDate): day is LocalDate =>
    !!day && day >= week && day <= through;
  const count = (day?: LocalDate) => {
    const bucket = inside(day) ? byDay.get(day) : undefined;
    if (bucket) bucket.activity += 1;
    return Number(Boolean(bucket));
  };
  const result: ReviewLookBack = {
    partialFirstWeek: Boolean(firstDay && firstDay > week && firstDay <= end),
    days,
    goalsProgressed: 0,
    goalsCompleted: 0,
    goalsInView: 0,
    milestones: 0,
    habitsCompleted: 0,
    habitsScheduled: 0,
    longestCurrentStreak: { days: 0, weeks: 0 },
    tasksCompleted: 0,
    pastEvents: 0,
    itemsTouched: 0,
    itemsFinished: 0,
    notesCreated: 0,
    notesEdited: 0,
    linkedNotes: 0,
  };
  const related = new Set<string>();
  const notes = records.notes.filter(
    (note) => !note.trashedAt && !note.reviewWeekStart,
  );
  const completedHabits = new Set(
    records.logs
      .filter((log) => log.state === 'completed' && inside(log.localDate))
      .map((log) => log.habitId),
  );
  for (const note of notes) {
    result.notesCreated += count(note.createdOn);
    if (inside(note.createdOn) && note.goalId) {
      related.add(note.goalId);
      result.linkedNotes += 1;
    }
    if (note.createdAt !== note.updatedAt)
      result.notesEdited += count(local(note.updatedAt));
  }
  for (const goal of records.goals) {
    if (inside(goal.dueDate)) related.add(goal.goalId);
    const completed = count(goal.completedOn);
    result.goalsCompleted += completed;
    const progress = (goal.activity ?? []).filter(
      ({ at, label }) =>
        (label === 'Advanced goal progress' ||
          label === 'Checked off a milestone') &&
        inside(local(at)),
    );
    for (const { at, label } of progress) {
      if (label === 'Checked off a milestone')
        result.milestones += count(local(at));
      else count(local(at));
    }
    if (completed || progress.length) {
      related.add(goal.goalId);
      result.goalsProgressed += 1;
    }
  }
  for (const log of records.logs) {
    if (log.state === 'completed') count(log.localDate);
  }
  const grouped = groupHabitLogs(records.logs);
  for (const habit of records.habits) {
    if (habit.goalId && completedHabits.has(habit.habitId))
      related.add(habit.goalId);
    if (
      habit.startOn > through ||
      (habit.archivedOn && habit.archivedOn < firstObserved) ||
      (habit.endOn && habit.endOn < firstObserved)
    )
      continue;
    const logs = grouped.get(habit.habitId) ?? [];
    const totals = habitCompletion(habit, logs, firstObserved, through);
    result.habitsCompleted += totals.completed;
    result.habitsScheduled += totals.scheduled;
    if (withStreaks && firstObserved <= through) {
      const streak = habitStats(habit, logs, through);
      const unit = streak.unit === 'weeks' ? 'weeks' : 'days';
      result.longestCurrentStreak[unit] = Math.max(
        result.longestCurrentStreak[unit],
        streak.current,
      );
    }
  }
  result.goalsInView = related.size;
  for (const entry of records.entries) {
    if (entry.kind === 'task' && entry.completed) {
      result.tasksCompleted += count(
        entry.completedOn ?? local(entry.updatedAt),
      );
    } else if (entry.kind === 'event' && entry.localDate < today) {
      result.pastEvents += count(entry.localDate);
    }
  }
  for (const item of records.reading) {
    const opened = local(item.lastOpenedAt);
    result.itemsTouched += count(inside(opened) ? opened : local(item.addedAt));
    if (item.status === 'finished') {
      result.itemsFinished += count(local(item.finishedAt ?? item.updatedAt));
    }
  }
  return result;
}

export function reviewTrends(
  records: ReviewRecords,
  today: LocalDate,
  timeZone: string,
  workspaceCreatedAt: string,
  snapshots: ReadonlyMap<LocalDate, ReviewLookBack>,
) {
  const latest = startOfWeek(today);
  return Array.from({ length: 8 }, (_, index) => {
    const week = addDays(latest, 7 * (index - 7));
    const stats =
      snapshots.get(week) ??
      weeklyLookBack(records, week, today, timeZone, workspaceCreatedAt, false);
    return {
      week,
      habits: stats.habitsScheduled
        ? Math.round((100 * stats.habitsCompleted) / stats.habitsScheduled)
        : null,
      goals: stats.goalsProgressed,
    };
  });
}
