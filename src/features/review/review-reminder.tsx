import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { useSettings } from '../../app/settings-context';
import { addDays } from '../../shared/lib/local-date';
import { useLocalToday } from '../../shared/lib/use-local-today';
import { useLiveData } from '../../shared/lib/use-live-data';
import { Button } from '../../shared/ui/controls';
import { Card } from '../../shared/ui/surfaces';
import {
  defaultReviewReminder,
  reviewPath,
  reviewReminderTarget,
  reviewWeek,
  weekLabel,
} from './review-domain';
import { reviewRepository } from './review-repository';
import styles from './review.module.css';

const reminderDays = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function ReviewReminderSettings() {
  const { device } = useSettings();
  const preference = device.reviewReminder ?? defaultReviewReminder;
  const [error, setError] = useState('');
  function save(change: Parameters<typeof reviewRepository.setReminder>[0]) {
    setError('');
    void reviewRepository
      .setReminder({ ...change, snooze: undefined })
      .catch(() =>
        setError('The reminder setting couldn’t be saved. Try again.'),
      );
  }
  return (
    <Card className={styles.stack}>
      <h2>Weekly Review</h2>
      <p>Show a quiet reminder inside Liminal on your chosen day.</p>
      <label className={styles.choice}>
        <input
          type="checkbox"
          checked={preference.enabled}
          onChange={(event) => save({ enabled: event.target.checked })}
        />
        Remind me to review my week
      </label>
      <label className={styles.field}>
        Review day
        <select
          value={preference.day}
          onChange={(event) => save({ day: Number(event.target.value) })}
        >
          {reminderDays.map((day, index) => (
            <option key={day} value={index}>
              {day}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </Card>
  );
}

export function ReviewReminderCard({
  location,
}: {
  location: 'today' | 'review';
}) {
  const { workspace, device } = useSettings();
  const today = useLocalToday();
  const currentWeek = reviewWeek(today);
  const target = reviewReminderTarget(today, device.reviewReminder);
  const read = useCallback(async () => {
    const current = await reviewRepository.read(
      workspace.workspaceId,
      currentWeek,
    );
    const selected =
      target === currentWeek
        ? current
        : target
          ? await reviewRepository.read(workspace.workspaceId, target)
          : undefined;
    return { current, selected };
  }, [currentWeek, target, workspace.workspaceId]);
  const result = useLiveData(read);
  const [error, setError] = useState('');
  async function dismiss(mode: 'snooze' | 'off') {
    setError('');
    try {
      await reviewRepository.setReminder(
        mode === 'snooze' && target
          ? { snooze: { on: addDays(today, 1), weekStart: target } }
          : { enabled: false, snooze: undefined },
      );
    } catch {
      setError('The reminder preference couldn’t be saved. Try again.');
    }
  }

  if (!result?.data) return null;
  const due = target && result.data.selected?.status !== 'completed';
  const draft = result.data.current?.status === 'draft';
  if (!due && !(location === 'today' && draft)) return null;
  const destination = due ? target : currentWeek;
  const label =
    destination !== currentWeek
      ? 'Catch up on your review'
      : location === 'review'
        ? 'Review day'
        : 'This week’s review';
  const Heading = location === 'today' ? 'h3' : 'h2';
  return (
    <section className={styles.reminder} aria-label="Weekly Review reminder">
      <Heading>{label}</Heading>
      <p>
        {due
          ? `Take a quiet moment for ${weekLabel(destination)}.`
          : 'Your draft is ready when you are.'}
      </p>
      <div className={styles.actions}>
        {location === 'today' || destination !== currentWeek ? (
          <Link to={reviewPath(destination)}>
            {result.data.selected?.status === 'draft' || (!due && draft)
              ? 'Continue review'
              : 'Open review'}
          </Link>
        ) : null}
        {due && (
          <>
            <Button variant="quiet" onClick={() => void dismiss('snooze')}>
              Not now
            </Button>
            <Button variant="quiet" onClick={() => void dismiss('off')}>
              Don’t remind me
            </Button>
          </>
        )}
      </div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
