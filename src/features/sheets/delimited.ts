import { formulaKey } from './formulas/calculator';
import { hasFormula, literalText } from './formulas/sheet-values';
import { plainValue } from './formulas/values';
import type { Scalar } from './formulas/values';
import { readLocalDate } from '../../shared/lib/local-date';
import type { CellKind } from '../../db/models';
import {
  cellAt,
  maxCellLength,
  maxColumns,
  maxRows,
  parseNumber,
  SheetError,
} from './sheet-domain';
import type { SheetDocument } from './sheet-domain';

export const maxCsvBytes = 16 * 1024 * 1024;

export function detectDelimiter(text: string) {
  const counts = new Map([
    [',', 0],
    [';', 0],
    ['\t', 0],
  ]);
  let quoted = false;
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    if (!quoted) {
      if (char === '\n' || char === '\r') break;
      const count = counts.get(char);
      if (count !== undefined) counts.set(char, count + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0][0];
}

export function parseDelimited(
  input: string,
  delimiter = detectDelimiter(input),
  rowLimit = maxRows + 1,
) {
  const text = input.startsWith('\uFEFF') ? input.slice(1) : input;
  if (!text) return [];
  const result: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let state: 'plain' | 'quoted' | 'closed' = 'plain';
  function addCell() {
    if (row.length === maxColumns)
      throw new SheetError('The file has more than 50 columns.');
    row.push(cell);
    cell = '';
    state = 'plain';
  }
  function addRow() {
    addCell();
    if (result.length === rowLimit)
      throw new SheetError('The file has more than 5,000 data rows.');
    result.push(row);
    row = [];
  }
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (state === 'quoted') {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index++;
        } else state = 'closed';
      } else cell += char;
    } else if (char === delimiter) addCell();
    else if (char === '\n' || char === '\r') {
      addRow();
      if (char === '\r' && text[index + 1] === '\n') index++;
      if (index === text.length - 1) return result;
    } else if (state === 'closed') {
      throw new SheetError(
        'A quoted cell has unexpected text after its closing quote.',
      );
    } else if (char === '"' && !cell) state = 'quoted';
    else cell += char;
    if (cell.length > maxCellLength)
      throw new SheetError('A cell can contain up to 20,000 characters.');
  }
  if (state === 'quoted')
    throw new SheetError('A quoted cell is missing its closing quote.');
  addRow();
  return result;
}

export function neutralize(value: string) {
  return /^\s*[=+@-]/.test(value) || /^[\t\r\n]/.test(value)
    ? "'" + value
    : value;
}

export function writeDelimited(
  rows: readonly string[][],
  delimiter: string,
  safe = false,
) {
  return rows
    .map((row) =>
      row
        .map((raw) => {
          const cell = safe ? neutralize(raw) : raw;
          return cell.includes(delimiter) || /["\r\n]/.test(cell)
            ? '"' + cell.replaceAll('"', '""') + '"'
            : cell;
        })
        .join(delimiter),
    )
    .join('\r\n');
}

export function detectKinds(rows: string[][], count: number): CellKind[] {
  return Array.from({ length: count }, (_, column) => {
    const values = rows.map((row) => row[column]?.trim()).filter(Boolean);
    if (!values.length) return 'text';
    if (values.every((value) => /^(true|false)$/i.test(value)))
      return 'checkbox';
    if (values.every((value) => readLocalDate(value))) return 'date';
    if (
      values.every(
        (value) =>
          value.endsWith('%') && parseNumber(value.slice(0, -1)) !== undefined,
      )
    )
      return 'percent';
    if (values.every((value) => parseNumber(value) !== undefined))
      return 'number';
    return 'text';
  });
}

export function exportSheet(
  doc: SheetDocument,
  format: 'csv' | 'markdown',
  safe: boolean,
  bom: boolean,
  options?: {
    values?: ReadonlyMap<number, Scalar>;
    mode?: 'values' | 'formulas';
  },
) {
  const { columns } = doc.sheet;
  const last = Math.max(-1, ...doc.rows.keys());
  const rows = [columns.map(({ header }) => header)];
  for (let row = 0; row <= last; row++)
    rows.push(
      columns.map((_, col) => {
        const cell = cellAt(doc, row, col);
        if (!hasFormula(cell)) return literalText(cell);
        if (format === 'csv' && options?.mode === 'formulas') return cell.raw;
        return plainValue(options?.values?.get(formulaKey(row, col)) ?? null);
      }),
    );
  if (format === 'csv')
    return (bom ? '\uFEFF' : '') + writeDelimited(rows, ',', safe);
  const markdown = (row: string[]) =>
    '| ' +
    row
      .map((raw) =>
        (safe ? neutralize(raw) : raw)
          .replaceAll('&', '&amp;')
          .replaceAll('<', '&lt;')
          .replaceAll('>', '&gt;')
          .replaceAll('\\', '\\\\')
          .replaceAll('|', '\\|')
          .replace(/\r?\n|\r/g, ' '),
      )
      .join(' | ') +
    ' |';
  return (
    [
      markdown(rows[0]),
      markdown(columns.map(() => '---')),
      ...rows.slice(1).map(markdown),
    ].join('\n') + '\n'
  );
}
