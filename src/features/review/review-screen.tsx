import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useSettings } from '../../app/settings-context';
import { flushPendingEdits } from '../../app/pending-edits';
import type { Goal, ReviewAnswers, WeeklyReview } from '../../db/models';
import { planningRepository } from '../../db/planning-repository';
import { addDays, readLocalDate } from '../../shared/lib/local-date';
import type { LocalDate } from '../../shared/lib/local-date';
import { useLiveData } from '../../shared/lib/use-live-data';
import { useLocalToday } from '../../shared/lib/use-local-today';
import { Button, Input } from '../../shared/ui/controls';
import { Dialog } from '../../shared/ui/dialog';
import { Icon } from '../../shared/ui/icons';
import { Card, EmptyState, Skeleton } from '../../shared/ui/surfaces';
import { ReviewTrends } from './review-activity';
import {
  focusLabels,
  reviewPath,
  reviewWeek,
  weekLabel,
} from './review-domain';
import { DraftReview, CompletedReview } from './review-editor';
import { ReviewReminderCard } from './review-reminder';
import { ReviewConflict, reviewRepository } from './review-repository';
import styles from './review.module.css';

export function ReviewHistory({
  rows,
  goals,
}: {
  rows: WeeklyReview[];
  goals: Goal[];
}) {
  if (!rows.length)
    return <p>No reviews yet. Each week you save will find a place here.</p>;
  return (
    <ul className={styles.history}>
      {rows.map((review) => {
        const highlight = [
          review.wins,
          review.learned,
          review.intention,
          review.challenges,
        ].find((text) => text.trim());
        const focus =
          review.status === 'completed' && review.snapshot
            ? review.snapshot.focusGoals
            : focusLabels(review.focusGoalIds, goals);
        return (
          <li key={review.reviewId}>
            <div className={styles.split}>
              <Link to={reviewPath(review.weekStart)}>
                {weekLabel(review.weekStart)}
              </Link>
              <span className={styles.badge}>
                {review.status === 'completed' ? 'Completed' : 'Draft'}
              </span>
            </div>
            {highlight && (
              <p className={styles.highlight}>
                {highlight.trim().split(/\r?\n/)[0]}
              </p>
            )}
            {focus.length > 0 && (
              <p className={styles.metadata}>
                Focus · {focus.map(({ title }) => title).join(', ')}
              </p>
            )}
            {review.energy && (
              <p className={styles.metadata}>Energy · {review.energy} of 5</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ReviewHome() {
  const { workspace } = useSettings();
  const today = useLocalToday();
  const week = reviewWeek(today);
  const previous = addDays(week, -7);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const historyHeading = useRef<HTMLHeadingElement>(null);
  const [cursors, setCursors] = useState<LocalDate[]>([]);
  const [retry, setRetry] = useState(0);
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cursor = cursors.at(-1);
  const workspaceId = workspace.workspaceId;
  const read = useCallback(async () => {
    const [current, history, goals] = await Promise.all([
      reviewRepository.read(workspaceId, week),
      reviewRepository.history(workspaceId, cursor ?? week),
      planningRepository.goals(workspaceId),
    ]);
    return { current, history, goals, retry };
  }, [workspaceId, week, cursor, retry]);
  const state = useLiveData(read);
  const readTrends = useCallback(
    () => reviewRepository.trends(workspaceId, today),
    [workspaceId, today],
  );
  const trends = useLiveData(readTrends);

  useEffect(() => {
    if (params.get('panel') === 'history') historyHeading.current?.focus();
  }, [params]);

  async function start(day: LocalDate) {
    setBusy(true);
    setError('');
    try {
      const saved = await reviewRepository.start(workspaceId, day);
      void navigate(reviewPath(saved.weekStart));
    } catch {
      setError(
        'The review couldn’t open. Check browser storage and try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  const status = state?.data?.current?.status;
  return (
    <div className={styles.page}>
      <Card className={styles.hero}>
        <div className={styles.mark}>
          <Icon name="review" size={26} />
        </div>
        <h2>This week’s review</h2>
        <p className={styles.metadata}>
          {weekLabel(week)}{' '}
          {status
            ? '· ' + (status === 'completed' ? 'Completed' : 'Draft')
            : ''}
        </p>
        <p>
          Take a quiet moment for what you learned and what you’d like to carry
          forward.
        </p>
        <div className={styles.actions}>
          {status ? (
            <Link to={reviewPath(week)}>
              {status === 'completed' ? 'View review' : 'Continue review'}
            </Link>
          ) : (
            <Button loading={busy} onClick={() => void start(week)}>
              Start review
            </Button>
          )}
        </div>
      </Card>
      <ReviewReminderCard location="review" />
      <div className={styles.dashboard}>
        <Card className={styles.stack}>
          <h2 ref={historyHeading} tabIndex={-1}>
            Review history
          </h2>
          <p>
            <Link to={reviewPath(previous)}>
              Last week · {weekLabel(previous)}
            </Link>
          </p>
          <form
            className={styles.actions}
            onSubmit={(event) => {
              event.preventDefault();
              const day = readLocalDate(date);
              if (day && day < week) void start(day);
            }}
          >
            <Input
              label="Choose a date from an earlier week"
              type="date"
              value={date}
              max={addDays(week, -1)}
              onChange={(event) => setDate(event.target.value)}
              required
            />
            <Button type="submit" variant="secondary" disabled={!date || busy}>
              Open week
            </Button>
          </form>
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          {!state && <Skeleton label="Opening review history" />}
          {state?.failed && (
            <div className={styles.stack}>
              <p role="alert">Review history couldn’t be opened.</p>
              <div>
                <Button
                  variant="secondary"
                  onClick={() => setRetry((value) => value + 1)}
                >
                  Try again
                </Button>
              </div>
            </div>
          )}
          {state?.data && (
            <>
              <ReviewHistory
                rows={state.data.history.rows}
                goals={state.data.goals}
              />
              <div className={styles.actions}>
                {cursor && (
                  <Button
                    variant="quiet"
                    onClick={() => setCursors(cursors.slice(0, -1))}
                  >
                    Newer reviews
                  </Button>
                )}
                {state.data.history.next && (
                  <Button
                    variant="quiet"
                    onClick={() =>
                      setCursors([...cursors, state.data!.history.next!])
                    }
                  >
                    Older reviews
                  </Button>
                )}
              </div>
            </>
          )}
        </Card>
        <Card className={styles.stack}>
          {!trends && <Skeleton label="Gathering eight weeks of activity" />}
          {trends?.failed && (
            <p role="alert">
              Trends couldn’t be loaded. Your reviews are still available.
            </p>
          )}
          {trends?.data && <ReviewTrends values={trends.data} />}
        </Card>
      </div>
    </div>
  );
}

function ReviewWeekScreen({ week }: { week: LocalDate }) {
  const { workspace } = useSettings();
  const workspaceId = workspace.workspaceId;
  const navigate = useNavigate();
  const today = useLocalToday();
  const [state, setState] = useState<{
    review?: WeeklyReview;
    recovered?: ReviewAnswers;
  }>();
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [justCompleted, setJustCompleted] = useState(false);
  const [error, setError] = useState('');
  const safe = useRef<HTMLButtonElement>(null);
  const savedDraft = useCallback(
    (review: WeeklyReview) => setState({ review }),
    [],
  );
  async function confirmDeletion() {
    setError('');
    if (await flushPendingEdits()) setDeleting(true);
  }

  useEffect(() => {
    let active = true;
    void reviewRepository.editor(workspaceId, week).then(
      (value) => {
        if (active) setState(value);
      },
      () => {
        if (active) setLoadError(true);
      },
    );
    return () => {
      active = false;
    };
  }, [workspaceId, week, attempt]);

  async function change(action: 'start' | 'reopen' | 'delete') {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (action === 'start') {
        const review = await reviewRepository.start(workspaceId, week);
        if (review.weekStart !== week)
          void navigate(reviewPath(review.weekStart), { replace: true });
        else setState({ review });
      } else if (state?.review) {
        if (action === 'delete') {
          await reviewRepository.delete(state.review);
          void navigate('/review', { replace: true });
        } else {
          const review = await reviewRepository.reopen(state.review);
          setJustCompleted(false);
          setState({ review });
          void navigate(reviewPath(review.weekStart) + '?step=reflect', {
            replace: true,
          });
        }
      }
    } catch (reason) {
      setError(
        reason instanceof ReviewConflict
          ? reason.message
          : 'The review couldn’t be changed. Try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  const review = state?.review;
  return (
    <div className={styles.page}>
      <div className={styles.split}>
        <div>
          <Link to="/review?panel=history">Back to review history</Link>
          <h2>{weekLabel(week)}</h2>
        </div>
        {review?.status === 'completed' && (
          <Button
            variant="secondary"
            loading={busy && !deleting}
            onClick={() => void change('reopen')}
          >
            Reopen for editing
          </Button>
        )}
      </div>
      {!state &&
        (loadError ? (
          <Card className={styles.stack}>
            <p role="alert">This review couldn’t be opened.</p>
            <div>
              <Button
                variant="secondary"
                onClick={() => {
                  setLoadError(false);
                  setAttempt((value) => value + 1);
                }}
              >
                Try again
              </Button>
            </div>
          </Card>
        ) : (
          <Skeleton label="Opening weekly review" />
        ))}
      {state && !review && (
        <Card>
          <EmptyState
            title={
              week > reviewWeek(today)
                ? 'This week is still ahead'
                : 'A few minutes for your week'
            }
            description={
              week > reviewWeek(today)
                ? 'Choose this week or an earlier week from review history.'
                : 'Look back at what you made time for. Write as much or as little as you like.'
            }
            action={
              week <= reviewWeek(today) ? (
                <Button loading={busy} onClick={() => void change('start')}>
                  Start review
                </Button>
              ) : undefined
            }
          />
        </Card>
      )}
      {review?.status === 'draft' && (
        <DraftReview
          key={review.reviewId}
          review={review}
          recovered={state?.recovered}
          onSaved={savedDraft}
          complete={(saved) => {
            setJustCompleted(true);
            setState({ review: saved });
          }}
        />
      )}
      {review?.status === 'completed' && (
        <CompletedReview review={review} justCompleted={justCompleted} />
      )}
      {error && !deleting && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {review && (
        <div>
          <Button variant="quiet" onClick={() => void confirmDeletion()}>
            Delete review
          </Button>
        </div>
      )}
      {deleting && (
        <Dialog
          open
          title="Delete this review?"
          initialFocus={safe}
          dismissible={!busy}
          onClose={() => setDeleting(false)}
        >
          <p>
            This removes the reflection and its saved look-back from this
            device. A note or download you created remains available separately.
          </p>
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
          <div className={styles.actions}>
            <Button
              ref={safe}
              disabled={busy}
              variant="secondary"
              onClick={() => setDeleting(false)}
            >
              Keep review
            </Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={() => void change('delete')}
            >
              Delete review
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

export default function ReviewScreen() {
  const { weekStart } = useParams();
  if (!weekStart) return <ReviewHome />;
  const date = readLocalDate(weekStart);
  if (date) return <ReviewWeekScreen key={date} week={date} />;
  return (
    <Card>
      <EmptyState
        title="That week couldn’t be opened"
        description="Choose a week from your review history."
        action={<Link to="/review">Back to Weekly Review</Link>}
      />
    </Card>
  );
}
