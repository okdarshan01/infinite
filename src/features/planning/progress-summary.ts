import type {
  CalendarItem,
  Goal,
  GoalMilestone,
  Habit,
  HabitLog,
  LibraryItem,
  Note,
  Sheet,
} from '../../db/models';
import {
  habitCompletion,
  habitStats,
  groupHabitLogs,
} from '../../shared/lib/habit-stats';
import { localDateAt } from '../../shared/lib/local-date';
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
