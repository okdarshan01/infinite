import { useMemo } from 'react';
import type { Habit, HabitLog } from '../../db/models';
import { isScheduled } from '../../shared/lib/habit-stats';
import {
  addDays,
  datesInRange,
  formatLocalDate,
  startOfWeek,
} from '../../shared/lib/local-date';
import type { LocalDate } from '../../shared/lib/local-date';
import styles from './habits.module.css';

export function HabitHeatmap({
  habit,
  logs,
  today,
  weeks,
}: {
  habit: Habit;
  logs: HabitLog[];
  today: LocalDate;
  weeks: number;
}) {
  const cells = useMemo(() => {
    const thisWeek = startOfWeek(today);
    const states = new Map(logs.map((entry) => [entry.localDate, entry.state]));
    return datesInRange(
      addDays(thisWeek, -(weeks - 1) * 7),
      addDays(thisWeek, 6),
    ).map((date) => ({
      date,
      state:
        states.get(date) ??
        (date > today
          ? 'outside'
          : isScheduled(habit, date)
            ? date === today
              ? 'open'
              : 'missed'
            : 'outside'),
    }));
  }, [habit, logs, today, weeks]);
  const count = cells.filter(({ state }) => state === 'completed').length;
  const skipped = cells.filter(({ state }) => state === 'skipped').length;
  return (
    <div className={styles.heatmap}>
      <div
        className={styles.heatmapScroll}
        tabIndex={weeks > 20 ? 0 : undefined}
        role="region"
        aria-label={
          'Check-in heatmap for ' + habit.title + ', ' + weeks + ' weeks'
        }
      >
        <div className={styles.heatmapCells} aria-hidden="true">
          {cells.map(({ date, state }) => (
            <span key={date} data-state={state} title={date + ' · ' + state}>
              {state === 'completed'
                ? '✓'
                : state === 'skipped'
                  ? '–'
                  : state === 'missed'
                    ? '·'
                    : ''}
            </span>
          ))}
        </div>
      </div>
      <p>
        {formatLocalDate(cells[0].date, { month: 'short', day: 'numeric' })} to{' '}
        {formatLocalDate(today, { month: 'short', day: 'numeric' })} · {count}{' '}
        completed · {skipped} skipped
      </p>
    </div>
  );
}
