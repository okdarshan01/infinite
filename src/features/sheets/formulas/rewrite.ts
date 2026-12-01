import { maxRows, maxColumns } from '../../../db/spreadsheet-limits';
import { addressText, bounds, parseFormula } from './syntax';
import type { Address, Reference } from './syntax';

export function rewrite(
  raw: string,
  transform: (ref: Reference) => [Address, Address?] | undefined,
) {
  const parsed = parseFormula(raw);
  if (parsed.fault) return raw;
  let rewritten = raw;
  for (const ref of [...parsed.references].reverse()) {
    const result = transform(ref);
    if (
      result &&
      addressText(result[0]) === addressText(ref.start) &&
      (result[1] && addressText(result[1])) ===
        (ref.end && addressText(ref.end))
    )
      continue;
    const next = result
      ? addressText(result[0]) + (result[1] ? ':' + addressText(result[1]) : '')
      : '#REF!';
    rewritten = rewritten.slice(0, ref.from) + next + rewritten.slice(ref.to);
  }
  return rewritten;
}

const inBounds = (address: Address) =>
  address.row >= 0 &&
  address.row < maxRows &&
  address.column >= 0 &&
  address.column < maxColumns;

export function translate(raw: string, rows: number, columns: number) {
  if (!rows && !columns) return raw;
  function shift(address: Address) {
    return {
      ...address,
      row: address.row + (address.fixedRow ? 0 : rows),
      column: address.column + (address.fixedColumn ? 0 : columns),
    };
  }
  return rewrite(raw, ({ start, end }) => {
    const next = shift(start);
    const last = end && shift(end);
    if (!inBounds(next) || (last && !inBounds(last))) return;
    return [next, last];
  });
}

export type AxisChange = {
  axis: 'row' | 'column';
  operation: 'insert' | 'delete' | 'move';
  at: number;
  to: number;
  index: (value: number) => number;
};

export function rewriteAxis(
  raw: string,
  { axis, operation, at, to, index }: AxisChange,
) {
  return rewrite(raw, (ref) => {
    const { start, end } = ref;
    if (!end)
      return operation === 'delete' && start[axis] === at
        ? undefined
        : [{ ...start, [axis]: index(start[axis]) }];
    const range = bounds(ref);
    let first = axis === 'row' ? range.top : range.left;
    let last = axis === 'row' ? range.bottom : range.right;
    if (operation === 'delete') {
      if (first === at) first++;
      if (last === at) last--;
      if (first > last) return;
    }
    const samples = [first, last];
    if (operation === 'move')
      samples.push(
        ...[at - 1, at, at + 1, to - 1, to, to + 1].filter(
          (position) => position >= first && position <= last,
        ),
      );
    const mapped = samples.map(index);
    const low = Math.min(...mapped);
    const high = Math.max(...mapped);
    const forward = start[axis] <= end[axis];
    return [
      { ...start, [axis]: forward ? low : high },
      { ...end, [axis]: forward ? high : low },
    ];
  });
}
