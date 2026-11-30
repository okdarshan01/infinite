import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useSettings } from '../../app/settings-context';
import { flushPendingEdits } from '../../app/pending-edits';
import type { Goal, ReviewAnswers, WeeklyReview } from '../../db/models';
import { planningRepository } from '../../db/planning-repository';
import { addDays, readLocalDate } from '../../shared/lib/local-date';
import { useLiveData } from '../../shared/lib/use-live-data';
import { useLocalToday } from '../../shared/lib/use-local-today';
import { Button, Input, Textarea } from '../../shared/ui/controls';
import { Dialog } from '../../shared/ui/dialog';
import { Card, Skeleton } from '../../shared/ui/surfaces';
import { useToast } from '../../shared/ui/toast';
import { mockCoachBuild, useCoachSession } from '../coach/coach-session';
import { ReviewActivity } from './review-activity';
import {
  focusLabels,
  reflectionLimit,
  reviewAnswerFields,
  reviewFocusLimit,
  weekLabel,
  weeklyCoachPrompt,
} from './review-domain';
import { reviewMarkdown } from './review-export';
import { reviewRepository } from './review-repository';
import { useReviewAutosave } from './use-review-autosave';
import styles from './review.module.css';

const steps = ['Look back', 'Reflect', 'Plan next week', 'Done'];
const stepKeys = ['look-back', 'reflect', 'plan'];
const energies = [1, 2, 3, 4, 5] as const;

export function ReflectStep({
  draft,
  change,
}: {
  draft: ReviewAnswers;
  change: (patch: Partial<ReviewAnswers>) => void;
}) {
  return (
    <div className={styles.stack}>
      <p>Write a few words if they help. Every question is optional.</p>
      {(['wins', 'challenges', 'learned'] as const).map((field) => (
        <Textarea
          key={field}
          label={reviewAnswerFields[field]}
          value={draft[field]}
          maxLength={reflectionLimit}
          rows={3}
          onChange={(event) => change({ [field]: event.target.value })}
        />
      ))}
      <fieldset className={styles.fieldset}>
        <legend>Energy this week (optional)</legend>
        <p className={styles.metadata}>From 1, low, to 5, high.</p>
        <div className={styles.actions}>
          {energies.map((energy) => (
            <label key={energy} className={styles.choice}>
              <input
                type="radio"
                name="review-energy"
                checked={draft.energy === energy}
                onChange={() => change({ energy })}
              />
              {energy}
            </label>
          ))}
          {draft.energy && (
            <Button
              variant="quiet"
              onClick={() => change({ energy: undefined })}
            >
              Clear energy
            </Button>
          )}
        </div>
      </fieldset>
    </div>
  );
}

export function FocusGoalPicker({
  goals,
  value,
  change,
}: {
  goals: readonly Goal[];
  value: readonly string[];
  change: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState('');
  const search = query.trim().toLocaleLowerCase();
  const active = goals.filter(
    ({ status, title }) =>
      status === 'open' && title.toLocaleLowerCase().includes(search),
  );
  const selected = new Set(value);
  const unavailable = focusLabels(value, goals).filter(
    ({ goalId }) =>
      !goals.some((goal) => goal.goalId === goalId && goal.status === 'open'),
  );
  return (
    <fieldset className={styles.fieldset}>
      <legend>Focus goals (optional)</legend>
      <p role="status">
        {value.length} of {reviewFocusLimit} selected. Choose a few goals to
        keep in view.
      </p>
      <Input
        label="Find active goals"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {unavailable.length > 0 && (
        <div className={styles.actions}>
          {unavailable.map(({ goalId, title }) => (
            <Button
              key={goalId}
              variant="quiet"
              onClick={() => change(value.filter((id) => id !== goalId))}
            >
              Remove {title}
            </Button>
          ))}
        </div>
      )}
      {active.length > 0 ? (
        <div className={styles.goalList}>
          {active.map(({ goalId, title }) => (
            <label key={goalId} className={styles.choice}>
              <input
                type="checkbox"
                checked={selected.has(goalId)}
                disabled={
                  !selected.has(goalId) && value.length >= reviewFocusLimit
                }
                onChange={(event) =>
                  change(
                    event.target.checked
                      ? [...value, goalId]
                      : value.filter((id) => id !== goalId),
                  )
                }
              />
              {title}
            </label>
          ))}
        </div>
      ) : (
        <p className={styles.subtle}>
          {search ? 'No active goals match.' : 'No active goals to choose yet.'}
        </p>
      )}
    </fieldset>
  );
}

function NextWeekTask({ review }: { review: WeeklyReview }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const start = addDays(review.weekStart, 7);
  const end = addDays(start, 6);
  const [date, setDate] = useState<string>(start);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function add() {
    const day = readLocalDate(date);
    if (!day || day < start || day > end || !title.trim()) {
      setError('Give the task a name and choose a date next week.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await planningRepository.saveEntry(review.workspaceId, {
        title,
        localDate: day,
        kind: 'task',
        links: [],
      });
      setMessage('Added to Calendar.');
      setTitle('');
    } catch {
      setError('The task couldn’t be added. Your title is still here.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={styles.stack}>
      <div>
        <Button
          variant="secondary"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
        >
          {open ? 'Hide task form' : 'Add a next-week task'}
        </Button>
      </div>
      {open && (
        <div className={styles.task}>
          <Input
            label="Task title"
            value={title}
            maxLength={160}
            onChange={(event) => setTitle(event.target.value)}
          />
          <Input
            label="Task date"
            type="date"
            value={date}
            min={start}
            max={end}
            onChange={(event) => setDate(event.target.value)}
          />
          <div>
            <Button
              loading={busy}
              disabled={!title.trim()}
              onClick={() => void add()}
            >
              Add to Calendar
            </Button>
          </div>
          {message && <p role="status">{message}</p>}
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function ReviewSteps({ current }: { current: number }) {
  return (
    <ol className={styles.steps} aria-label="Review progress">
      {steps.map((label, index) => (
        <li key={label} aria-current={index === current ? 'step' : undefined}>
          {label}
        </li>
      ))}
    </ol>
  );
}

export function DraftReview({
  review,
  recovered,
  complete,
  onSaved,
}: {
  review: WeeklyReview;
  recovered?: ReviewAnswers;
  complete: (saved: WeeklyReview) => void;
  onSaved: (saved: WeeklyReview) => void;
}) {
  const [params, setParams] = useSearchParams();
  const step = Math.max(0, stepKeys.indexOf(params.get('step') ?? ''));
  const heading = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);
  const today = useLocalToday();
  const autosave = useReviewAutosave(review, recovered, onSaved);
  const read = useCallback(
    () =>
      reviewRepository.lookBack(review.workspaceId, review.weekStart, today),
    [review.workspaceId, review.weekStart, today],
  );
  const readGoals = useCallback(
    () => planningRepository.goals(review.workspaceId),
    [review.workspaceId],
  );
  const lookBack = useLiveData(read);
  const goals = useLiveData(readGoals);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (moveFocus.current) {
      heading.current?.focus();
      moveFocus.current = false;
    }
  }, [step]);

  async function go(index: number) {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      if (!(await autosave.flush())) return;
      if (index === 3)
        complete(await reviewRepository.complete(autosave.getSaved()));
      else {
        moveFocus.current = true;
        setParams({ step: stepKeys[index] }, { replace: true });
      }
    } catch {
      setError(
        'The review couldn’t be completed. Your draft is saved. Try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className={styles.wizard}>
      <ReviewSteps current={step} />
      <div className={styles.stack}>
        <h3 tabIndex={-1} ref={heading}>
          {steps[step]}
        </h3>
        <p className={styles.visuallyHidden} role="status">
          Step {step + 1} of 4 · {steps[step]}
        </p>
        {step === 0 &&
          (lookBack?.data ? (
            <ReviewActivity data={lookBack.data} />
          ) : lookBack?.failed ? (
            <p role="alert">
              Activity couldn’t be loaded. You can still write a reflection.
            </p>
          ) : (
            <Skeleton label="Gathering this week’s activity" />
          ))}
        {step === 1 && (
          <ReflectStep draft={autosave.draft} change={autosave.change} />
        )}
        {step === 2 && (
          <div className={styles.stack}>
            <Textarea
              label={reviewAnswerFields.intention}
              rows={3}
              maxLength={reflectionLimit}
              value={autosave.draft.intention}
              onChange={(event) =>
                autosave.change({ intention: event.target.value })
              }
            />
            {!goals && <Skeleton label="Opening focus goals" />}
            {goals?.failed && (
              <p role="alert">
                Focus goals couldn’t be loaded. You can complete the review.
              </p>
            )}
            {goals?.data && (
              <FocusGoalPicker
                goals={goals.data}
                value={autosave.draft.focusGoalIds}
                change={(ids) => autosave.change({ focusGoalIds: ids })}
              />
            )}
            <NextWeekTask review={review} />
          </div>
        )}
        <p role="status" className={styles.metadata}>
          {autosave.status === 'saving'
            ? 'Saving draft…'
            : autosave.status === 'saved'
              ? 'Draft saved on this device.'
              : 'Draft changes need attention.'}
        </p>
        {autosave.recoveredDraft && (
          <p className={styles.metadata}>Recovered your unfinished writing.</p>
        )}
        {autosave.error && (
          <div className={styles.stack}>
            <p className={styles.error} role="alert">
              {autosave.error}
            </p>
            <div>
              <Button variant="secondary" onClick={() => void autosave.flush()}>
                Retry save
              </Button>
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        <div className={styles.actions}>
          {step > 0 && (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void go(step - 1)}
            >
              Back
            </Button>
          )}
          <Button loading={busy} onClick={() => void go(step + 1)}>
            {step === 2 ? 'Complete review' : 'Continue'}
          </Button>
          <Button
            variant="quiet"
            disabled={busy}
            onClick={() => void go(step + 1)}
          >
            {step === 2 ? 'Skip planning and complete' : 'Skip this step'}
          </Button>
        </div>
      </div>
    </Card>
  );
}

export function CompletedReview({
  review,
  justCompleted,
}: {
  review: WeeklyReview;
  justCompleted: boolean;
}) {
  const navigate = useNavigate();
  const coach = useCoachSession();
  const { device } = useSettings();
  const toast = useToast();
  const heading = useRef<HTMLHeadingElement>(null);
  const [noteId, setNoteId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [coachInfo, setCoachInfo] = useState(false);
  const [replaceCoach, setReplaceCoach] = useState(false);
  const { snapshot } = review;
  const prompt = weeklyCoachPrompt(review.weekStart);

  useEffect(() => {
    if (justCompleted) heading.current?.focus();
  }, [justCompleted]);

  async function saveNote() {
    setSaving(true);
    setError('');
    try {
      if (!(await flushPendingEdits())) return;
      const result = await reviewRepository.saveNote(review);
      setNoteId(result.noteId);
      toast({
        message: result.existing
          ? 'This week already has a note. Its edits are preserved.'
          : 'Review saved to Weekly Reviews.',
        kind: 'success',
      });
    } catch (reason) {
      setError(
        reason instanceof Error && reason.message.includes('in Trash')
          ? reason.message
          : 'The review couldn’t be saved to Notes. Try again.',
      );
    } finally {
      setSaving(false);
    }
  }

  function download() {
    if (!snapshot) return;
    const url = URL.createObjectURL(
      new Blob([reviewMarkdown(review, snapshot)], {
        type: 'text/markdown;charset=utf-8',
      }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'weekly-review-' + review.weekStart + '.md';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function openCoach() {
    coach.setDraft(prompt);
    void navigate('/coach');
  }

  function askCoach() {
    if (!mockCoachBuild || !coach.connection || !device.coachNoticeAccepted) {
      setCoachInfo(true);
      return;
    }
    if (coach.draft.trim() && coach.draft !== prompt) setReplaceCoach(true);
    else openCoach();
  }

  return (
    <Card className={styles.wizard}>
      <ReviewSteps current={3} />
      <div className={styles.stack}>
        <h3 ref={heading} tabIndex={-1}>
          A little space for what’s next
        </h3>
        <p role="status">
          Your review for {weekLabel(review.weekStart)} is saved on this device.
        </p>
        {snapshot && (
          <section className={styles.stack} aria-label="Saved look-back">
            <h4>Look-back saved at completion</h4>
            <ReviewActivity data={snapshot.lookBack} />
          </section>
        )}
        <section className={styles.stack} aria-label="Saved reflections">
          <h4>Your reflection</h4>
          {(['wins', 'challenges', 'learned', 'intention'] as const).every(
            (field) => !review[field].trim(),
          ) && <p>No written answers this week.</p>}
          {(['wins', 'challenges', 'learned', 'intention'] as const)
            .filter((field) => review[field].trim())
            .map((field) => (
              <div key={field}>
                <strong>{reviewAnswerFields[field]}</strong>
                <p className={styles.reflection}>{review[field]}</p>
              </div>
            ))}
          {review.energy && <p>Energy · {review.energy} of 5</p>}
          {snapshot?.focusGoals.length ? (
            <ul aria-label="Saved focus goals">
              {snapshot.focusGoals.map(({ goalId, title }) => (
                <li key={goalId}>{title}</li>
              ))}
            </ul>
          ) : null}
        </section>
        {snapshot && (
          <div className={styles.actions}>
            <Button
              variant="secondary"
              loading={saving}
              onClick={() => void saveNote()}
            >
              Save to a note
            </Button>
            {noteId && <Link to={'/notes/' + noteId}>Open review note</Link>}
            <Button variant="secondary" onClick={download}>
              Export as Markdown
            </Button>
            <Button variant="quiet" onClick={askCoach}>
              Ask the Coach to help me reflect
            </Button>
          </div>
        )}
        {coachInfo && (
          <div className={styles.stack}>
            <p role="status">
              {mockCoachBuild
                ? 'Set a session key in Coach settings first. Your reflection remains here.'
                : 'Live provider setup is unavailable in this release. You can write with the weekly prompt offline.'}
            </p>
            <div className={styles.actions}>
              <Link to="/settings/coach">Open Coach settings</Link>
              {!mockCoachBuild && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    if (coach.draft.trim() && coach.draft !== prompt)
                      setReplaceCoach(true);
                    else openCoach();
                  }}
                >
                  Use the prompt offline
                </Button>
              )}
            </div>
          </div>
        )}
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>
      {replaceCoach && (
        <Dialog
          open
          title="Replace the unsent Coach draft?"
          onClose={() => setReplaceCoach(false)}
        >
          <p>
            The weekly prompt will replace the current draft. Saved chat history
            stays in place.
          </p>
          <div className={styles.actions}>
            <Button variant="secondary" onClick={() => setReplaceCoach(false)}>
              Keep current draft
            </Button>
            <Button onClick={openCoach}>Use weekly prompt</Button>
          </div>
        </Dialog>
      )}
    </Card>
  );
}
