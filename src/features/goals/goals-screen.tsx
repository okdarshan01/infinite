import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useSettings } from '../../app/settings-context';
import type { Goal, GoalMilestone, GoalStatus, Habit } from '../../db/models';
import { planningRepository } from '../../db/planning-repository';
import { formatLocalDate } from '../../shared/lib/local-date';
import type { LocalDate } from '../../shared/lib/local-date';
import { useLiveData } from '../../shared/lib/use-live-data';
import { useLocalToday } from '../../shared/lib/use-local-today';
import { Button, Input } from '../../shared/ui/controls';
import { Card, EmptyState, Skeleton } from '../../shared/ui/surfaces';
import { goalProgress, goalTiming } from '../planning/planning-domain';
import {
  FormDialog,
  LoadFailure,
  RelatedRecords,
  SelectField,
  usePlanningAction,
} from '../planning/planning-ui';
import styles from '../planning/planning.module.css';
import { GoalForm, horizons } from './goal-form';

const statuses: Record<GoalStatus, string> = {
  open: 'Active',
  paused: 'Paused',
  complete: 'Completed',
  archived: 'Archived',
};

function GoalProgress({
  goal,
  milestones,
}: {
  goal: Goal;
  milestones: GoalMilestone[];
}) {
  const progress = goalProgress(goal, milestones);
  return (
    <div className={styles.progress}>
      <span>{progress}% complete</span>
      <progress
        max={100}
        value={progress}
        aria-label={'Progress for ' + goal.title}
      />
    </div>
  );
}

export function MilestoneChecklist({
  items,
  busy,
  add,
  toggle,
  move,
  remove,
}: {
  items: GoalMilestone[];
  busy: boolean;
  add: (title: string) => Promise<boolean>;
  toggle: (id: string) => void;
  move: (id: string, direction: -1 | 1) => void;
  remove: (id: string) => void;
}) {
  const [title, setTitle] = useState('');
  return (
    <section className={styles.section} aria-label="Milestones">
      <h3>Milestones</h3>
      <form
        className={styles.fields}
        onSubmit={(event) => {
          event.preventDefault();
          if (!title.trim() || busy) return;
          void add(title).then((saved) => {
            if (saved) setTitle('');
          });
        }}
      >
        <Input
          label="Milestone title"
          value={title}
          maxLength={160}
          onChange={(event) => setTitle(event.target.value)}
        />
        <Button type="submit" disabled={!title.trim() || busy}>
          Add milestone
        </Button>
      </form>
      {items.length ? (
        <ol className={styles.checklist}>
          {items.map((item, index) => (
            <li key={item.milestoneId}>
              <label>
                <input
                  type="checkbox"
                  checked={item.completed}
                  disabled={busy}
                  onChange={() => toggle(item.milestoneId)}
                />
                {item.title}
              </label>
              <div className={styles.actions}>
                <Button
                  variant="quiet"
                  disabled={busy || index === 0}
                  aria-label={'Move ' + item.title + ' up'}
                  onClick={() => move(item.milestoneId, -1)}
                >
                  Up
                </Button>
                <Button
                  variant="quiet"
                  disabled={busy || index === items.length - 1}
                  aria-label={'Move ' + item.title + ' down'}
                  onClick={() => move(item.milestoneId, 1)}
                >
                  Down
                </Button>
                <Button
                  variant="quiet"
                  disabled={busy}
                  aria-label={'Remove ' + item.title}
                  onClick={() => remove(item.milestoneId)}
                >
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p>Break this goal into steps you can check off along the way.</p>
      )}
    </section>
  );
}

function GoalDetail({
  workspaceId,
  goal,
  goals,
  milestones,
  habits,
  today,
}: {
  workspaceId: string;
  goal: Goal;
  goals: Goal[];
  milestones: GoalMilestone[];
  habits: Habit[];
  today: LocalDate;
}) {
  const navigate = useNavigate();
  const { busy, run } = usePlanningAction();
  const [dialog, setDialog] = useState<'edit' | 'delete'>();
  const children = goals.filter((item) => item.parentGoalId === goal.goalId);
  const parent = goals.find((item) => item.goalId === goal.parentGoalId);
  const linkedHabits = habits.filter((habit) => habit.goalId === goal.goalId);
  const timing = goalTiming(goal, today);
  const status = (value: GoalStatus) =>
    run(
      () => planningRepository.changeGoalStatus(workspaceId, goal, value),
      value === 'complete'
        ? 'Goal complete. Take a moment to notice the work you put in.'
        : undefined,
    );
  return (
    <div className={styles.stack}>
      <Link to="/goals">Back to Goals</Link>
      <Card className={styles.section}>
        <div className={styles.header}>
          <div>
            <h2>{goal.title}</h2>
            <p>
              {statuses[goal.status]} · Target {formatLocalDate(goal.dueDate)}
              {goal.area ? ' · ' + goal.area : ''}
            </p>
          </div>
          {timing && (
            <span className={styles.badge} data-kind="caution">
              {timing}
            </span>
          )}
        </div>
        {goal.description && (
          <p className={styles.description}>{goal.description}</p>
        )}
        {parent && (
          <p>
            Part of <Link to={'/goals/' + parent.goalId}>{parent.title}</Link>
          </p>
        )}
        <GoalProgress goal={goal} milestones={milestones} />
        <div className={styles.actions}>
          <Button variant="secondary" onClick={() => setDialog('edit')}>
            Edit goal
          </Button>
          {(goal.status === 'open' || goal.status === 'paused') && (
            <Button disabled={busy} onClick={() => void status('complete')}>
              Complete goal
            </Button>
          )}
          {goal.status === 'open' ? (
            <Button
              variant="quiet"
              disabled={busy}
              onClick={() => void status('paused')}
            >
              Pause
            </Button>
          ) : (
            <Button
              variant="quiet"
              disabled={busy}
              onClick={() => void status('open')}
            >
              {goal.status === 'paused' ? 'Resume goal' : 'Reopen goal'}
            </Button>
          )}
          {goal.status !== 'archived' && (
            <Button
              variant="quiet"
              disabled={busy}
              onClick={() => void status('archived')}
            >
              Archive
            </Button>
          )}
          <Button
            variant="quiet"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const copy = await planningRepository.duplicateGoal(
                  workspaceId,
                  goal,
                );
                void navigate('/goals/' + copy.goalId);
              }, 'Goal copied.')
            }
          >
            Duplicate
          </Button>
          <Button
            variant="quiet"
            disabled={busy}
            onClick={() => setDialog('delete')}
          >
            Delete goal
          </Button>
        </div>
      </Card>
      <Card>
        <MilestoneChecklist
          items={milestones}
          busy={busy}
          add={(title) =>
            run(() =>
              planningRepository.saveMilestone(workspaceId, goal, {
                kind: 'add',
                title,
              }),
            )
          }
          toggle={(milestoneId) =>
            void run(() =>
              planningRepository.saveMilestone(workspaceId, goal, {
                kind: 'toggle',
                milestoneId,
              }),
            )
          }
          move={(milestoneId, direction) =>
            void run(() =>
              planningRepository.saveMilestone(workspaceId, goal, {
                kind: 'move',
                milestoneId,
                direction,
              }),
            )
          }
          remove={(milestoneId) =>
            void run(() =>
              planningRepository.saveMilestone(workspaceId, goal, {
                kind: 'delete',
                milestoneId,
              }),
            )
          }
        />
      </Card>
      <Card className={styles.section}>
        <h3>Related work</h3>
        <RelatedRecords links={goal.links ?? []} goalId={goal.goalId} />
        {children.length > 0 && (
          <section>
            <h4>Child goals</h4>
            <ul>
              {children.map((child) => (
                <li key={child.goalId}>
                  <Link to={'/goals/' + child.goalId}>{child.title}</Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {linkedHabits.length > 0 && (
          <section>
            <h4>Linked habits</h4>
            <ul>
              {linkedHabits.map((habit) => (
                <li key={habit.habitId}>
                  <Link to={'/habits/' + habit.habitId}>{habit.title}</Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </Card>
      <Card className={styles.section}>
        <h3>Recent activity</h3>
        {goal.activity?.length ? (
          <ul>
            {[...goal.activity].reverse().map((entry, index) => (
              <li key={entry.at + index}>
                {entry.label} ·{' '}
                <time dateTime={entry.at}>
                  {new Intl.DateTimeFormat(undefined, {
                    dateStyle: 'medium',
                  }).format(new Date(entry.at))}
                </time>
              </li>
            ))}
          </ul>
        ) : (
          <p>Changes you make to this goal will appear here.</p>
        )}
      </Card>
      {dialog === 'edit' && (
        <GoalForm
          goal={goal}
          today={today}
          parents={
            children.length
              ? []
              : goals.filter(
                  (entry) =>
                    !entry.parentGoalId && entry.goalId !== goal.goalId,
                )
          }
          close={() => setDialog(undefined)}
          save={async (draft) => {
            await planningRepository.saveGoal(workspaceId, draft, goal);
          }}
        />
      )}
      {dialog === 'delete' && (
        <FormDialog
          title="Delete goal?"
          submitLabel="Delete goal permanently"
          close={() => setDialog(undefined)}
          danger
          save={async () => {
            await planningRepository.deleteGoal(workspaceId, goal);
            void navigate('/goals');
          }}
        >
          <p>
            “{goal.title}” and its milestones will be removed from this device.
            Linked notes, PDFs, and habits will stay.
          </p>
        </FormDialog>
      )}
    </div>
  );
}

export default function GoalsScreen() {
  const {
    workspace: { workspaceId },
  } = useSettings();
  const today = useLocalToday();
  const navigate = useNavigate();
  const { goalId } = useParams();
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<GoalStatus>('open');
  const [horizon, setHorizon] = useState('');
  const [attempt, setAttempt] = useState(0);
  const read = useCallback(async () => {
    const [goals, sheet, milestones] = await Promise.all([
      planningRepository.goals(workspaceId),
      goalId ? planningRepository.habitSheet(workspaceId) : undefined,
      planningRepository.milestones(workspaceId, goalId),
    ]);
    return { goals, habits: sheet?.habits ?? [], milestones, attempt };
  }, [workspaceId, goalId, attempt]);
  const result = useLiveData(read);
  if (!result) return <Skeleton label="Opening goals" />;
  if (!result.data)
    return (
      <LoadFailure
        label="Goals"
        retry={() => setAttempt((value) => value + 1)}
      />
    );
  const { goals, milestones, habits } = result.data;
  const grouped = Map.groupBy(milestones, (item) => item.goalId);
  if (goalId) {
    const goal = goals.find((item) => item.goalId === goalId);
    return goal ? (
      <GoalDetail
        key={goalId}
        workspaceId={workspaceId}
        goal={goal}
        goals={goals}
        habits={habits}
        today={today}
        milestones={(grouped.get(goalId) ?? []).sort(
          (a, b) => a.position - b.position,
        )}
      />
    ) : (
      <Card>
        <EmptyState
          title="This goal is unavailable"
          description="It may have been removed from this device."
          action={<Link to="/goals">Back to Goals</Link>}
        />
      </Card>
    );
  }
  const visible = goals
    .filter(
      (goal) =>
        goal.status === filter && (!horizon || goal.horizon === horizon),
    )
    .sort(
      (a, b) =>
        a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title),
    );
  const open = () => setParams({ new: 'goal' });
  return (
    <div className={styles.stack}>
      <div className={styles.header}>
        <div>
          <h2>Goals for your learning</h2>
          <p>Choose a target and make the next step visible.</p>
        </div>
        <Button onClick={open}>New goal</Button>
      </div>
      <div className={styles.header}>
        <div className={styles.actions} role="group" aria-label="Goal status">
          {Object.entries(statuses).map(([key, label]) => (
            <Button
              key={key}
              variant="secondary"
              aria-pressed={filter === key}
              onClick={() => setFilter(key as GoalStatus)}
            >
              {label}
            </Button>
          ))}
        </div>
        <SelectField
          label="Filter by horizon"
          value={horizon}
          onChange={(event) => setHorizon(event.target.value)}
        >
          <option value="">All horizons</option>
          {Object.entries(horizons).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </SelectField>
      </div>
      {visible.length ? (
        <ul className={styles.cards} aria-label="Goals">
          {visible.map((goal) => (
            <li key={goal.goalId}>
              <h3>
                <Link to={'/goals/' + goal.goalId}>{goal.title}</Link>
              </h3>
              <p className={styles.meta}>
                Target {formatLocalDate(goal.dueDate)}
                {goalTiming(goal, today) ? ' · ' + goalTiming(goal, today) : ''}
              </p>
              <GoalProgress
                goal={goal}
                milestones={grouped.get(goal.goalId) ?? []}
              />
            </li>
          ))}
        </ul>
      ) : (
        <Card>
          <EmptyState
            title={
              goals.length ? 'No goals match this view' : 'Set a first goal'
            }
            description={
              goals.length
                ? 'Choose another status or horizon to see more goals.'
                : 'Pick one outcome you want to work toward and choose a target date.'
            }
            action={
              goals.length ? undefined : (
                <Button variant="secondary" onClick={open}>
                  Set a goal
                </Button>
              )
            }
          />
        </Card>
      )}
      {params.get('new') === 'goal' && (
        <GoalForm
          today={today}
          parents={goals.filter((entry) => !entry.parentGoalId)}
          close={() => setParams({}, { replace: true })}
          save={async (draft) => {
            const goal = await planningRepository.saveGoal(workspaceId, draft);
            // Replace the create route so Back won’t reopen this form.
            void navigate('/goals/' + goal.goalId, { replace: true });
            return false;
          }}
        />
      )}
    </div>
  );
}
