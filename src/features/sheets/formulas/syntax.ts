export const formulaLimits = {
  length: 2000,
  depth: 64,
  range: 10_000,
  steps: 1_000_000,
  text: 20_000,
} as const;

export const formulaErrors = {
  '#DIV/0!': 'Use a divisor other than zero.',
  '#REF!': 'This reference points outside the sheet or to a deleted cell.',
  '#NAME?': 'Check the function name and try again.',
  '#VALUE!': 'Check the values and number of arguments in this formula.',
  '#CIRC!':
    'This formula depends on itself. Remove a reference to break the loop.',
  '#N/A': 'There is no matching value.',
  '#ERROR!': 'Check the formula syntax.',
} as const;

export type ErrorCode = keyof typeof formulaErrors;
export type FormulaError = { error: ErrorCode; detail?: string };
export const error = (code: ErrorCode, detail?: string): FormulaError => ({
  error: code,
  detail,
});
export function isError(value: unknown): value is FormulaError {
  return !!value && typeof value === 'object' && 'error' in value;
}

export type Address = {
  row: number;
  column: number;
  fixedRow: boolean;
  fixedColumn: boolean;
};
export type Span = { from: number; to: number };
export type Reference = Span & { start: Address; end?: Address };
export type Expression =
  | { kind: 'value'; value: number | string | boolean | FormulaError }
  | { kind: 'reference'; ref: Reference }
  | { kind: 'unary'; operator: string; item: Expression }
  | { kind: 'binary'; operator: string; left: Expression; right: Expression }
  | { kind: 'call'; name: string; args: Expression[] };

type Token = Span & {
  kind: 'number' | 'text' | 'name' | 'reference' | 'operator' | 'error' | 'end';
  text: string;
};

const precedence = new Map<string, number>([
  ['=', 1],
  ['<>', 1],
  ['<', 1],
  ['>', 1],
  ['<=', 1],
  ['>=', 1],
  ['&', 2],
  ['+', 3],
  ['-', 3],
  ['*', 4],
  ['/', 4],
  ['^', 6],
]);
const numberToken = /(?:\d+(?:\.\d*)?|\.\d+)/y;
const wordToken = /\$?[a-z_][a-z_0-9]*(?:\$\d+)?/iy;
const addressToken = /^(\$?)([a-z]+)(\$?)(\d+)$/i;

export function readAddress(text: string): Address | undefined {
  const match = addressToken.exec(text);
  if (!match) return;
  const [, colMark, letters, rowMark, digits] = match;
  if (letters.length > 2 || digits.length > 5) return;
  let column = 0;
  for (const letter of letters.toUpperCase())
    column = column * 26 + letter.charCodeAt(0) - 64;
  return {
    row: Number(digits) - 1,
    column: column - 1,
    fixedRow: !!rowMark,
    fixedColumn: !!colMark,
  };
}

export function addressText(address: Address) {
  const { row, column, fixedColumn, fixedRow } = address;
  const letter =
    column < 26
      ? String.fromCharCode(65 + column)
      : String.fromCharCode(64 + Math.floor(column / 26)) +
        String.fromCharCode(65 + (column % 26));
  return (fixedColumn ? '$' : '') + letter + (fixedRow ? '$' : '') + (row + 1);
}

export function bounds(ref: Reference) {
  const end = ref.end ?? ref.start;
  return {
    top: Math.min(ref.start.row, end.row),
    bottom: Math.max(ref.start.row, end.row),
    left: Math.min(ref.start.column, end.column),
    right: Math.max(ref.start.column, end.column),
  };
}

class SyntaxFailure extends Error {}

export function tokenize(raw: string): Token[] {
  if (raw.length > formulaLimits.length)
    throw new SyntaxFailure('Use up to 2,000 characters in a formula.');
  const tokens: Token[] = [];
  let position = raw.startsWith('=') ? 1 : 0;
  while (position < raw.length) {
    const from = position;
    const char = raw[position++];
    if (/[ \t\r\n]/.test(char)) continue;
    if (char === '"') {
      let value = '';
      let closed = false;
      while (position < raw.length) {
        const next = raw[position++];
        if (next === '"') {
          if (raw[position] !== '"') {
            closed = true;
            break;
          }
          position++;
        }
        value += next;
      }
      if (!closed)
        throw new SyntaxFailure('Close the text with a double quote.');
      tokens.push({ kind: 'text', text: value, from, to: position });
      continue;
    }
    if (char === '#') {
      const code = Object.keys(formulaErrors).find(
        (code) => raw.slice(from, from + code.length).toUpperCase() === code,
      );
      if (code) {
        position = from + code.length;
        tokens.push({ kind: 'error', text: code, from, to: position });
        continue;
      }
    }
    if ('+-*/^%=<>&():,'.includes(char)) {
      const pair = raw.slice(from, from + 2);
      if (pair === '<>' || pair === '<=' || pair === '>=') position++;
      tokens.push({
        kind: 'operator',
        text: raw.slice(from, position),
        from,
        to: position,
      });
      continue;
    }
    for (const pattern of [numberToken, wordToken]) {
      pattern.lastIndex = from;
      const match = pattern.exec(raw);
      if (!match) continue;
      const text = match[0];
      position = pattern.lastIndex;
      const nextIsCall = /^\s*\(/.test(raw.slice(position));
      const kind =
        pattern === numberToken
          ? 'number'
          : !nextIsCall && addressToken.test(text)
            ? 'reference'
            : 'name';
      tokens.push({ kind, text, from, to: position });
      break;
    }
    if (tokens.at(-1)?.from !== from)
      throw new SyntaxFailure(
        'This formula contains an unsupported character.',
      );
  }
  tokens.push({ kind: 'end', text: '', from: position, to: position });
  return tokens;
}

export type ParsedFormula = {
  expression?: Expression;
  fault?: FormulaError;
  references: Reference[];
  volatile: boolean;
};

export function parseFormula(raw: string): ParsedFormula {
  const references: Reference[] = [];
  let volatile = false;
  try {
    const tokens = tokenize(raw);
    let cursor = 0;
    const current = () => tokens[cursor];
    function accept(text: string) {
      if (current().kind !== 'operator' || current().text !== text)
        return false;
      cursor++;
      return true;
    }
    function parse(minimum: number, depth: number): Expression {
      if (depth > formulaLimits.depth)
        throw new SyntaxFailure(
          'This formula is nested too deeply. Try splitting it across cells.',
        );
      let value = prefix(depth);
      let operations = 0;
      for (;;) {
        if (current().kind !== 'operator') break;
        const operator = current().text;
        const rank = operator === '%' ? 7 : precedence.get(operator);
        if (rank === undefined || rank < minimum) break;
        if (++operations > formulaLimits.depth)
          throw new SyntaxFailure(
            'This expression has too many operations. Try splitting it across cells.',
          );
        cursor++;
        value =
          operator === '%'
            ? { kind: 'unary', operator, item: value }
            : {
                kind: 'binary',
                operator,
                left: value,
                right: parse(rank + Number(operator !== '^'), depth + 1),
              };
      }
      return value;
    }
    function prefix(depth: number): Expression {
      if (accept('+'))
        return { kind: 'unary', operator: '+', item: parse(5, depth + 1) };
      if (accept('-'))
        return { kind: 'unary', operator: '-', item: parse(5, depth + 1) };
      if (accept('(')) {
        const nested = parse(1, depth + 1);
        if (!accept(')'))
          throw new SyntaxFailure('Add the matching closing parenthesis.');
        return nested;
      }
      const token = current();
      if (token.kind === 'end')
        throw new SyntaxFailure('Add a value or cell reference.');
      cursor++;
      if (token.kind === 'text') return { kind: 'value', value: token.text };
      if (token.kind === 'number') {
        const number = Number(token.text);
        return {
          kind: 'value',
          value: Number.isFinite(number)
            ? number
            : error('#VALUE!', 'This number is too large.'),
        };
      }
      if (token.kind === 'error')
        return { kind: 'value', value: error(token.text as ErrorCode) };
      if (token.kind === 'reference') {
        const start = readAddress(token.text);
        let end: Address | undefined;
        if (accept(':')) {
          if (current().kind !== 'reference')
            throw new SyntaxFailure('Finish the range with a cell address.');
          end = readAddress(tokens[cursor++].text);
          if (!end) return { kind: 'value', value: error('#REF!') };
        }
        if (!start) return { kind: 'value', value: error('#REF!') };
        const ref = { start, end, from: token.from, to: tokens[cursor - 1].to };
        references.push(ref);
        return { kind: 'reference', ref };
      }
      if (token.kind === 'name') {
        const name = token.text.toUpperCase();
        if (accept('(')) {
          const args: Expression[] = [];
          if (!accept(')')) {
            do {
              args.push(parse(1, depth + 1));
            } while (accept(','));
            if (!accept(')'))
              throw new SyntaxFailure('Close the function with a parenthesis.');
          }
          volatile ||= name === 'NOW' || name === 'TODAY';
          return { kind: 'call', name, args };
        }
        if (name === 'TRUE' || name === 'FALSE')
          return { kind: 'value', value: name === 'TRUE' };
        return { kind: 'value', value: error('#NAME?') };
      }
      throw new SyntaxFailure('Add a value or cell reference here.');
    }
    const expression = parse(1, 0);
    if (current().kind !== 'end')
      throw new SyntaxFailure(
        'Check the operator or comma between these values.',
      );
    return { expression, references, volatile };
  } catch (reason) {
    return {
      fault: error(
        '#ERROR!',
        reason instanceof SyntaxFailure ? reason.message : undefined,
      ),
      references,
      volatile: false,
    };
  }
}
