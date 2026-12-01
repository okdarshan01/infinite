import { rewriteAxis } from './formulas/rewrite';
import { hasFormula, rawInput } from './formulas/sheet-values';
import type {
  CellKind,
  Spreadsheet,
  SpreadsheetCell,
  SpreadsheetColumn,
  SpreadsheetRow,
} from '../../db/models';
import { formatLocalDate, readLocalDate } from '../../shared/lib/local-date';

import {
  maxRows,
  maxColumns,
  maxCellLength,
} from '../../db/spreadsheet-limits';
export {
  maxRows,
  maxColumns,
  maxCellLength,
  minWidth,
  maxWidth,
} from '../../db/spreadsheet-limits';

export type SheetRows = ReadonlyMap<number, SpreadsheetRow['cells']>;
export interface SheetDocument {
  sheet: Spreadsheet;
  rows: SheetRows;
}
export interface CellPosition {
  row: number;
  column: number;
}
export type Selection = { anchor: CellPosition; active: CellPosition };
export type FilterKind = 'contains' | 'greater' | 'less' | 'empty' | 'filled';

export class SheetError extends Error {}
export class SheetConflict extends SheetError {}

export function checkSize(rows: number, columns: number) {
  if (
    !Number.isInteger(rows) ||
    !Number.isInteger(columns) ||
    rows < 1 ||
    columns < 1 ||
    rows > maxRows ||
    columns > maxColumns
  )
    throw new SheetError(
      'A sheet can have 1–5,000 rows and 1–50 columns. Reduce the selection or import a smaller file.',
    );
}

export function sheetTitle(value: string) {
  const title = value.trim();
  if (!title || title.length > 120)
    throw new SheetError('Enter a sheet title between 1 and 120 characters.');
  return title;
}

export function columnLetter(index: number) {
  return index < 26
    ? String.fromCharCode(65 + index)
    : 'A' + String.fromCharCode(65 + index - 26);
}

export function newColumn(
  index: number,
  header = columnLetter(index),
  kind: CellKind = 'text',
): SpreadsheetColumn {
  // IDs are sheet-scoped. Compact random IDs keep dense sparse-row exports below the area ceiling.
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const id = btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_');
  return { id, header, width: 144, kind };
}

export function updateCells(
  document: SheetDocument,
  edits: readonly { row: number; column: number; cell: SpreadsheetCell }[],
): SheetDocument {
  const { sheet } = document;
  const rows = new Map(document.rows);
  const changed = new Map<number, SpreadsheetRow['cells']>();
  for (const { row, column, cell } of edits) {
    const key = sheet.columns[column]?.id;
    if (
      !Number.isInteger(row) ||
      !Number.isInteger(column) ||
      row < 0 ||
      row >= sheet.rowCount ||
      !key
    )
      throw new SheetError('That edit falls outside the worksheet.');
    if (cell.raw.length > maxCellLength)
      throw new SheetError('A cell can contain up to 20,000 characters.');
    let values = changed.get(row);
    if (!values) {
      values = Object.assign(
        Object.create(null) as SpreadsheetRow['cells'],
        rows.get(row),
      );
      changed.set(row, values);
    }
    if (cell.raw === '' && !cell.bold && !cell.color && !cell.fill)
      delete values[key];
    else values[key] = cell;
  }
  for (const [row, cells] of changed) {
    if (Object.keys(cells).length) rows.set(row, cells);
    else rows.delete(row);
  }
  return { sheet, rows };
}

export function pasteRows(
  document: SheetDocument,
  at: CellPosition,
  data: readonly string[][],
  literal: boolean | ((row: number, column: number) => boolean) = false,
) {
  if (!data.length) return document;
  const columns = Math.max(
    document.sheet.columns.length,
    at.column + Math.max(...data.map((row) => row.length)),
  );
  const rowCount = Math.max(document.sheet.rowCount, at.row + data.length);
  checkSize(rowCount, columns);
  const sheet = {
    ...document.sheet,
    rowCount,
    columns: [
      ...document.sheet.columns,
      ...Array.from(
        { length: columns - document.sheet.columns.length },
        (_, offset) => newColumn(document.sheet.columns.length + offset),
      ),
    ],
  };
  return updateCells(
    { ...document, sheet },
    data.flatMap((line, row) =>
      line.map((raw, column) => ({
        row: at.row + row,
        column: at.column + column,
        cell: {
          ...cellAt(document, at.row + row, at.column + column),
          ...rawInput(
            raw,
            typeof literal === 'function' ? literal(row, column) : literal,
          ),
        },
      })),
    ),
  );
}

export function cellAt(
  document: SheetDocument,
  row: number,
  col: number,
): SpreadsheetCell {
  const key = document.sheet.columns[col]?.id;
  const values = document.rows.get(row);
  return key && values && Object.hasOwn(values, key)
    ? values[key]
    : { raw: '' };
}

export function moveIndex(index: number, from: number, to: number) {
  if (index === from) return to;
  if (from < to && index > from && index <= to) return index - 1;
  if (to < from && index >= to && index < from) return index + 1;
  return index;
}

function changeStructure(
  document: SheetDocument,
  axis: 'row' | 'column',
  operation: 'insert' | 'delete' | 'move',
  at: number,
  to = at,
): SheetDocument {
  const sheet = document.sheet;
  const length = axis === 'row' ? sheet.rowCount : sheet.columns.length;
  if (
    !Number.isInteger(at) ||
    !Number.isInteger(to) ||
    at < 0 ||
    at >= length + Number(operation === 'insert') ||
    to < 0 ||
    to >= length + Number(operation === 'insert')
  )
    throw new SheetError('Choose an existing row or column.');
  const delta = operation === 'insert' ? 1 : operation === 'delete' ? -1 : 0;
  if (axis === 'row') {
    checkSize(sheet.rowCount + delta, sheet.columns.length);
    const rows = new Map<number, SpreadsheetRow['cells']>();
    for (const [row, cells] of document.rows) {
      if (operation === 'delete' && row === at) continue;
      const index =
        operation === 'move'
          ? moveIndex(row, at, to)
          : row >= at
            ? row + delta
            : row;
      rows.set(index, cells);
    }
    return { sheet: { ...sheet, rowCount: sheet.rowCount + delta }, rows };
  }
  checkSize(sheet.rowCount, sheet.columns.length + delta);
  const columns = [...sheet.columns];
  if (operation === 'insert') columns.splice(at, 0, newColumn(at));
  if (operation === 'move') columns.splice(to, 0, columns.splice(at, 1)[0]);
  if (operation !== 'delete')
    return { ...document, sheet: { ...sheet, columns } };
  const [removed] = columns.splice(at, 1);
  const rows = new Map<number, SpreadsheetRow['cells']>();
  for (const [row, values] of document.rows) {
    if (!Object.hasOwn(values, removed.id)) {
      rows.set(row, values);
      continue;
    }
    const cells = { ...values };
    delete cells[removed.id];
    if (Object.keys(cells).length) rows.set(row, cells);
  }
  return { sheet: { ...sheet, columns }, rows };
}

export function changeAxis(
  document: SheetDocument,
  axis: 'row' | 'column',
  operation: 'insert' | 'delete' | 'move',
  at: number,
  to = at,
): SheetDocument {
  const next = changeStructure(document, axis, operation, at, to);
  const index = (value: number) =>
    operation === 'move'
      ? moveIndex(value, at, to)
      : value >= at
        ? value + (operation === 'insert' ? 1 : -1)
        : value;
  let rows: Map<number, SpreadsheetRow['cells']> | undefined;
  for (const [row, values] of next.rows) {
    let changed: SpreadsheetRow['cells'] | undefined;
    for (const [key, cell] of Object.entries(values)) {
      if (!hasFormula(cell)) continue;
      const raw = rewriteAxis(cell.raw, { axis, operation, at, to, index });
      if (raw === cell.raw) continue;
      changed ??= { ...values };
      Object.defineProperty(changed, key, {
        value: { ...cell, raw },
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
    if (changed) {
      rows ??= new Map(next.rows);
      rows.set(row, changed);
    }
  }
  return rows ? { ...next, rows } : next;
}

export function parseNumber(raw: string): number | undefined {
  const text = raw.trim();
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}

const displays = {
  number: new Intl.NumberFormat('en-US', { maximumFractionDigits: 12 }),
  currency: new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }),
  percent: new Intl.NumberFormat('en-US', {
    style: 'percent',
    maximumFractionDigits: 6,
  }),
};

export function displayCell(raw: string, kind: CellKind): string {
  if (!raw || raw.startsWith('=') || kind === 'text' || kind === 'checkbox')
    return raw;
  if (kind === 'date') {
    const date = readLocalDate(raw.trim());
    return date ? formatLocalDate(date) : raw;
  }
  const value = parseNumber(
    kind === 'percent' ? raw.trim().replace(/%$/, '') : raw,
  );
  return value === undefined
    ? raw
    : displays[kind].format(kind === 'percent' ? value / 100 : value);
}

export function filterRows(
  document: SheetDocument,
  column: number,
  operator: FilterKind,
  value: string,
  resolved?: (row: number) => string,
) {
  return Array.from(
    { length: document.sheet.rowCount },
    (_, row) => row,
  ).filter((row) => {
    const raw = resolved ? resolved(row) : cellAt(document, row, column).raw;
    if (operator === 'empty') return raw === '';
    if (operator === 'filled') return raw !== '';
    if (operator === 'contains')
      return raw.toLowerCase().includes(value.toLowerCase());
    const a = parseNumber(raw);
    const b = parseNumber(value);
    return (
      a !== undefined &&
      b !== undefined &&
      (operator === 'greater' ? a > b : a < b)
    );
  });
}

export function sortPositions(
  rows: number[],
  value: (row: number) => string,
  direction: 'asc' | 'desc',
) {
  return rows
    .map((row) => ({ row, raw: value(row) }))
    .sort((a, b) => {
      if (!a.raw || !b.raw) return Number(!a.raw) - Number(!b.raw);
      const x = parseNumber(a.raw);
      const y = parseNumber(b.raw);
      const comparison =
        x !== undefined && y !== undefined ? x - y : a.raw.localeCompare(b.raw);
      return direction === 'asc' ? comparison : -comparison;
    })
    .map(({ row }) => row);
}

export function findCells(
  document: SheetDocument,
  query: string,
): CellPosition[] {
  const search = query.trim().toLowerCase();
  if (!search) return [];
  const positions = new Map(
    document.sheet.columns.map((column, index) => [column.id, index]),
  );
  const matches: CellPosition[] = [];
  for (const [row, values] of document.rows)
    for (const [id, cell] of Object.entries(values)) {
      const column = positions.get(id);
      if (column !== undefined && cell.raw.toLowerCase().includes(search))
        matches.push({ row, column });
    }
  return matches.sort((a, b) => a.row - b.row || a.column - b.column);
}
