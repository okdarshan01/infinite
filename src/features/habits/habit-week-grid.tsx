import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Link } from 'react-router';
import type { HabitLogChange } from '../../db/planning-repository';
import { habitStats } from '../../shared/lib/habit-stats';
import { formatLocalDate } from '../../shared/lib/local-date';
import type { LocalDate } from '../../shared/lib/local-date';
import { Button } from '../../shared/ui/controls';
import {
  bounds,
  changeCell,
  copyCheckIns,
  habitTableCell,
  pasteCheckIns,
  samePoint,
  selectedCells,
} from './habit-table-data';
import type {
  HabitTableCell,
  HabitTableRow,
  Point,
  Selection,
} from './habit-table-data';
import styles from './habit-table.module.css';

const rowHeight = 52;
const overscan = 4;

function rangeOf(gridHeight: number, scrollTop: number, rowCount: number) {
  const start = Math.min(
    rowCount - 1,
    Math.max(0, Math.floor((scrollTop - rowHeight) / rowHeight) - overscan),
  );
  const end = Math.min(
    rowCount,
    Math.ceil((scrollTop + gridHeight) / rowHeight) + overscan,
  );
  return { start, end };
}

export function HabitWeekGrid({
  rows,
  days,
  today,
  frozenHeader,
  busy,
  canUndo,
  canRedo,
  apply,
  edit,
  replay,
  fail,
  find,
}: {
  rows: HabitTableRow[];
  days: LocalDate[];
  today: LocalDate;
  frozenHeader: boolean;
  busy: boolean;
  canUndo: boolean;
  canRedo: boolean;
  apply: (changes: readonly HabitLogChange[]) => void;
  edit: (cell: HabitTableCell) => void;
  replay: (command: 'undo' | 'redo') => void;
  fail: (reason: unknown) => void;
  find: () => void;
}) {
  const id = useId();
  const grid = useRef<HTMLDivElement>(null);
  const selecting = useRef(false);
  const [viewport, setViewport] = useState({ height: 430, top: 0 });
  const [selection, setSelection] = useState<Selection>(() => {
    const point = { row: 0, column: Math.max(0, days.indexOf(today)) };
    return { anchor: point, active: point };
  });
  function clamp(point: Point): Point {
    return {
      row: Math.max(0, Math.min(rows.length - 1, point.row)),
      column: Math.max(0, Math.min(days.length - 1, point.column)),
    };
  }
  const active = clamp(selection.active);
  const anchor = clamp(selection.anchor);
  const selected = useMemo(
    () =>
      selectedCells(rows, days, today, {
        active: { row: active.row, column: active.column },
        anchor: { row: anchor.row, column: anchor.column },
      }),
    [rows, days, today, active.row, active.column, anchor.row, anchor.column],
  );
  const activeCell = habitTableCell(
    rows[active.row],
    days[active.column],
    today,
  );
  const range = bounds({ active, anchor });
  const cellCount =
    (range.bottom - range.top + 1) * (range.right - range.left + 1);
  const editable = useMemo(
    () => selected.flat().filter((cell) => cell.editable).length,
    [selected],
  );
  const dayLabels = useMemo(
    () =>
      days.map((day) => ({
        short: formatLocalDate(day, { weekday: 'short', day: 'numeric' }),
        full: formatLocalDate(day, {
          weekday: 'long',
          month: 'long',
          day: 'numeric',
        }),
      })),
    [days],
  );
  const { start, end } = rangeOf(viewport.height, viewport.top, rows.length);
  const visible = (point: Point) => point.row >= start && point.row < end;
  const pointId = ({ row, column }: Point) =>
    id + '-cell-' + row + '-' + column;

  useEffect(() => {
    const element = grid.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() =>
      setViewport({
        height: element.clientHeight,
        top: element.scrollTop,
      }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  function reveal(point: Point) {
    const element = grid.current;
    if (!element) return;
    const pixel = rowHeight + point.row * rowHeight;
    const header = frozenHeader ? rowHeight : 0;
    if (pixel < element.scrollTop + header) element.scrollTop = pixel - header;
    else if (pixel + rowHeight > element.scrollTop + element.clientHeight)
      element.scrollTop = pixel + rowHeight - element.clientHeight;
    setViewport({ height: element.clientHeight, top: element.scrollTop });
    const column = element.querySelector<HTMLElement>(
      '[data-day-column="' + point.column + '"]',
    );
    const rowName = element.querySelector<HTMLElement>('[data-habit-column]');
    if (column) {
      const sticky = rowName?.offsetWidth ?? 0;
      const left = column.offsetLeft;
      if (left < element.scrollLeft + sticky)
        element.scrollLeft = left - sticky;
      else if (
        left + column.offsetWidth >
        element.scrollLeft + element.clientWidth
      )
        element.scrollLeft = left + column.offsetWidth - element.clientWidth;
    }
  }

  function select(point: Point, extend: boolean, scroll = false) {
    const next = clamp(point);
    setSelection({ anchor: extend ? anchor : next, active: next });
    selecting.current = true;
    grid.current?.focus({ preventScroll: true });
    selecting.current = false;
    if (scroll) reveal(next);
  }

  function mark(value: 'completed' | 'skipped' | 'open') {
    apply(
      selected.flatMap((row) =>
        row.flatMap((cell) => {
          const change = changeCell(cell, value);
          return change ? [change] : [];
        }),
      ),
    );
  }

  function toggle(cell: HabitTableCell) {
    const change = changeCell(
      cell,
      cell.previous?.state === 'completed' ? 'open' : 'completed',
    );
    if (change) apply([change]);
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget || event.altKey) return;
    const meta = event.metaKey || event.ctrlKey;
    if (meta) {
      const key = event.key.toLowerCase();
      if (key === 'a') {
        event.preventDefault();
        setSelection({
          anchor: { row: 0, column: 0 },
          active: { row: rows.length - 1, column: days.length - 1 },
        });
        reveal({ row: rows.length - 1, column: days.length - 1 });
      } else if (key === 'f') {
        event.preventDefault();
        find();
      } else if (key === 'z' || key === 'y') {
        event.preventDefault();
        replay(key === 'y' || event.shiftKey ? 'redo' : 'undo');
      } else if (key === ' ' && !event.shiftKey) {
        event.preventDefault();
        setSelection({
          anchor: { row: 0, column: active.column },
          active: { row: rows.length - 1, column: active.column },
        });
        reveal({ row: rows.length - 1, column: active.column });
      }
      if (
        !event.key.startsWith('Arrow') &&
        !['Home', 'End'].includes(event.key)
      )
        return;
    }

    const next = { ...active };
    switch (event.key) {
      case 'ArrowUp':
        next.row = meta ? 0 : active.row - 1;
        break;
      case 'ArrowDown':
        next.row = meta ? rows.length - 1 : active.row + 1;
        break;
      case 'ArrowLeft':
        next.column = meta ? 0 : active.column - 1;
        break;
      case 'ArrowRight':
        next.column = meta ? days.length - 1 : active.column + 1;
        break;
      case 'PageUp':
        next.row -= Math.max(1, Math.floor(viewport.height / rowHeight) - 1);
        break;
      case 'PageDown':
        next.row += Math.max(1, Math.floor(viewport.height / rowHeight) - 1);
        break;
      case 'Home':
        next.column = 0;
        if (meta) next.row = 0;
        break;
      case 'End':
        next.column = days.length - 1;
        if (meta) next.row = rows.length - 1;
        break;
      case 'Escape':
        event.preventDefault();
        select(active, false);
        return;
      case 'F2':
        event.preventDefault();
        if (activeCell.editable && !busy) edit(activeCell);
        return;
      case 'Delete':
      case 'Backspace':
        event.preventDefault();
        if (!busy) mark('open');
        return;
      case ' ':
        if (event.shiftKey) {
          event.preventDefault();
          const last = { row: active.row, column: days.length - 1 };
          setSelection({
            anchor: { row: active.row, column: 0 },
            active: last,
          });
          reveal(last);
          return;
        }
        // Space and Enter toggle the active day's checkbox.
        event.preventDefault();
        if (!busy) toggle(activeCell);
        return;
      case 'Enter':
        event.preventDefault();
        if (!busy) toggle(activeCell);
        return;
      default:
        return;
    }
    event.preventDefault();
    select(next, event.shiftKey, true);
  }

  return (
    <>
      <div
        className={styles.actions}
        role="group"
        aria-label="Check-in actions"
      >
        <Button disabled={!editable || busy} onClick={() => mark('completed')}>
          Mark complete
        </Button>
        <Button
          variant="secondary"
          disabled={!editable || busy}
          onClick={() => mark('skipped')}
        >
          Skip selected
        </Button>
        <Button
          variant="quiet"
          disabled={!editable || busy}
          onClick={() => mark('open')}
        >
          Clear selected
        </Button>
        <Button
          variant="quiet"
          disabled={!activeCell.editable || busy}
          onClick={() => edit(activeCell)}
        >
          Edit check-in
        </Button>
        <Button
          variant="quiet"
          disabled={!canUndo || busy}
          onClick={() => replay('undo')}
        >
          Undo
        </Button>
        <Button
          variant="quiet"
          disabled={!canRedo || busy}
          onClick={() => replay('redo')}
        >
          Redo
        </Button>
      </div>
      <p id={id + '-selection'} className={styles.selection} aria-live="polite">
        {rows[active.row].habit.title} · {dayLabels[active.column].full} ·{' '}
        {activeCell.label}.
        {cellCount > 1
          ? ' ' + cellCount + ' cells selected, ' + editable + ' editable.'
          : ''}
      </p>
      <div
        ref={grid}
        className={styles.viewport}
        role="grid"
        tabIndex={0}
        aria-label="Weekly habit check-ins"
        aria-rowcount={rows.length + 1}
        aria-colcount={days.length + 2}
        aria-multiselectable="true"
        aria-activedescendant={visible(active) ? pointId(active) : undefined}
        aria-describedby={id + '-selection'}
        onKeyDown={keyDown}
        onFocus={(event) => {
          if (event.target === event.currentTarget && !selecting.current)
            reveal(active);
        }}
        onScroll={(event) =>
          setViewport({
            height: event.currentTarget.clientHeight,
            top: event.currentTarget.scrollTop,
          })
        }
        onCopy={(event) => {
          if (event.target !== event.currentTarget) return;
          event.preventDefault();
          event.clipboardData.setData('text/plain', copyCheckIns(selected));
        }}
        onCut={(event) => {
          if (event.target !== event.currentTarget) return;
          event.preventDefault();
          event.clipboardData.setData('text/plain', copyCheckIns(selected));
          if (!busy) mark('open');
        }}
        onPaste={(event) => {
          if (event.target !== event.currentTarget) return;
          event.preventDefault();
          if (busy || !event.clipboardData.types.includes('text/plain')) return;
          try {
            apply(
              pasteCheckIns(
                event.clipboardData.getData('text/plain'),
                rows,
                days,
                today,
                active,
              ),
            );
          } catch (reason) {
            fail(reason);
          }
        }}
      >
        <div
          role="row"
          aria-rowindex={1}
          className={styles.headerRow}
          data-frozen={frozenHeader || undefined}
        >
          <div
            role="columnheader"
            aria-colindex={1}
            className={styles.habitColumn}
            data-habit-column
          >
            Habit
          </div>
          {days.map((day, index) => (
            <div
              role="columnheader"
              key={day}
              aria-colindex={index + 2}
              data-day-column={index}
              aria-description={dayLabels[index].full}
              data-today={day === today || undefined}
            >
              {dayLabels[index].short}
            </div>
          ))}
          <div role="columnheader" aria-colindex={days.length + 2}>
            Current streak
          </div>
        </div>
        {start > 0 && (
          <div aria-hidden="true" style={{ height: start * rowHeight }} />
        )}
        {rows.slice(start, end).map((row, offset) => {
          const index = start + offset;
          const streak = habitStats(row.habit, row.logs, today);
          const unit =
            streak.current === 1 ? streak.unit.slice(0, -1) : streak.unit;
          return (
            <div
              role="row"
              key={row.habit.habitId}
              aria-rowindex={index + 2}
              className={styles.row}
            >
              <div
                role="rowheader"
                aria-colindex={1}
                className={styles.habitColumn}
              >
                <Link
                  to={'/habits/' + row.habit.habitId}
                  title={row.habit.title}
                >
                  {row.habit.title}
                </Link>
                {row.goal && (
                  <Link
                    className={styles.goal}
                    to={'/goals/' + row.goal.id}
                    title={row.goal.title}
                  >
                    {row.goal.title}
                  </Link>
                )}
              </div>
              {days.map((day, column) => {
                const point = { row: index, column };
                const cell = habitTableCell(row, day, today);
                const inRange =
                  index >= range.top &&
                  index <= range.bottom &&
                  column >= range.left &&
                  column <= range.right;
                const label =
                  row.habit.title +
                  ' · ' +
                  dayLabels[column].full +
                  ' · ' +
                  cell.label;
                return (
                  <div
                    id={pointId(point)}
                    role="gridcell"
                    key={day}
                    aria-colindex={column + 2}
                    aria-label={label}
                    aria-selected={inRange}
                    aria-readonly={!cell.editable || undefined}
                    data-active={samePoint(point, active) || undefined}
                    data-state={cell.previous?.state}
                    className={styles.cell}
                    onClick={(event) => select(point, event.shiftKey)}
                    onDoubleClick={() => {
                      if (cell.editable && !busy) edit(cell);
                    }}
                  >
                    {cell.editable && (
                      <input
                        type="checkbox"
                        tabIndex={-1}
                        aria-label={'Complete ' + label}
                        disabled={busy}
                        checked={cell.previous?.state === 'completed'}
                        readOnly
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          select(point, event.shiftKey);
                          if (!event.shiftKey) toggle(cell);
                        }}
                      />
                    )}
                    <span>{cell.label}</span>
                  </div>
                );
              })}
              <div
                role="gridcell"
                aria-colindex={days.length + 2}
                aria-readonly="true"
              >
                {streak.current} {unit}
              </div>
            </div>
          );
        })}
        {end < rows.length && (
          <div
            aria-hidden="true"
            style={{ height: (rows.length - end) * rowHeight }}
          />
        )}
      </div>
    </>
  );
}
