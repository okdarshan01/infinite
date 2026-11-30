import { useId } from 'react';
import type { ReviewLookBack } from '../../db/models';
import { formatLocalDate } from '../../shared/lib/local-date';
import type { reviewTrends } from '../planning/progress-summary';
import { reviewMetrics } from './review-export';
import { weekLabel } from './review-domain';
import styles from './review.module.css';

export function ReviewActivity({ data }: { data: ReviewLookBack }) {
  const id = useId();
  const hasActivity = data.days.some(({ activity }) => activity > 0);
  const items = reviewMetrics(data).filter(({ value }) => value);
  return (
    <div className={styles.stack}>
      {data.partialFirstWeek && (
        <p className={styles.subtle}>
          A partial first week. This look-back starts when this workspace was
          created.
        </p>
      )}
      {hasActivity ? (
        <p>Here’s what you made time for this week.</p>
      ) : (
        <p>
          A quiet week. That’s fine. You can still take a moment to reflect.
        </p>
      )}
      <ul className={styles.weekStrip} aria-label="Activity by day">
        {data.days.map(({ date, activity }) => (
          <li key={date} className={activity ? styles.touched : undefined}>
            <span>{formatLocalDate(date, { weekday: 'short' })}</span>
            <span>{formatLocalDate(date, { day: 'numeric' })}</span>
            {activity ? (
              <span className={styles.dayCount}>
                {activity}
                <span className={styles.visuallyHidden}>
                  {' '}
                  recorded {activity === 1 ? 'action' : 'actions'}
                </span>
              </span>
            ) : (
              <span className={styles.visuallyHidden}>No recorded actions</span>
            )}
          </li>
        ))}
      </ul>
      {items.length > 0 && (
        <dl className={styles.statGrid}>
          {items.map(({ label, value, detail }, index) => (
            <div key={label} tabIndex={0} aria-describedby={id + index}>
              <dt>{label}</dt>
              <dd>{value}</dd>
              <dd className={styles.statDetail} id={id + index}>
                {detail}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

export function ReviewTrends({
  values,
}: {
  values: ReturnType<typeof reviewTrends>;
}) {
  const latest = values.at(-1);
  const maxGoals = Math.max(1, ...values.map(({ goals }) => goals));
  return (
    <section className={styles.stack} aria-label="Eight-week trends">
      <h2>Eight weeks in view</h2>
      <p className={styles.subtle}>
        A little perspective on your check-ins and goals. The current week
        includes activity so far.
      </p>
      <div className={styles.trends} aria-hidden="true">
        {values.map(({ week, goals, habits }) => (
          <div key={week} className={styles.trendRow}>
            <span>
              {formatLocalDate(week, { month: 'short', day: 'numeric' })}
            </span>
            <div className={styles.tracks}>
              <meter
                aria-label="Habit completion"
                min={0}
                max={100}
                value={habits ?? 0}
              />
              <meter
                aria-label="Goals moved forward"
                min={0}
                max={maxGoals}
                value={goals}
              />
            </div>
          </div>
        ))}
      </div>
      <p className={styles.metadata}>
        First bar shows habit completion. Second bar shows goals moved forward.
      </p>
      <p className={styles.visuallyHidden}>
        {latest &&
          `Most recent week. ${latest.habits === null ? 'No eligible habit check-ins.' : latest.habits + '% habit completion.'} ${latest.goals} goals moved forward.`}
      </p>
      <details>
        <summary>View the eight-week data table</summary>
        <div className={styles.tableWrap}>
          <table className={styles.dataTable}>
            <caption>Habit completion and goals moved forward by week</caption>
            <thead>
              <tr>
                <th scope="col">Week</th>
                <th scope="col">Habit completion</th>
                <th scope="col">Goals moved forward</th>
              </tr>
            </thead>
            <tbody>
              {values.map(({ week, habits, goals }) => (
                <tr key={week}>
                  <th scope="row">{weekLabel(week)}</th>
                  <td>{habits === null ? 'No check-ins due' : habits + '%'}</td>
                  <td>{goals}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
