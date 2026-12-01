import { useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { Goal, HabitLog, Sheet } from '../../db/models';
import { planningRepository } from '../../db/planning-repository';
import { groupHabitLogs } from '../../shared/lib/habit-stats';
import {
  addDays,
  datesInRange,
  formatLocalDate,
  readLocalDate,
  startOfWeek,
} from '../../shared/lib/local-date';
import type { LocalDate } from '../../shared/lib/local-date';
import { Button, Input } from '../../shared/ui/controls';
import { Dialog } from '../../shared/ui/dialog';
import { Card, EmptyState } from '../../shared/ui/surfaces';
import {
  planningMessage,
  SelectField,
  usePlanningAction,
} from '../planning/planning-ui';
import { CheckInDialog } from './habit-log-dialog';
import { checkInReport, csvReport, markdownReport } from './habit-table-data';
import type { HabitTableCell, HabitTableRow } from './habit-table-data';
import { HabitWeekGrid } from './habit-week-grid';
import { useHabitTableEdits } from './use-habit-table-edits';
import styles from './habit-table.module.css';

function ExportWeek({
  day,
  data,
  close,
}: {
  day: LocalDate;
  data: () => string[][];
  close: () => void;
}) {
  const [bom, setBom] = useState(false);
  const [safe, setSafe] = useState(true);
  const [error, setError] = useState('');
  function download(format: 'csv' | 'md') {
    try {
      const rows = data();
      const output =
        format === 'csv'
          ? csvReport(rows, { bom, safe })
          : markdownReport(rows);
      const blob = new Blob([output], {
        type:
          format === 'csv'
            ? 'text/csv;charset=utf-8'
            : 'text/markdown;charset=utf-8',
      });
      const href = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = href;
      anchor.download = 'habit-check-ins-' + day + '.' + format;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(href), 1000);
      close();
    } catch (reason) {
      setError(
        planningMessage(
          reason,
          'The download couldn’t be prepared. Try again.',
        ),
      );
    }
  }
  return (
    <Dialog open title="Export check-in table" onClose={close}>
      <div className={styles.form}>
        <p>
          Download the displayed week and all matching habits, including rows
          outside the visible area.
        </p>
        <fieldset className={styles.options}>
          <legend>CSV options</legend>
          <label>
            <input
              type="checkbox"
              checked={safe}
              onChange={(event) => setSafe(event.target.checked)}
            />{' '}
            Treat formula-like values as plain text
          </label>
          <p>
            Adds an apostrophe before values beginning with =, +, −, or @ so a
            spreadsheet opens them as text.
          </p>
          <label>
            <input
              type="checkbox"
              checked={bom}
              onChange={(event) => setBom(event.target.checked)}
            />{' '}
            Include a UTF-8 BOM for Excel
          </label>
        </fieldset>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <div className={styles.actions}>
          <Button onClick={() => download('csv')}>Download CSV</Button>
          <Button variant="secondary" onClick={() => download('md')}>
            Download Markdown
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export function HabitTable({
  workspaceId,
  sheet,
  goals,
  logs,
  today,
}: {
  workspaceId: string;
  sheet?: Sheet;
  goals: Goal[];
  logs: HabitLog[];
  today: LocalDate;
}) {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<'original' | 'ascending' | 'descending'>(
    'original',
  );
  const [archive, setArchive] = useState(false);
  const [edit, setEdit] = useState<HabitTableCell>();
  const [exporting, setExporting] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const edits = useHabitTableEdits(workspaceId);
  const settings = usePlanningAction();
  const week = startOfWeek(readLocalDate(params.get('week') ?? '') ?? today);
  const days = useMemo(() => datesInRange(week, addDays(week, 6)), [week]);
  const rows = useMemo(() => {
    const groups = groupHabitLogs(logs);
    const byGoal = new Map(goals.map((goal) => [goal.goalId, goal.title]));
    const term = query.trim().normalize('NFKC').toLocaleLowerCase();
    const result: HabitTableRow[] = [];
    for (const habit of sheet?.habits ?? []) {
      if (!archive && habit.status === 'archived') continue;
      const goalTitle = habit.goalId ? byGoal.get(habit.goalId) : undefined;
      if (
        term &&
        ![habit.title, goalTitle].some((value) =>
          value?.normalize('NFKC').toLocaleLowerCase().includes(term),
        )
      )
        continue;
      const habitLogs = groups.get(habit.habitId) ?? [];
      result.push({
        habit,
        logs: habitLogs,
        byDate: new Map(habitLogs.map((entry) => [entry.localDate, entry])),
        goal:
          habit.goalId && goalTitle
            ? { id: habit.goalId, title: goalTitle }
            : undefined,
      });
    }
    if (order !== 'original')
      result.sort(
        (a, b) =>
          a.habit.title.localeCompare(b.habit.title) *
          (order === 'ascending' ? 1 : -1),
      );
    return result;
  }, [sheet, goals, logs, query, order, archive]);
  const frozenHeader = sheet?.frozenHeader ?? true;
  const editedHabit = sheet?.habits.find(
    (habit) => habit.habitId === edit?.habitId,
  );
  const showWeek = (day?: LocalDate) => {
    const next = new URLSearchParams({ view: 'table' });
    if (day) next.set('week', startOfWeek(day));
    setParams(next);
  };

  return (
    <div className={styles.stack}>
      <div className={styles.topline}>
        <Link to="/habits">Back to Habits list</Link>
        <Link to="/habits?new=habit">New habit</Link>
      </div>
      <header>
        <h2>Habit check-in table</h2>
        <p>
          {formatLocalDate(days[0])} to {formatLocalDate(days.at(-1) ?? week)}
        </p>
      </header>
      <div className={styles.actions} role="group" aria-label="Week navigation">
        <Button
          variant="secondary"
          disabled={edits.busy || week === '0001-01-01'}
          onClick={() => showWeek(addDays(week, -7))}
        >
          Previous week
        </Button>
        <Button
          variant="quiet"
          disabled={edits.busy}
          onClick={() => showWeek()}
        >
          This week
        </Button>
        <Button
          variant="secondary"
          disabled={edits.busy || days.length < 7}
          onClick={() => showWeek(addDays(week, 7))}
        >
          Next week
        </Button>
        <Input
          label="Jump to a week"
          type="date"
          value={week}
          disabled={edits.busy}
          onChange={(event) => {
            const day = readLocalDate(event.target.value);
            if (day) showWeek(day);
          }}
        />
      </div>
      {sheet?.habits.length ? (
        <>
          <div className={styles.filters}>
            <Input
              ref={search}
              label="Find habits"
              type="search"
              placeholder="Habit or goal title"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <SelectField
              label="Sort by"
              value={order}
              onChange={(event) => setOrder(event.target.value as typeof order)}
            >
              <option value="original">Habit order</option>
              <option value="ascending">Habit title A to Z</option>
              <option value="descending">Habit title Z to A</option>
            </SelectField>
            <label>
              <input
                type="checkbox"
                checked={archive}
                onChange={(event) => setArchive(event.target.checked)}
              />{' '}
              Include archived habits
            </label>
            <label>
              <input
                type="checkbox"
                checked={frozenHeader}
                disabled={settings.busy}
                onChange={(event) => {
                  const frozen = event.target.checked;
                  void settings.run(() =>
                    planningRepository.setHabitTableHeader(workspaceId, frozen),
                  );
                }}
              />{' '}
              Freeze header
            </label>
            <Button
              variant="secondary"
              disabled={!rows.length}
              onClick={() => setExporting(true)}
            >
              Export week
            </Button>
          </div>
          {rows.length ? (
            <HabitWeekGrid
              key={[week, query, order, archive].join('|')}
              rows={rows}
              days={days}
              today={today}
              frozenHeader={frozenHeader}
              busy={edits.busy}
              apply={edits.apply}
              edit={setEdit}
              fail={edits.fail}
              canUndo={edits.canUndo}
              canRedo={edits.canRedo}
              replay={edits.replay}
              find={() => search.current?.focus()}
            />
          ) : (
            <Card>
              <EmptyState
                title="No habits match this view"
                description="Change the search or include archived habits to see more."
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setQuery('');
                      setArchive(true);
                    }}
                  >
                    Show all habits
                  </Button>
                }
              />
            </Card>
          )}
          {edits.status.kind === 'failed' ? (
            <div className={styles.actions}>
              <p className={styles.error} role="alert">
                {edits.status.message}
              </p>
              {edits.status.retry && (
                <Button variant="secondary" onClick={edits.status.retry}>
                  Try again
                </Button>
              )}
              <Button variant="quiet" onClick={edits.clearStatus}>
                Dismiss
              </Button>
            </div>
          ) : (
            <p className={styles.saveStatus} role="status">
              {edits.status.kind === 'saving'
                ? 'Saving check-ins…'
                : edits.status.kind === 'saved'
                  ? 'Check-ins saved.'
                  : 'Check-ins stay on this device.'}
            </p>
          )}
          <details className={styles.help}>
            <summary>Table shortcuts and check-ins</summary>
            <p>
              Use the arrow keys to move between dates. Hold Shift to extend the
              selection. Space or Enter toggles a check-in. F2 opens the
              check-in note, and Delete clears selected check-ins.
            </p>
            <p>
              Shift+Space selects a row. Ctrl+Space selects a date column.
              Ctrl+A or Cmd+A selects all dates in the table. Ctrl+F or Cmd+F
              focuses habit search.
            </p>
            <p>
              Copy or paste tab-separated check-ins using Completed, Skipped, or
              Open. Bulk changes affect editable dates in the selection. Paste
              that would change an unavailable day is rejected. Sorting and
              filtering only change which habits are shown and in what order.
            </p>
          </details>
        </>
      ) : (
        <Card>
          <EmptyState
            title="Start a first habit"
            description="Add a habit, then use the table to see and update its check-ins."
            action={<Link to="/habits?new=habit">Create a habit</Link>}
          />
        </Card>
      )}
      {edit && editedHabit && (
        <CheckInDialog
          day={edit.date}
          habit={editedHabit}
          logs={edit.previous ? [edit.previous] : []}
          today={today}
          workspaceId={workspaceId}
          fixedDate
          onSaved={(localDate, result) =>
            edits.remember([{ habitId: edit.habitId, localDate }], [result])
          }
          close={() => setEdit(undefined)}
        />
      )}
      {exporting && (
        <ExportWeek
          day={week}
          data={() => checkInReport(rows, days, today)}
          close={() => setExporting(false)}
        />
      )}
    </div>
  );
}
