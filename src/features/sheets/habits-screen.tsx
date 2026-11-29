import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useSettings } from '../../app/settings-context';
import type { Goal, Habit, HabitLog } from '../../db/models';
import { planningRepository } from '../../db/planning-repository';
import {
  groupHabitLogs,
  habitStats,
  isScheduled,
} from '../../shared/lib/habit-stats';
import {
  addDays,
  datesInRange,
  formatLocalDate,
} from '../../shared/lib/local-date';
import type { LocalDate } from '../../shared/lib/local-date';
import { useLiveData } from '../../shared/lib/use-live-data';
import { useLocalToday } from '../../shared/lib/use-local-today';
import { Button, Input, Textarea } from '../../shared/ui/controls';
import { Card, EmptyState, Skeleton } from '../../shared/ui/surfaces';
import { requireDay } from '../planning/planning-domain';
import {
  FormDialog,
  LoadFailure,
  RelatedRecords,
  SelectField,
  usePlanningAction,
} from '../planning/planning-ui';
import styles from '../planning/planning.module.css';
import { HabitForm } from './habit-form';
import { HabitHeatmap } from './habit-heatmap';
import { HabitCheckIn } from './habit-check-in';
import habitStyles from './habits.module.css';

function Stats({
  habit,
  logs,
  today,
}: {
  habit: Habit;
  logs: HabitLog[];
  today: LocalDate;
}) {
  const stats = habitStats(habit, logs, today);
  const unit = (value: number) =>
    value === 1 ? stats.unit.slice(0, -1) : stats.unit;
  return (
    <dl className={habitStyles.statGrid}>
      <div>
        <dt>Current streak</dt>
        <dd>
          {stats.current} {unit(stats.current)}
        </dd>
      </div>
      <div>
        <dt>Longest streak</dt>
        <dd>
          {stats.longest} {unit(stats.longest)}
        </dd>
      </div>
      <div>
        <dt>This week</dt>
        <dd>
          {stats.weeklyDone} of {stats.weeklyTarget}
        </dd>
      </div>
    </dl>
  );
}

export function HabitTodayList({
  habits,
  logs,
  today,
  workspaceId,
}: {
  habits: Habit[];
  logs: HabitLog[];
  today: LocalDate;
  workspaceId: string;
}) {
  const groups = groupHabitLogs(logs);
  const visible = habits.filter(
    (habit) => habit.status === 'active' && isScheduled(habit, today),
  );
  if (!visible.length)
    return (
      <p>
        Nothing is scheduled for today. You can still review your check-ins.
      </p>
    );
  return (
    <ul className={styles.cards} aria-label="Habits scheduled today">
      {visible.map((habit) => {
        const entries = groups.get(habit.habitId) ?? [];
        return (
          <li key={habit.habitId}>
            <h3>
              <Link to={'/sheets/' + habit.habitId}>{habit.title}</Link>
            </h3>
            <HabitCheckIn
              workspaceId={workspaceId}
              day={today}
              habit={habit}
              current={entries.find((entry) => entry.localDate === today)}
            />
            <Stats habit={habit} logs={entries} today={today} />
            <HabitHeatmap
              habit={habit}
              logs={entries}
              today={today}
              weeks={10}
            />
          </li>
        );
      })}
    </ul>
  );
}

function CheckInDialog({
  day,
  habit,
  logs,
  today,
  workspaceId,
  close,
}: {
  day: LocalDate;
  habit: Habit;
  logs: HabitLog[];
  today: LocalDate;
  workspaceId: string;
  close: () => void;
}) {
  const [date, setDate] = useState<string>(day);
  const existing = logs.find(({ localDate }) => localDate === date);
  const [edit, setEdit] = useState<{
    day: string;
    state: HabitLog['state'] | 'clear';
    note: string;
  }>();
  const draft =
    edit?.day === date
      ? edit
      : {
          day: date,
          state: existing?.state ?? 'completed',
          note: existing?.note ?? '',
        };
  return (
    <FormDialog
      title="Log a check-in"
      submitLabel="Save check-in"
      close={close}
      save={async () => {
        const day = requireDay(date);
        await planningRepository.logHabit(
          workspaceId,
          habit.habitId,
          day,
          draft.state === 'clear' ? undefined : draft.state,
          draft.note,
          existing ?? null,
        );
      }}
    >
      <Input
        label="Check-in date"
        type="date"
        min={habit.startOn}
        max={today}
        value={date}
        required
        onChange={(event) => setDate(event.target.value)}
      />
      <SelectField
        label="Check-in"
        value={draft.state}
        onChange={(event) =>
          setEdit({ ...draft, state: event.target.value as typeof draft.state })
        }
      >
        <option value="completed">Completed</option>
        <option value="skipped">Skipped</option>
        {existing && <option value="clear">Clear check-in</option>}
      </SelectField>
      <Textarea
        label="Check-in note"
        rows={2}
        maxLength={1000}
        value={draft.note}
        onChange={(event) => setEdit({ ...draft, note: event.target.value })}
      />
    </FormDialog>
  );
}

function StreakHelp() {
  return (
    <details>
      <summary>How streaks work</summary>
      <p className={styles.description}>
        A streak counts consecutive scheduled days you complete. Skipped and
        unscheduled days leave it intact. A missed scheduled day breaks it after
        that day ends. A weekly target counts consecutive Monday-start weeks
        that met the target. The current day or week stays open until it ends.
      </p>
    </details>
  );
}

function HabitDetail({
  workspaceId,
  habit,
  goals,
  logs,
  today,
}: {
  workspaceId: string;
  habit: Habit;
  goals: Goal[];
  logs: HabitLog[];
  today: LocalDate;
}) {
  const navigate = useNavigate();
  const [weeks, setWeeks] = useState(13);
  const [historyDays, setHistoryDays] = useState(14);
  const [dialog, setDialog] = useState<'edit' | 'history' | 'delete'>();
  const [logDay, setLogDay] = useState(today);
  const [keep, setKeep] = useState(true);
  const { busy, run } = usePlanningAction();
  const goal = goals.find((item) => item.goalId === habit.goalId);
  const latest = habit.schedules.at(-1);
  const days = datesInRange(addDays(today, 1 - historyDays), today).reverse();
  const byDate = new Map(logs.map((entry) => [entry.localDate, entry]));
  const history = days.filter(
    (day) => isScheduled(habit, day) || byDate.has(day),
  );
  function openLog(day: LocalDate) {
    setLogDay(day);
    setDialog('history');
  }
  return (
    <div className={styles.stack}>
      <Link to="/sheets">Back to Habits</Link>
      <Card className={styles.section}>
        <div className={styles.header}>
          <div>
            <h2>{habit.title}</h2>
            <p>
              {habit.status === 'archived'
                ? 'Archived'
                : 'Started ' + formatLocalDate(habit.startOn)}
            </p>
          </div>
          <Button variant="secondary" onClick={() => setDialog('edit')}>
            Edit habit
          </Button>
        </div>
        {habit.description && (
          <p className={styles.description}>{habit.description}</p>
        )}
        {goal && (
          <p>
            Supports <Link to={'/goals/' + goal.goalId}>{goal.title}</Link>
          </p>
        )}
        {latest && latest.effectiveOn > today && (
          <p>Schedule changes on {formatLocalDate(latest.effectiveOn)}.</p>
        )}
        <Stats habit={habit} logs={logs} today={today} />
        {habit.status === 'active' && isScheduled(habit, today) && (
          <HabitCheckIn
            workspaceId={workspaceId}
            habit={habit}
            day={today}
            current={byDate.get(today)}
          />
        )}
        <div className={styles.actions}>
          {habit.status === 'active' && (
            <Button
              variant="quiet"
              disabled={busy}
              onClick={() =>
                void run(
                  () =>
                    planningRepository.removeHabit(
                      workspaceId,
                      habit,
                      'archive',
                    ),
                  'Habit archived. Your check-ins are still here.',
                )
              }
            >
              Archive habit
            </Button>
          )}
          <Button variant="quiet" onClick={() => setDialog('delete')}>
            Delete habit
          </Button>
        </div>
      </Card>
      <Card className={styles.section}>
        <div className={styles.header}>
          <h3>Check-in activity</h3>
          <Button
            variant="secondary"
            aria-pressed={weeks === 104}
            onClick={() => setWeeks(weeks === 104 ? 13 : 104)}
          >
            {weeks === 104 ? 'Show recent weeks' : 'Show two years'}
          </Button>
        </div>
        <HabitHeatmap habit={habit} logs={logs} today={today} weeks={weeks} />
        <StreakHelp />
      </Card>
      <Card className={styles.section}>
        <div className={styles.header}>
          <h3>History</h3>
          <Button
            variant="secondary"
            onClick={() =>
              openLog(
                habit.startOn > addDays(today, -1) ? today : addDays(today, -1),
              )
            }
          >
            Log a past day
          </Button>
        </div>
        {history.length ? (
          <ul className={styles.checklist}>
            {history.map((day) => {
              const log = byDate.get(day);
              return (
                <li key={day}>
                  <div>
                    <time dateTime={day}>{formatLocalDate(day)}</time>
                    <p className={styles.meta}>
                      {log?.state === 'completed'
                        ? 'Completed'
                        : log?.state === 'skipped'
                          ? 'Skipped'
                          : day === today
                            ? 'Open today'
                            : 'Missed'}
                    </p>
                    {log?.note && (
                      <p className={styles.description}>{log.note}</p>
                    )}
                  </div>
                  <Button
                    variant="quiet"
                    aria-label={'Edit check-in for ' + formatLocalDate(day)}
                    onClick={() => openLog(day)}
                  >
                    Edit
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p>No check-ins in the recent date range.</p>
        )}
        {addDays(today, 1 - historyDays) > habit.startOn && (
          <Button
            variant="quiet"
            onClick={() => setHistoryDays(historyDays + 14)}
          >
            Show earlier days
          </Button>
        )}
      </Card>
      <Card className={styles.section}>
        <h3>Related work</h3>
        <RelatedRecords links={habit.links} />
      </Card>
      {dialog === 'edit' && (
        <HabitForm
          habit={habit}
          goals={goals}
          today={today}
          close={() => setDialog(undefined)}
          save={async (draft) => {
            await planningRepository.saveHabit(workspaceId, draft, habit);
          }}
        />
      )}
      {dialog === 'history' && (
        <CheckInDialog
          habit={habit}
          day={logDay}
          today={today}
          logs={logs}
          workspaceId={workspaceId}
          close={() => setDialog(undefined)}
        />
      )}
      {dialog === 'delete' && (
        <FormDialog
          title="Remove habit?"
          submitLabel="Remove habit"
          danger
          close={() => setDialog(undefined)}
          save={async () => {
            await planningRepository.removeHabit(
              workspaceId,
              habit,
              keep ? 'keep-history' : 'delete',
            );
            void navigate('/sheets');
            return false;
          }}
        >
          <p>Choose what happens to “{habit.title}” on this device.</p>
          <fieldset className={styles.checklist}>
            <legend>Check-in history</legend>
            <label>
              <input
                type="radio"
                name="keep-history"
                checked={keep}
                onChange={() => setKeep(true)}
              />{' '}
              Keep an archived copy with check-ins
            </label>
            <label>
              <input
                type="radio"
                name="keep-history"
                checked={!keep}
                onChange={() => setKeep(false)}
              />{' '}
              Permanently delete the habit and check-ins
            </label>
          </fieldset>
        </FormDialog>
      )}
    </div>
  );
}

export default function HabitsScreen() {
  const {
    workspace: { workspaceId },
  } = useSettings();
  const { habitId } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const today = useLocalToday();
  const [view, setView] = useState<'today' | 'all' | 'archived'>('today');
  const [attempt, setAttempt] = useState(0);
  const read = useCallback(async () => {
    const [sheet, goals] = await Promise.all([
      planningRepository.habitSheet(workspaceId),
      planningRepository.goals(workspaceId),
    ]);
    const logs = sheet
      ? habitId
        ? await planningRepository.habitLogs(
            workspaceId,
            sheet.sheetId,
            habitId,
          )
        : await planningRepository.checkIns(workspaceId)
      : [];
    return { habits: sheet?.habits ?? [], goals, logs, attempt };
  }, [workspaceId, habitId, attempt]);
  const result = useLiveData(read);
  if (!result) return <Skeleton label="Opening habits" />;
  if (!result.data)
    return (
      <LoadFailure
        label="Habits"
        retry={() => setAttempt((value) => value + 1)}
      />
    );
  const { habits, goals, logs } = result.data;
  if (habitId) {
    const habit = habits.find((entry) => entry.habitId === habitId);
    return habit ? (
      <HabitDetail
        key={habitId}
        workspaceId={workspaceId}
        habit={habit}
        goals={goals}
        logs={logs}
        today={today}
      />
    ) : (
      <Card>
        <EmptyState
          title="This habit is unavailable"
          description="It may have been removed from this device."
          action={<Link to="/sheets">Back to Habits</Link>}
        />
      </Card>
    );
  }
  const open = () => setParams({ new: 'habit' });
  const visible = habits.filter(
    (habit) => habit.status === (view === 'archived' ? 'archived' : 'active'),
  );
  return (
    <div className={styles.stack}>
      <div className={styles.header}>
        <div>
          <h2>Habits</h2>
          <p>Make time for the practices that support your learning.</p>
        </div>
        <Button onClick={open}>New habit</Button>
      </div>
      <div className={styles.actions} role="group" aria-label="Habit view">
        {(
          [
            ['today', 'Today'],
            ['all', 'All habits'],
            ['archived', 'Archived'],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            variant="secondary"
            aria-pressed={view === key}
            onClick={() => setView(key)}
          >
            {label}
          </Button>
        ))}
      </div>
      {habits.length === 0 ? (
        <Card>
          <EmptyState
            title="Start a first habit"
            description="Choose a practice and the days you want to make room for it."
            action={
              <Button variant="secondary" onClick={open}>
                Create a habit
              </Button>
            }
          />
        </Card>
      ) : view === 'today' ? (
        <HabitTodayList
          habits={habits}
          logs={logs}
          today={today}
          workspaceId={workspaceId}
        />
      ) : visible.length ? (
        <ul
          className={styles.cards}
          aria-label={
            view === 'archived' ? 'Archived habits' : 'All active habits'
          }
        >
          {visible.map((habit) => (
            <li key={habit.habitId}>
              <h3>
                <Link to={'/sheets/' + habit.habitId}>{habit.title}</Link>
              </h3>
              {habit.description && (
                <p className={styles.description}>{habit.description}</p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <Card>
          <EmptyState
            title={
              view === 'archived' ? 'No archived habits' : 'No active habits'
            }
            description="Choose another view or start a new practice."
          />
        </Card>
      )}
      <StreakHelp />
      {params.get('new') === 'habit' && (
        <HabitForm
          goals={goals}
          today={today}
          close={() => setParams({}, { replace: true })}
          save={async (draft) => {
            const habit = await planningRepository.saveHabit(
              workspaceId,
              draft,
            );
            void navigate('/sheets/' + habit.habitId, { replace: true });
            return false;
          }}
        />
      )}
    </div>
  );
}
