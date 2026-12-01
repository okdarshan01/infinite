import { BackupReminderCard } from '../settings/backup-reminder';
import { ReviewReminderCard } from '../review/review-reminder';
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useSettings } from '../../app/settings-context';
import type {
  CalendarItem,
  Goal,
  Habit,
  HabitLog,
  LibraryItem,
} from '../../db/models';
import { planningRepository } from '../../db/planning-repository';
import { groupHabitLogs, isScheduled } from '../../shared/lib/habit-stats';
import {
  addDays,
  datesInRange,
  formatLocalDate,
  readLocalDate,
  startOfWeek,
} from '../../shared/lib/local-date';
import type { LocalDate } from '../../shared/lib/local-date';
import { useLiveData } from '../../shared/lib/use-live-data';
import { useLocalToday } from '../../shared/lib/use-local-today';
import { Button, Input } from '../../shared/ui/controls';
import { Card, EmptyState, Skeleton } from '../../shared/ui/surfaces';
import { libraryRepository } from '../library/library-repository';
import { pdfPagePath } from '../library/library-domain';
import { HabitCheckIn } from '../sheets/habit-check-in';
import { overlapLayout } from '../planning/planning-domain';
import {
  FormDialog,
  LoadFailure,
  usePlanningAction,
} from '../planning/planning-ui';
import shared from '../planning/planning.module.css';
import { CalendarForm } from './calendar-form';
import { WeekStrip } from './week-strip';
import type { DayCounts } from './week-strip';
import styles from './calendar.module.css';

const mobile = () => window.matchMedia('(max-width: 767px)');
function listenMobile(change: () => void) {
  const media = mobile();
  media.addEventListener('change', change);
  return () => media.removeEventListener('change', change);
}

const entryOrder = (a: CalendarItem, b: CalendarItem) =>
  (a.startTime ?? '').localeCompare(b.startTime ?? '') ||
  a.title.localeCompare(b.title);
const pageSize = 30;

function EntryRow({
  item,
  edit,
  toggle,
}: {
  item: CalendarItem;
  edit: () => void;
  toggle: () => void;
}) {
  return (
    <li className={styles.entry}>
      <div>
        <span
          className={shared.badge}
          data-kind={item.completed ? 'success' : undefined}
        >
          {item.kind === 'event'
            ? 'Event'
            : item.completed
              ? 'Task · Completed'
              : 'Task'}
        </span>
        {item.startTime && (
          <span className={styles.time}>
            {item.startTime}–{item.endTime}
          </span>
        )}
        <h4>
          <button
            type="button"
            onClick={edit}
            className={styles.entryTitle}
            aria-label={'Edit ' + item.title}
          >
            {item.title}
          </button>
        </h4>
        {item.details && <p className={shared.description}>{item.details}</p>}
      </div>
      {item.kind === 'task' && (
        <Button
          variant="quiet"
          aria-pressed={item.completed}
          aria-label={
            (item.completed ? 'Reopen task' : 'Complete task') +
            ' · ' +
            item.title
          }
          onClick={toggle}
        >
          {item.completed ? 'Reopen task' : 'Complete task'}
        </Button>
      )}
    </li>
  );
}

export function TimedEntries({
  items,
  agenda,
  edit,
  toggle,
}: {
  items: CalendarItem[];
  agenda: boolean;
  edit: (item: CalendarItem) => void;
  toggle: (item: CalendarItem) => void;
}) {
  const placements = overlapLayout(items);
  const lanes = Map.groupBy(placements, (placement) => placement.lane);
  if (agenda || lanes.size <= 1)
    return (
      <ul className={styles.entries}>
        {placements.map(({ item }) => (
          <EntryRow
            key={item.calendarItemId}
            item={item}
            edit={() => edit(item)}
            toggle={() => toggle(item)}
          />
        ))}
      </ul>
    );
  return (
    <div
      className={styles.laneScroll}
      role="region"
      aria-label="Overlapping timed entries"
      tabIndex={0}
    >
      <div
        className={styles.lanes}
        style={{
          gridTemplateColumns: 'repeat(' + lanes.size + ', minmax(10rem, 1fr))',
        }}
      >
        {[...lanes].map(([lane, entries]) => (
          <ul
            key={lane}
            className={styles.entries}
            aria-label={'Schedule column ' + (lane + 1)}
          >
            {entries.map(({ item }) => (
              <EntryRow
                key={item.calendarItemId}
                item={item}
                edit={() => edit(item)}
                toggle={() => toggle(item)}
              />
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}

interface DayData {
  entries: CalendarItem[];
  goals: Goal[];
  habits: Habit[];
  logs: HabitLog[];
  reading?: LibraryItem;
}

function SelectedDay({
  day,
  today,
  workspaceId,
  data,
  agenda,
  add,
  edit,
  toggle,
}: {
  day: LocalDate;
  today: LocalDate;
  workspaceId: string;
  data: DayData;
  agenda: boolean;
  add: () => void;
  edit: (entry: CalendarItem) => void;
  toggle: (entry: CalendarItem) => void;
}) {
  const [limit, setLimit] = useState(pageSize);
  const selectedToday = day === today;
  const entries = data.entries
    .filter((entry) => entry.localDate === day)
    .sort(entryOrder);
  const scheduled = data.habits.filter(
    (habit) =>
      isScheduled(habit, day) && (!selectedToday || habit.status === 'active'),
  );
  const logs = groupHabitLogs(
    data.logs.filter((entry) => entry.localDate === day),
  );
  const completedFor = (habit: Habit) => logs.get(habit.habitId)?.[0];
  const goals = data.goals
    .filter((goal) =>
      selectedToday
        ? goal.status === 'open' &&
          goal.dueDate >= today &&
          goal.dueDate <= addDays(today, 7)
        : goal.status !== 'archived' && goal.dueDate === day,
    )
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const allDay = entries.slice(0, limit).filter((entry) => !entry.startTime);
  const timed = entries.slice(0, limit).filter((entry) => entry.startTime);
  const reading = selectedToday ? data.reading : undefined;
  return (
    <Card className={shared.section}>
      <div className={shared.header}>
        <div>
          <h2>{selectedToday ? 'Today' : 'Day agenda'}</h2>
          <p>{formatLocalDate(day, { dateStyle: 'full' })}</p>
        </div>
        <Button onClick={add}>New event</Button>
      </div>
      {selectedToday && (
        <>
          <ReviewReminderCard location="today" />
          <BackupReminderCard todayHeading />
        </>
      )}
      {!entries.length && !scheduled.length && !goals.length && !reading && (
        <EmptyState
          title={
            selectedToday
              ? 'A little room today'
              : 'Nothing planned for this day'
          }
          description={
            selectedToday
              ? 'Add a study entry or start a habit when you’re ready.'
              : 'Choose another day or add a study entry.'
          }
          action={
            selectedToday ? (
              <Link to="/sheets?new=habit">Start a habit</Link>
            ) : undefined
          }
        />
      )}
      {allDay.length > 0 && (
        <section className={shared.section} aria-label="All-day entries">
          <h3>All day</h3>
          <ul className={styles.entries}>
            {allDay.map((item) => (
              <EntryRow
                key={item.calendarItemId}
                item={item}
                edit={() => edit(item)}
                toggle={() => toggle(item)}
              />
            ))}
          </ul>
        </section>
      )}
      {timed.length > 0 && (
        <section className={shared.section} aria-label="Timed entries">
          <h3>Timed entries</h3>
          <TimedEntries
            items={timed}
            agenda={agenda}
            edit={edit}
            toggle={toggle}
          />
        </section>
      )}
      {entries.length > limit && (
        <p className={shared.actions}>
          Showing {limit} of {entries.length} entries{' '}
          <Button
            variant="secondary"
            onClick={() => setLimit(limit + pageSize)}
          >
            Show more entries
          </Button>
        </p>
      )}
      {scheduled.length > 0 && (
        <section className={shared.section} aria-label="Scheduled habits">
          <h3>Habits</h3>
          <ul className={shared.checklist}>
            {scheduled.map((habit) => {
              const log = completedFor(habit);
              return (
                <li key={habit.habitId}>
                  <Link to={'/sheets/' + habit.habitId}>{habit.title}</Link>
                  {selectedToday ? (
                    <HabitCheckIn
                      workspaceId={workspaceId}
                      habit={habit}
                      current={log}
                      day={today}
                    />
                  ) : (
                    <span className={shared.badge}>
                      {log?.state === 'completed'
                        ? 'Completed'
                        : log?.state === 'skipped'
                          ? 'Skipped'
                          : day < today
                            ? 'Missed'
                            : 'Scheduled'}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {goals.length > 0 && (
        <section
          className={shared.section}
          aria-label={selectedToday ? 'Goals due soon' : 'Goals due this day'}
        >
          <h3>{selectedToday ? 'Goals due soon' : 'Goals due this day'}</h3>
          <ul className={shared.checklist}>
            {goals.map((goal) => (
              <li key={goal.goalId}>
                <Link to={'/goals/' + goal.goalId}>{goal.title}</Link>
                <span className={shared.badge}>
                  Goal · {formatLocalDate(goal.dueDate)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {reading && (
        <section className={shared.section} aria-label="Continue reading">
          <h3>Continue reading</h3>
          <p>
            <Link to={pdfPagePath(reading.itemId)}>{reading.title}</Link> · Page{' '}
            {reading.lastPage} of {reading.pageCount}
          </p>
        </section>
      )}
    </Card>
  );
}

function countsFor(start: LocalDate, end: LocalDate, data?: DayData) {
  const counts = new Map<LocalDate, DayCounts>(
    datesInRange(start, end).map((day) => [
      day,
      { entries: 0, goals: 0, habits: 0 },
    ]),
  );
  if (!data) return counts;
  for (const entry of data.entries) {
    const count = counts.get(entry.localDate);
    if (count) count.entries += 1;
  }
  for (const goal of data.goals) {
    const count = counts.get(goal.dueDate);
    if (count && goal.status !== 'archived') count.goals += 1;
  }
  for (const [day, count] of counts)
    count.habits = data.habits.filter((habit) =>
      isScheduled(habit, day),
    ).length;
  return counts;
}

export default function CalendarScreen() {
  const {
    workspace: { workspaceId },
    device,
  } = useSettings();
  const today = useLocalToday();
  const [params, setParams] = useSearchParams();
  const selected =
    readLocalDate(params.get('day') ?? '') ??
    readLocalDate(params.get('week') ?? '') ??
    today;
  const start = startOfWeek(selected, device.calendarWeekStart ?? 1);
  const end = addDays(start, 6);
  const small = useSyncExternalStore(listenMobile, () => mobile().matches);
  const [mode, setMode] = useState<'week' | 'agenda'>();
  const agenda = (mode ?? (small ? 'agenda' : 'week')) === 'agenda';
  const [attempt, setAttempt] = useState(0);
  const [edit, setEdit] = useState<CalendarItem>();
  const [remove, setRemove] = useState<CalendarItem>();
  const { run } = usePlanningAction();
  const read = useCallback(async () => {
    const [entries, goals, sheet, logs, reading] = await Promise.all([
      planningRepository.entries(workspaceId, start, end),
      planningRepository.goals(workspaceId),
      planningRepository.habitSheet(workspaceId),
      planningRepository.checkIns(workspaceId, start, end),
      libraryRepository.list(workspaceId, { status: 'reading' }),
    ]);
    return {
      entries,
      goals,
      habits: sheet?.habits ?? [],
      logs,
      reading: reading[0],
      attempt,
    };
  }, [workspaceId, start, end, attempt]);
  const result = useLiveData(read);
  const counts = useMemo(
    () => countsFor(start, end, result?.data),
    [start, end, result?.data],
  );
  const create = params.get('new') === 'event';
  const choose = (day: LocalDate) => setParams({ day });
  const startEntry = () =>
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set('new', 'event');
      return next;
    });
  const finish = () => {
    setEdit(undefined);
    if (create)
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          next.delete('new');
          return next;
        },
        { replace: true },
      );
  };
  return (
    <div className={shared.stack}>
      <Card className={shared.section}>
        <div className={shared.header}>
          <div>
            <h2>{agenda ? 'Weekly agenda' : 'Week at a glance'}</h2>
            <p>
              {formatLocalDate(start)} to {formatLocalDate(end)}
            </p>
          </div>
          <div
            className={shared.actions}
            role="group"
            aria-label="Calendar layout"
          >
            <Button
              variant="secondary"
              aria-pressed={!agenda}
              onClick={() => setMode('week')}
            >
              Week
            </Button>
            <Button
              variant="secondary"
              aria-pressed={agenda}
              onClick={() => setMode('agenda')}
            >
              Agenda
            </Button>
          </div>
        </div>
        <div
          className={shared.actions}
          role="group"
          aria-label="Calendar navigation"
        >
          <Button variant="quiet" onClick={() => choose(addDays(selected, -7))}>
            Previous week
          </Button>
          <Button variant="secondary" onClick={() => setParams({})}>
            Today
          </Button>
          <Button variant="quiet" onClick={() => choose(addDays(selected, 7))}>
            Next week
          </Button>
          <Input
            label="Jump to a date"
            type="date"
            value={selected}
            onChange={(event) => {
              const day = readLocalDate(event.target.value);
              if (day) choose(day);
            }}
          />
        </div>
        <WeekStrip
          start={start}
          selected={selected}
          today={today}
          counts={counts}
          choose={choose}
        />
      </Card>
      {!result ? (
        <Skeleton label="Opening this week" />
      ) : !result.data ? (
        <LoadFailure
          label="Calendar"
          retry={() => setAttempt((value) => value + 1)}
        />
      ) : (
        <SelectedDay
          key={selected}
          day={selected}
          today={today}
          workspaceId={workspaceId}
          data={result.data}
          agenda={agenda}
          add={startEntry}
          edit={setEdit}
          toggle={(item) =>
            void run(
              () => planningRepository.changeEntry(workspaceId, item, 'toggle'),
              item.completed ? 'Task reopened.' : 'Task completed.',
            )
          }
        />
      )}
      {(create || edit) && (
        <CalendarForm
          key={edit?.calendarItemId ?? 'new'}
          entry={edit}
          day={selected}
          close={finish}
          save={async (draft) => {
            await planningRepository.saveEntry(workspaceId, draft, edit);
          }}
          remove={() => {
            if (edit) {
              setRemove(edit);
              setEdit(undefined);
            }
          }}
        />
      )}
      {remove && (
        <FormDialog
          title="Delete study entry?"
          submitLabel="Delete entry"
          danger
          close={() => setRemove(undefined)}
          save={() =>
            planningRepository.changeEntry(workspaceId, remove, 'delete')
          }
        >
          <p>
            “{remove.title}” will be removed from this calendar. Linked notes
            and PDFs will stay.
          </p>
        </FormDialog>
      )}
    </div>
  );
}
