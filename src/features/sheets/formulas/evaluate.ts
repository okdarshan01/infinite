import { deviceClock } from '../../../shared/lib/local-date';
import type { DayClock } from '../../../shared/lib/local-date';
import { functions } from './functions';
import { bounds, error, formulaLimits, isError } from './syntax';
import type { Expression, ParsedFormula } from './syntax';
import {
  boundedText,
  compare,
  finite,
  numberValue,
  plainValue,
  scalar,
} from './values';
import type { Argument, Scalar } from './values';

export const budgetFault = error(
  '#ERROR!',
  'This calculation reached the work limit. Try splitting it into smaller ranges.',
);

export class CalculationLimit extends Error {}

export class Budget {
  constructor(private remaining: number = formulaLimits.steps) {}
  use(steps = 1) {
    this.remaining -= steps;
    if (this.remaining < 0) throw new CalculationLimit();
  }
}

export type FormulaSource = {
  height: number;
  width: number;
  read(row: number, col: number): Scalar;
};

export function evaluate(
  parsed: ParsedFormula,
  source: FormulaSource,
  clock: DayClock = deviceClock,
  budget = new Budget(),
): Scalar {
  if (!parsed.expression) return parsed.fault ?? error('#ERROR!');
  function run(node: Expression): Argument {
    budget.use();
    switch (node.kind) {
      case 'value':
        return node.value;
      case 'reference': {
        const { top, left, bottom, right } = bounds(node.ref);
        if (
          top < 0 ||
          left < 0 ||
          bottom >= source.height ||
          right >= source.width
        )
          return error('#REF!');
        if (!node.ref.end) return source.read(top, left);
        const width = right - left + 1;
        const size = (bottom - top + 1) * width;
        if (size > formulaLimits.range)
          return error('#ERROR!', 'Use a range of up to 10,000 cells.');
        budget.use(size);
        const values: Scalar[] = [];
        for (let row = top; row <= bottom; row++)
          for (let column = left; column <= right; column++)
            values.push(source.read(row, column));
        return { values, width };
      }
      case 'unary': {
        const value = numberValue(scalar(run(node.item)));
        if (isError(value)) return value;
        return node.operator === '%'
          ? value / 100
          : node.operator === '-'
            ? -value
            : value;
      }
      case 'binary': {
        const a = scalar(run(node.left));
        if (isError(a)) return a;
        const b = scalar(run(node.right));
        if (isError(b)) return b;
        return binary(node.operator, a, b);
      }
      case 'call': {
        const entry = functions.get(node.name);
        if (!entry) return error('#NAME?');
        if (node.args.length < entry.min || node.args.length > entry.max)
          return error(
            '#VALUE!',
            'Check the number of arguments in ' + entry.syntax + '.',
          );
        return entry.invoke(
          node.args.map((arg) => () => run(arg)),
          clock,
        );
      }
    }
  }
  try {
    return scalar(run(parsed.expression));
  } catch (reason) {
    if (reason instanceof CalculationLimit) return budgetFault;
    // Invalid clocks and unsupported numeric results are still defined cell errors.
    return error('#VALUE!');
  }
}

function binary(operator: string, a: Scalar, b: Scalar): Scalar {
  if (operator === '&') return boundedText(plainValue(a) + plainValue(b));
  switch (operator) {
    case '=':
      return compare(a, b) === 0;
    case '<>':
      return compare(a, b) !== 0;
    case '<':
      return compare(a, b) < 0;
    case '>':
      return compare(a, b) > 0;
    case '<=':
      return compare(a, b) <= 0;
    case '>=':
      return compare(a, b) >= 0;
  }
  const left = numberValue(a);
  if (isError(left)) return left;
  const right = numberValue(b);
  if (isError(right)) return right;
  switch (operator) {
    case '+':
      return finite(left + right);
    case '-':
      return finite(left - right);
    case '*':
      return finite(left * right);
    case '/':
      return right === 0 ? error('#DIV/0!') : finite(left / right);
    case '^':
      return finite(left ** right);
    default:
      return error('#ERROR!');
  }
}
