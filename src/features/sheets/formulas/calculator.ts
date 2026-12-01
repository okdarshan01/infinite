import type { DayClock } from '../../../shared/lib/local-date';
import { Budget, budgetFault, evaluate } from './evaluate';
import { bounds, error, formulaLimits, parseFormula } from './syntax';
import type { ParsedFormula } from './syntax';
import { isDate } from './values';
import type { Scalar } from './values';

const rowBase = 8192;
const columnBase = 64;
const encode = (row: number, column: number) => row * columnBase + column;
const rowOf = (key: number) => Math.floor(key / columnBase);
const columnOf = (key: number) => key % columnBase;
export const formulaKey = encode;

function cover(from: number, to: number, base: number) {
  const cover: number[] = [];
  for (
    let left = from + base, right = to + base;
    left <= right;
    left >>= 1, right >>= 1
  ) {
    if (left % 2) cover.push(left++);
    if (!(right % 2)) cover.push(right--);
  }
  return cover;
}

type FormulaNode = {
  raw: string;
  parsed: ParsedFormula;
  tiles: number[];
  cost: number;
  blocked?: boolean;
};
export type FormulaInput = { key: number; input: Scalar | { formula: string } };
type Visit = { key: number; dependencies: number[]; next: number; low: number };

export type Calculation = {
  values: Map<number, Scalar>;
  evaluated: number;
  limit: boolean;
};

export class Calculator {
  private values = new Map<number, Scalar>();
  private inputs = new Map<number, Scalar>();
  private formulas = new Map<number, FormulaNode>();
  private byRow = new Map<number, Set<number>>();
  private reverse = new Map<number, Set<number>>();
  private volatile = new Set<number>();
  private exhausted = false;
  private indexWork = 0;
  private blocked = new Set<number>();

  constructor(
    private height: number,
    private width: number,
  ) {}

  update(
    changes: readonly FormulaInput[],
    clock: DayClock,
    refresh = false,
  ): Calculation {
    const budget = new Budget();
    const changed = new Set<number>();
    for (const { key, input } of changes) {
      const saved = this.formulas.get(key);
      if (
        input !== null &&
        typeof input === 'object' &&
        'formula' in input &&
        saved?.raw === input.formula
      )
        continue;
      const previous = this.inputs.get(key) ?? null;
      if (
        !saved &&
        (previous === input ||
          (isDate(previous) &&
            typeof input === 'object' &&
            input &&
            'day' in input &&
            input.day === previous.day))
      )
        continue;
      changed.add(key);
      if (saved) this.remove(key, saved);
      this.inputs.delete(key);
      if (input !== null && typeof input === 'object' && 'formula' in input)
        this.register(key, input.formula);
      else if (input !== null) this.inputs.set(key, input);
    }
    if (changed.size) {
      for (const key of this.blocked) {
        const node = this.formulas.get(key)!;
        if (this.indexWork + node.raw.length > formulaLimits.steps) continue;
        // Release a previously deferred formula when another edit frees graph space.
        this.remove(key, node);
        this.register(key, node.raw);
        if (this.blocked.has(key)) break;
        changed.add(key);
      }
    }
    if (refresh) this.volatile.forEach((key) => changed.add(key));
    const affected = new Set<number>();
    try {
      if (this.exhausted) {
        this.formulas.forEach((_, key) => affected.add(key));
      } else {
        for (const key of changed) {
          budget.use();
          if (this.formulas.has(key)) affected.add(key);
          for (let row = rowBase + rowOf(key); row > 0; row >>= 1)
            for (let col = columnBase + columnOf(key); col > 0; col >>= 1) {
              const readers = this.reverse.get(row * (columnBase * 2) + col);
              if (!readers) continue;
              for (const reader of readers) {
                budget.use();
                if (!affected.has(reader)) changed.add(reader);
                affected.add(reader);
              }
            }
        }
      }

      const order = new Map<number, number>();
      const active = new Set<number>();
      const components: number[] = [];
      const stack: Visit[] = [];
      let evaluated = 0;
      const source = {
        width: this.width,
        height: this.height,
        read: (row: number, column: number) => {
          const key = encode(row, column);
          return this.values.get(key) ?? this.inputs.get(key) ?? null;
        },
      };

      const push = (key: number) => {
        const low = order.size;
        order.set(key, low);
        active.add(key);
        components.push(key);
        stack.push({
          key,
          dependencies: this.dependencies(key, affected, budget),
          next: 0,
          low,
        });
      };

      // Iterative Tarjan walk. An entire strongly connected component is a cycle,
      // including paths through another branch and formulas that use IFERROR.
      for (const key of affected) {
        if (order.has(key)) continue;
        push(key);
        while (stack.length) {
          const frame = stack.at(-1)!;
          const dependency = frame.dependencies[frame.next++];
          if (dependency !== undefined) {
            const index = order.get(dependency);
            if (index === undefined) push(dependency);
            else if (active.has(dependency))
              frame.low = Math.min(frame.low, index);
            continue;
          }
          if (frame.low === order.get(frame.key)) {
            const component: number[] = [];
            for (;;) {
              budget.use();
              const member = components.pop()!;
              active.delete(member);
              component.push(member);
              if (member === frame.key) break;
            }
            const circular =
              component.length > 1 || frame.dependencies.includes(frame.key);
            for (const member of component) {
              const formula = this.formulas.get(member)!;
              const value = circular
                ? error('#CIRC!')
                : formula.blocked
                  ? { ...budgetFault }
                  : evaluate(formula.parsed, source, clock, budget);
              if (value === budgetFault) throw budgetFault;
              this.values.set(member, value);
              evaluated++;
            }
          }
          stack.pop();
          const parent = stack.at(-1);
          if (parent) parent.low = Math.min(parent.low, frame.low);
        }
      }
      this.exhausted = false;
      return {
        values: new Map(this.values),
        evaluated,
        limit: false,
      };
    } catch {
      // A work limit invalidates this batch. Never reuse possibly stale results.
      for (const key of this.formulas.keys()) this.values.set(key, budgetFault);
      this.exhausted = true;
      return { values: new Map(this.values), evaluated: 0, limit: true };
    }
  }

  private checkedRanges(parsed: ParsedFormula) {
    if (parsed.fault) return [];
    return parsed.references
      .map(bounds)
      .filter(
        ({ top, bottom, left, right }) =>
          top >= 0 &&
          left >= 0 &&
          bottom < this.height &&
          right < this.width &&
          (bottom - top + 1) * (right - left + 1) <= formulaLimits.range,
      );
  }

  private dependencies(key: number, affected: Set<number>, budget: Budget) {
    const dependencies = new Set<number>();
    for (const { top, bottom, left, right } of this.checkedRanges(
      this.formulas.get(key)!.parsed,
    )) {
      for (let row = top; row <= bottom; row++) {
        budget.use();
        for (const column of this.byRow.get(row) ?? []) {
          budget.use();
          const target = encode(row, column);
          if (column >= left && column <= right && affected.has(target))
            dependencies.add(target);
        }
      }
    }
    return [...dependencies];
  }

  private register(key: number, raw: string) {
    const tiles = new Set<number>();
    const length = Math.min(raw.length, formulaLimits.length);
    const parsed =
      this.indexWork + length <= formulaLimits.steps
        ? parseFormula(raw)
        : undefined;
    if (parsed) {
      for (const range of this.checkedRanges(parsed))
        for (const row of cover(range.top, range.bottom, rowBase))
          for (const col of cover(range.left, range.right, columnBase))
            tiles.add(row * (columnBase * 2) + col);
    }
    const cost = length + tiles.size;
    const blocked = !parsed || this.indexWork + cost > formulaLimits.steps;
    const node: FormulaNode = blocked
      ? {
          raw,
          parsed: { references: [], volatile: false },
          tiles: [],
          cost: 0,
          blocked: true,
        }
      : { raw, parsed, tiles: [...tiles], cost };
    if (blocked) this.blocked.add(key);
    this.indexWork += node.cost;
    this.formulas.set(key, node);
    if (node.parsed.volatile) this.volatile.add(key);
    const row = rowOf(key);
    const columns = this.byRow.get(row) ?? new Set();
    columns.add(columnOf(key));
    this.byRow.set(row, columns);
    for (const tile of node.tiles) {
      const readers = this.reverse.get(tile) ?? new Set();
      readers.add(key);
      this.reverse.set(tile, readers);
    }
  }

  private remove(key: number, node: FormulaNode) {
    this.indexWork -= node.cost;
    this.blocked.delete(key);
    this.formulas.delete(key);
    this.values.delete(key);
    this.volatile.delete(key);
    this.byRow.get(rowOf(key))?.delete(columnOf(key));
    for (const tile of node.tiles) {
      const readers = this.reverse.get(tile);
      readers?.delete(key);
      if (!readers?.size) this.reverse.delete(tile);
    }
  }
}
