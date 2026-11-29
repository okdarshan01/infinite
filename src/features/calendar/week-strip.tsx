import { useRef } from 'react';
import {
  addDays,
  datesInRange,
  formatLocalDate,
} from '../../shared/lib/local-date';
import type { LocalDate } from '../../shared/lib/local-date';
import styles from './calendar.module.css';

export type DayCounts = { entries: number; goals: number; habits: number };

export function WeekStrip({
  start,
  selected,
  today,
  counts,
  choose,
}: {
  start: LocalDate;
  selected: LocalDate;
  today: LocalDate;
  counts: Map<LocalDate, DayCounts>;
  choose: (day: LocalDate) => void;
}) {
  const focusNext = useRef<LocalDate>(undefined);
  const days = datesInRange(start, addDays(start, 6));
  return (
    <div className={styles.week} role="group" aria-label="Days of the week">
      {days.map((day) => {
        const summary = counts.get(day);
        const shortDay = formatLocalDate(day, { weekday: 'short' });
        const dayNumber = Number(day.slice(-2));
        const items = [
          summary?.entries
            ? summary.entries +
              ' ' +
              (summary.entries === 1 ? 'entry' : 'entries')
            : '',
          summary?.goals
            ? summary.goals + ' ' + (summary.goals === 1 ? 'goal' : 'goals')
            : '',
          summary?.habits
            ? summary.habits + ' ' + (summary.habits === 1 ? 'habit' : 'habits')
            : '',
        ].filter(Boolean);
        return (
          <button
            key={day}
            type="button"
            ref={(button) => {
              if (button && focusNext.current === day) {
                button.focus();
                focusNext.current = undefined;
              }
            }}
            aria-description={[
              formatLocalDate(day, { dateStyle: 'full' }),
              items.join(', '),
            ]
              .filter(Boolean)
              .join(', ')}
            aria-current={day === today ? 'date' : undefined}
            aria-pressed={day === selected}
            tabIndex={day === selected ? 0 : -1}
            onClick={() => choose(day)}
            onKeyDown={(event) => {
              let next: LocalDate;
              switch (event.key) {
                case 'ArrowLeft':
                  next = addDays(day, -1);
                  break;
                case 'ArrowRight':
                  next = addDays(day, 1);
                  break;
                case 'ArrowUp':
                case 'PageUp':
                  next = addDays(day, -7);
                  break;
                case 'ArrowDown':
                case 'PageDown':
                  next = addDays(day, 7);
                  break;
                case 'Home':
                  next = start;
                  break;
                case 'End':
                  next = addDays(start, 6);
                  break;
                default:
                  return;
              }
              event.preventDefault();
              if (next !== day) {
                focusNext.current = next;
                choose(next);
              }
            }}
          >
            <span>{shortDay}</span> <strong>{dayNumber}</strong>{' '}
            {items.length > 0 && <small>{items.join(' · ')}</small>}
          </button>
        );
      })}
    </div>
  );
}
