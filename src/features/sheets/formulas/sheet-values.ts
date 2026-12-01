import type { CellKind, SpreadsheetCell } from '../../../db/models';
import { readLocalDate } from '../../../shared/lib/local-date';
import { isError } from './syntax';
import { calendarValue, dateDisplay, isDate, plainValue } from './values';
import type { Scalar } from './values';

export const hasFormula = (cell: SpreadsheetCell) =>
  !cell.literal && cell.raw.startsWith('=');

export function rawInput(raw: string, literal = false) {
  return {
    raw,
    literal:
      literal && (raw.startsWith('=') || raw.startsWith("'"))
        ? (true as const)
        : undefined,
  };
}

export function literalText(cell: SpreadsheetCell) {
  return !cell.literal && cell.raw.startsWith("'")
    ? cell.raw.slice(1)
    : cell.raw;
}

export function typedInput(
  cell: SpreadsheetCell,
  kind: CellKind,
): Scalar | { formula: string } {
  if (hasFormula(cell)) return { formula: cell.raw };
  if (!cell.raw) return null;
  const raw = literalText(cell);
  if (cell.literal || cell.raw.startsWith("'")) return raw;
  if (kind === 'checkbox' && /^(true|false)$/i.test(raw))
    return raw.toUpperCase() === 'TRUE';
  if (kind === 'date') {
    const day = readLocalDate(raw.trim());
    if (day) return { day };
  }
  const digits = kind === 'percent' ? raw.trim().replace(/%$/, '') : raw.trim();
  if (
    /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(digits) &&
    Number.isFinite(Number(digits))
  )
    return Number(digits) / (kind === 'percent' ? 100 : 1);
  return raw;
}

const formatting = {
  number: new Intl.NumberFormat(undefined, { maximumFractionDigits: 12 }),
  currency: new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: 'USD',
  }),
  percent: new Intl.NumberFormat(undefined, {
    style: 'percent',
    maximumFractionDigits: 6,
  }),
};

export function formatResult(value: Scalar, kind: CellKind): string {
  if (isDate(value)) return dateDisplay(value);
  if (typeof value !== 'number') return plainValue(value);
  if (kind === 'date') {
    const day = calendarValue(value);
    if (!isError(day)) return dateDisplay({ day });
  }
  if (kind === 'number' || kind === 'currency' || kind === 'percent')
    return formatting[kind].format(value);
  return plainValue(value);
}
