import type { Habit, HabitLog } from '../../db/models';
import type { HabitLogChange } from '../../db/planning-repository';
import { isScheduled } from '../../shared/lib/habit-stats';
import type { LocalDate } from '../../shared/lib/local-date';
import { PlanningError } from '../planning/planning-domain';

export interface HabitTableRow {
  habit: Habit;
  logs: HabitLog[];
  byDate: Map<LocalDate, HabitLog>;
  goal?: { id: string; title: string };
}

export interface Point {
  row: number;
  column: number;
}
export interface Selection {
  anchor: Point;
  active: Point;
}

export const samePoint = (a: Point, b: Point) =>
  a.row === b.row && a.column === b.column;

export function bounds({ anchor, active }: Selection) {
  return {
    top: Math.min(anchor.row, active.row),
    bottom: Math.max(anchor.row, active.row),
    left: Math.min(anchor.column, active.column),
    right: Math.max(anchor.column, active.column),
  };
}

export interface HabitTableCell {
  habitId: string;
  date: LocalDate;
  previous?: HabitLog;
  editable: boolean;
  label: string;
}

export function habitTableCell(
  row: HabitTableRow,
  date: LocalDate,
  today: LocalDate,
): HabitTableCell {
  const previous = row.byDate.get(date);
  const scheduled = isScheduled(row.habit, date);
  const label =
    previous?.state === 'completed'
      ? 'Completed'
      : previous?.state === 'skipped'
        ? 'Skipped'
        : !scheduled
          ? 'Not scheduled'
          : date > today
            ? 'Future'
            : 'Open';
  return {
    habitId: row.habit.habitId,
    date,
    previous,
    editable: date <= today && Boolean(scheduled || previous),
    label,
  };
}

export function selectedCells(
  rows: HabitTableRow[],
  days: LocalDate[],
  today: LocalDate,
  selection: Selection,
): HabitTableCell[][] {
  const range = bounds(selection);
  return rows
    .slice(range.top, range.bottom + 1)
    .map((row) =>
      days
        .slice(range.left, range.right + 1)
        .map((day) => habitTableCell(row, day, today)),
    );
}

type CheckIn = HabitLog['state'] | 'open';

export function changeCell(
  cell: HabitTableCell,
  value: CheckIn,
): HabitLogChange | undefined {
  if (!cell.editable || value === (cell.previous?.state ?? 'open')) return;
  return {
    habitId: cell.habitId,
    localDate: cell.date,
    state: value === 'open' ? undefined : value,
    note: cell.previous?.note,
    expected: cell.previous ?? null,
  };
}

export function copyCheckIns(cells: HabitTableCell[][]) {
  return cells
    .map((row) =>
      row.map((cell) => (cell.previous?.state ? cell.label : '')).join('\t'),
    )
    .join('\n');
}

function readCheckIn(value: string): CheckIn {
  switch (
    value
      .trim()
      .replace(/^"([^"]*)"$/, '$1')
      .toLocaleLowerCase('en-US')
  ) {
    case 'completed':
    case 'complete':
    case 'true':
    case '1':
      return 'completed';
    case 'skipped':
    case 'skip':
      return 'skipped';
    case '':
    case 'open':
    case 'false':
    case '0':
      return 'open';
    default:
      throw new PlanningError(
        'Paste check-ins as Completed, Skipped, or Open. The table kept your existing entries.',
      );
  }
}

export function pasteCheckIns(
  text: string,
  rows: HabitTableRow[],
  days: LocalDate[],
  today: LocalDate,
  start: Point,
) {
  const normalized = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  const values = normalized.split('\n').map((row) => row.split('\t'));
  if (
    start.row + values.length > rows.length ||
    values.some((row) => start.column + row.length > days.length)
  )
    throw new PlanningError(
      'This paste would extend past the last habit or day in the table.',
    );
  return values.flatMap((row, rowIndex) =>
    row.flatMap((value, columnIndex) => {
      const next = readCheckIn(value);
      const cell = habitTableCell(
        rows[start.row + rowIndex],
        days[start.column + columnIndex],
        today,
      );
      if (!cell.editable && (next !== 'open' || cell.previous))
        throw new PlanningError(
          'This paste includes a future or unscheduled day. Choose a range of editable check-ins.',
        );
      const change = changeCell(cell, next);
      return change ? [change] : [];
    }),
  );
}

export function checkInReport(
  rows: HabitTableRow[],
  days: LocalDate[],
  today: LocalDate,
) {
  return [
    ['Habit', 'Linked goal', ...days],
    ...rows.map((row) => [
      row.habit.title,
      row.goal?.title ?? '',
      ...days.map((day) => habitTableCell(row, day, today).label),
    ]),
  ];
}

export function csvReport(
  rows: string[][],
  options: { bom: boolean; safe: boolean },
) {
  const encode = (value: string) => {
    const cell =
      options.safe && /^[\s\uFEFF]*[=+\-@]/.test(value) ? "'" + value : value;
    return '"' + cell.replace(/"/g, '""') + '"';
  };
  return (
    (options.bom ? '\uFEFF' : '') +
    rows.map((row) => row.map(encode).join(',')).join('\r\n') +
    '\r\n'
  );
}

export function markdownReport([header, ...rows]: string[][]) {
  const encode = (value: string) =>
    value.replace(/\r?\n/g, ' ').replace(/([\\|`*_<>[\]])/g, '\\$1');
  const line = (row: string[]) => '| ' + row.map(encode).join(' | ') + ' |';
  return (
    [line(header), line(header.map(() => '---')), ...rows.map(line)].join(
      '\n',
    ) + '\n'
  );
}
