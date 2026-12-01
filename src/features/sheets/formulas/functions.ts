import { dateKey, readLocalDate } from '../../../shared/lib/local-date';
import type { DayClock } from '../../../shared/lib/local-date';
import { error, isError } from './syntax';
import {
  booleanValue,
  boundedText,
  calendarValue,
  compare,
  dateNow,
  expanded,
  finite,
  isDate,
  numberValue,
  plainValue,
  scalar,
} from './values';
import type { Argument, Scalar } from './values';

type Invoke = (args: (() => Argument)[], clock: DayClock) => Argument;
type Definition = {
  syntax: string;
  description: string;
  example: string;
  min: number;
  max: number;
  invoke: Invoke;
};

function entry(
  syntax: string,
  description: string,
  example: string,
  min: number,
  max: number,
  invoke: Invoke,
): Definition {
  return { syntax, description, example: '=' + example, min, max, invoke };
}

function eager(
  operation: (args: Argument[], clock: DayClock) => Argument,
): Invoke {
  return (get, clock) => {
    const args = get.map((value) => value());
    const fault = args.flatMap(expanded).find(isError);
    return fault ?? operation(args, clock);
  };
}

function numeric(operation: (values: number[]) => Scalar) {
  return eager((args) => {
    const numbers = args.map((value) => numberValue(scalar(value)));
    const fault = numbers.find(isError);
    return fault ?? operation(numbers as number[]);
  });
}

function aggregate(operation: (values: number[]) => Scalar) {
  return eager((args) => {
    const numbers = args.flatMap(expanded).flatMap((value) => {
      if (typeof value === 'number') return [value];
      if (typeof value === 'boolean' || isDate(value))
        return [numberValue(value) as number];
      return [];
    });
    return operation(numbers);
  });
}

function shiftDecimal(value: number, places: number) {
  const [digits, exponent = '0'] = String(value).split('e');
  return Number(digits + 'e' + (Number(exponent) + places));
}

const total = (numbers: number[]) =>
  finite(numbers.reduce((sum, number) => sum + number, 0));
const average = (numbers: number[]) =>
  numbers.length
    ? finite(numbers.reduce((sum, number) => sum + number, 0) / numbers.length)
    : error('#DIV/0!');
const isBlank = (value: Scalar) => value === null || value === '';
const decimals = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
function condition(value: Scalar, criterion: Scalar) {
  if (typeof criterion === 'boolean') return criterion === value;
  if (typeof criterion !== 'string') return compare(value, criterion) === 0;
  const [, operator, operand] = /^(<=|>=|<>|=|<|>)?(.*)$/s.exec(criterion)!;
  let expected: Scalar = operand;
  if (decimals.test(operand.trim())) expected = finite(Number(operand));
  else if (/^(TRUE|FALSE)$/i.test(operand))
    expected = operand.toUpperCase() === 'TRUE';
  if (operand === '' && (!operator || operator === '=' || operator === '<>'))
    return operator === '<>' ? !isBlank(value) : isBlank(value);
  if (
    typeof expected === 'number' &&
    (isBlank(value) || isError(numberValue(value)))
  )
    return operator === '<>';
  const order = compare(value, expected);
  switch (operator) {
    case '<':
      return order < 0;
    case '>':
      return order > 0;
    case '<=':
      return order <= 0;
    case '>=':
      return order >= 0;
    case '<>':
      return order !== 0;
    default:
      return order === 0;
  }
}

function conditional(method: 'sum' | 'count' | 'average') {
  return eager(([test, criterion, result]) => {
    const samples = expanded(test);
    const values = expanded(result ?? test);
    const width = (arg: Argument) =>
      arg && typeof arg === 'object' && 'width' in arg ? arg.width : 1;
    if (
      samples.length !== values.length ||
      width(test) !== width(result ?? test)
    )
      return error('#VALUE!', 'Use ranges of the same size.');
    const match = scalar(criterion);
    if (isError(match)) return match;
    const selected = values.filter((_, index) =>
      condition(samples[index], match),
    );
    if (method === 'count') return selected.length;
    const numbers = selected.filter(
      (value): value is number => typeof value === 'number',
    );
    return method === 'sum' ? total(numbers) : average(numbers);
  });
}

function text(operation: (value: string) => Scalar) {
  return eager(([input]) => {
    const value = scalar(input);
    return isError(value) ? value : operation(plainValue(value));
  });
}

function sliceText(right: boolean) {
  return eager(([input, count]) => {
    const value = scalar(input);
    if (isError(value)) return value;
    const size = count === undefined ? 1 : numberValue(scalar(count));
    if (isError(size)) return size;
    if (size < 0 || !Number.isInteger(size))
      return error('#VALUE!', 'Use a non-negative whole number of characters.');
    const characters = Array.from(plainValue(value));
    return (
      right
        ? characters.slice(Math.max(0, characters.length - size))
        : characters.slice(0, size)
    ).join('');
  });
}

function datePart(part: number) {
  return eager(([value]) => {
    const day = calendarValue(scalar(value));
    return isError(day) ? day : Number(day.split('-')[part]);
  });
}

function logic(all: boolean): Invoke {
  return (args) => {
    for (const arg of args)
      for (const value of expanded(arg())) {
        const truth = booleanValue(value);
        if (isError(truth)) return truth;
        if (truth !== all) return !all;
      }
    return all;
  };
}

export const functions: ReadonlyMap<string, Definition> = new Map([
  [
    'SUM',
    entry(
      'SUM(number, …)',
      'Add the numbers.',
      'SUM(B2:B8)',
      1,
      Infinity,
      aggregate(total),
    ),
  ],
  [
    'AVERAGE',
    entry(
      'AVERAGE(number, …)',
      'Find the arithmetic mean.',
      'AVERAGE(B2:B8)',
      1,
      Infinity,
      aggregate(average),
    ),
  ],
  [
    'MIN',
    entry(
      'MIN(number, …)',
      'Find the smallest number.',
      'MIN(B2:B8)',
      1,
      Infinity,
      aggregate((values) =>
        values.length ? values.reduce((a, b) => Math.min(a, b)) : 0,
      ),
    ),
  ],
  [
    'MAX',
    entry(
      'MAX(number, …)',
      'Find the largest number.',
      'MAX(B2:B8)',
      1,
      Infinity,
      aggregate((values) =>
        values.length ? values.reduce((a, b) => Math.max(a, b)) : 0,
      ),
    ),
  ],
  [
    'COUNT',
    entry(
      'COUNT(value, …)',
      'Count numbers, dates, and checkbox values.',
      'COUNT(B2:B8)',
      1,
      Infinity,
      aggregate((values) => values.length),
    ),
  ],
  [
    'COUNTA',
    entry(
      'COUNTA(value, …)',
      'Count cells with a value.',
      'COUNTA(A2:A8)',
      1,
      Infinity,
      eager(
        (args) =>
          args.flatMap(expanded).filter((value) => !isBlank(value)).length,
      ),
    ),
  ],
  [
    'COUNTBLANK',
    entry(
      'COUNTBLANK(range)',
      'Count empty cells and empty text.',
      'COUNTBLANK(A2:A8)',
      1,
      1,
      eager(([arg]) => expanded(arg).filter(isBlank).length),
    ),
  ],
  [
    'ROUND',
    entry(
      'ROUND(number, places)',
      'Round to the given number of decimal places.',
      'ROUND(12.345, 2)',
      2,
      2,
      numeric(([value, places]) => {
        if (!Number.isInteger(places) || Math.abs(places) > 100)
          return error(
            '#VALUE!',
            'Use a whole number of places from −100 to 100.',
          );
        const scaled = shiftDecimal(Math.abs(value), places);
        if (!Number.isFinite(scaled)) return value;
        return finite(
          Math.sign(value) * shiftDecimal(Math.round(scaled), -places),
        );
      }),
    ),
  ],
  [
    'ABS',
    entry(
      'ABS(number)',
      'Get the distance from zero.',
      'ABS(-12)',
      1,
      1,
      numeric(([value]) => Math.abs(value)),
    ),
  ],
  [
    'MOD',
    entry(
      'MOD(number, divisor)',
      'Get the remainder after division.',
      'MOD(13, 5)',
      2,
      2,
      numeric(([value, divisor]) =>
        divisor === 0
          ? error('#DIV/0!')
          : finite(value - Math.floor(value / divisor) * divisor),
      ),
    ),
  ],
  [
    'IF',
    entry(
      'IF(condition, ifTrue, ifFalse)',
      'Choose a result based on one condition.',
      'IF(B2>=10, "Ready", "Keep going")',
      3,
      3,
      ([test, yes, no]) => {
        const decision = booleanValue(scalar(test()));
        return isError(decision) ? decision : (decision ? yes : no)();
      },
    ),
  ],
  [
    'AND',
    entry(
      'AND(condition, …)',
      'Return TRUE when every condition is true.',
      'AND(B2>=1, B2<=10)',
      1,
      Infinity,
      logic(true),
    ),
  ],
  [
    'OR',
    entry(
      'OR(condition, …)',
      'Return TRUE when any condition is true.',
      'OR(B2=0, C2=0)',
      1,
      Infinity,
      logic(false),
    ),
  ],
  [
    'NOT',
    entry(
      'NOT(condition)',
      'Reverse a true or false value.',
      'NOT(A2)',
      1,
      1,
      eager(([value]) => {
        const flag = booleanValue(scalar(value));
        return isError(flag) ? flag : !flag;
      }),
    ),
  ],
  [
    'IFERROR',
    entry(
      'IFERROR(value, fallback)',
      'Use a fallback when a value has an error.',
      'IFERROR(A2/B2, 0)',
      2,
      2,
      ([check, fallback]) => {
        const value = scalar(check());
        return isError(value) ? fallback() : value;
      },
    ),
  ],
  [
    'SUMIF',
    entry(
      'SUMIF(range, criterion, [sumRange])',
      'Add values where a condition matches.',
      'SUMIF(A2:A8, "Books", B2:B8)',
      2,
      3,
      conditional('sum'),
    ),
  ],
  [
    'COUNTIF',
    entry(
      'COUNTIF(range, criterion)',
      'Count values that match a condition.',
      'COUNTIF(B2:B8, ">=10")',
      2,
      2,
      conditional('count'),
    ),
  ],
  [
    'AVERAGEIF',
    entry(
      'AVERAGEIF(range, criterion, [averageRange])',
      'Average values where a condition matches.',
      'AVERAGEIF(A2:A8, "Books", B2:B8)',
      2,
      3,
      conditional('average'),
    ),
  ],
  [
    'CONCAT',
    entry(
      'CONCAT(text, …)',
      'Join text and cell values without a separator.',
      'CONCAT(A2, " · ", B2)',
      1,
      Infinity,
      eager((args) => {
        let output = '';
        for (const value of args.flatMap(expanded)) {
          output += plainValue(value);
          const checked = boundedText(output);
          if (isError(checked)) return checked;
        }
        return output;
      }),
    ),
  ],
  [
    'LEN',
    entry(
      'LEN(text)',
      'Count the characters in text.',
      'LEN("Practice")',
      1,
      1,
      text((value) => Array.from(value).length),
    ),
  ],
  [
    'UPPER',
    entry(
      'UPPER(text)',
      'Convert text to uppercase.',
      'UPPER("practice")',
      1,
      1,
      text((value) => boundedText(value.toUpperCase())),
    ),
  ],
  [
    'LOWER',
    entry(
      'LOWER(text)',
      'Convert text to lowercase.',
      'LOWER("PRACTICE")',
      1,
      1,
      text((value) => boundedText(value.toLowerCase())),
    ),
  ],
  [
    'TRIM',
    entry(
      'TRIM(text)',
      'Remove surrounding whitespace and collapse repeated spaces.',
      'TRIM("  Study  plan  ")',
      1,
      1,
      text((value) => value.trim().replace(/\s+/g, ' ')),
    ),
  ],
  [
    'LEFT',
    entry(
      'LEFT(text, [count])',
      'Get characters from the start of text.',
      'LEFT("Reading", 4)',
      1,
      2,
      sliceText(false),
    ),
  ],
  [
    'RIGHT',
    entry(
      'RIGHT(text, [count])',
      'Get characters from the end of text.',
      'RIGHT("Reading", 3)',
      1,
      2,
      sliceText(true),
    ),
  ],
  [
    'TODAY',
    entry(
      'TODAY()',
      'Get the current local date.',
      'TODAY()',
      0,
      0,
      (_, clock) => dateNow(clock, false),
    ),
  ],
  [
    'NOW',
    entry(
      'NOW()',
      'Get the local date and time at refresh.',
      'NOW()',
      0,
      0,
      (_, clock) => dateNow(clock, true),
    ),
  ],
  [
    'DATE',
    entry(
      'DATE(year, month, day)',
      'Create a date from its year, month, and day.',
      'DATE(2026, 12, 1)',
      3,
      3,
      numeric(([year, month, day]) => {
        if (
          ![year, month, day].every(Number.isInteger) ||
          year < 1 ||
          year > 9999
        )
          return error('#VALUE!');
        const result = readLocalDate(dateKey(year, month, day));
        return result
          ? { day: result }
          : error('#VALUE!', 'Use a real calendar date.');
      }),
    ),
  ],
  [
    'DAY',
    entry(
      'DAY(date)',
      'Get the day of the month.',
      'DAY(DATE(2026, 12, 1))',
      1,
      1,
      datePart(2),
    ),
  ],
  [
    'MONTH',
    entry(
      'MONTH(date)',
      'Get the month as a number from 1 to 12.',
      'MONTH(DATE(2026, 12, 1))',
      1,
      1,
      datePart(1),
    ),
  ],
  [
    'YEAR',
    entry(
      'YEAR(date)',
      'Get the four-digit year.',
      'YEAR(TODAY())',
      1,
      1,
      datePart(0),
    ),
  ],
]);
