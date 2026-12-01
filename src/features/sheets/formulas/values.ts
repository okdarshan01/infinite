import {
  addDays,
  dayDistance,
  firstLocalDate,
  lastLocalDate,
  formatLocalDate,
  localDateAt,
  localDayFraction,
  readLocalDate,
} from '../../../shared/lib/local-date';
import type { DayClock, LocalDate } from '../../../shared/lib/local-date';
import { error, formulaLimits, isError } from './syntax';
import type { FormulaError } from './syntax';

export type DateValue = { day: LocalDate; instant?: number; fraction?: number };
export type Scalar =
  string | number | boolean | null | DateValue | FormulaError;
export type Argument = Scalar | { values: Scalar[]; width: number };

const dateOrigin = '1899-12-30';
const firstSerial = dayDistance(dateOrigin, firstLocalDate);
const lastSerial = dayDistance(dateOrigin, lastLocalDate);
export function isDate(value: Scalar): value is DateValue {
  return !!value && typeof value === 'object' && 'day' in value;
}

export function numberValue(value: Scalar): number | FormulaError {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean' || value === null) return Number(value);
  if (isDate(value))
    return dayDistance(dateOrigin, value.day) + (value.fraction ?? 0);
  if (isError(value)) return value;
  const raw = value.trim();
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)) return error('#VALUE!');
  return finite(Number(raw));
}

export const finite = (value: number) =>
  Number.isFinite(value)
    ? value
    : error('#VALUE!', 'The result is outside the supported number range.');
export const boundedText = (value: string) =>
  value.length <= formulaLimits.text
    ? value
    : error('#VALUE!', 'The result is longer than 20,000 characters.');

export function plainValue(value: Scalar): string {
  if (isError(value)) return value.error;
  if (isDate(value))
    return value.instant === undefined
      ? value.day
      : new Date(value.instant).toISOString();
  if (value === null) return '';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  return String(value);
}

export function booleanValue(value: Scalar): boolean | FormulaError {
  if (isError(value)) return value;
  if (typeof value === 'string') {
    if (value.toUpperCase() === 'TRUE') return true;
    if (value.toUpperCase() === 'FALSE') return false;
    const number = numberValue(value);
    return isError(number) ? number : number !== 0;
  }
  return isDate(value) || !!value;
}

export function calendarValue(value: Scalar): LocalDate | FormulaError {
  if (isDate(value)) return value.day;
  if (typeof value === 'string')
    return (
      readLocalDate(value) ?? error('#VALUE!', 'Enter a date as YYYY-MM-DD.')
    );
  if (
    typeof value === 'number' &&
    value >= firstSerial &&
    value < lastSerial + 1
  )
    return addDays(dateOrigin, Math.floor(value));
  return isError(value) ? value : error('#VALUE!');
}

export function dateNow(clock: DayClock, includeTime: boolean): DateValue {
  const instant = clock.now();
  const zone = clock.timeZone();
  return {
    day: localDateAt(instant, zone),
    ...(includeTime
      ? {
          instant: instant.getTime(),
          fraction: localDayFraction(instant, zone),
        }
      : {}),
  };
}

export function dateDisplay(value: DateValue) {
  if (value.instant !== undefined)
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(value.instant);
  return formatLocalDate(value.day);
}

export function scalar(value: Argument): Scalar {
  if (value && typeof value === 'object' && 'values' in value)
    return error(
      '#VALUE!',
      'Use one cell here, or pass the range to a function.',
    );
  return value;
}

export function expanded(value: Argument): Scalar[] {
  return value && typeof value === 'object' && 'values' in value
    ? value.values
    : [value];
}

export function compare(left: Scalar, right: Scalar) {
  if (typeof left === 'string' && typeof right === 'string') {
    const a = left.toUpperCase();
    const b = right.toUpperCase();
    return a < b ? -1 : a > b ? 1 : 0;
  }
  const a = numberValue(left);
  const b = numberValue(right);
  return isError(a) || isError(b)
    ? plainValue(left).localeCompare(plainValue(right), 'en')
    : Math.sign(a - b);
}
