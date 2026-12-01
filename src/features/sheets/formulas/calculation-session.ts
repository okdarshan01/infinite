import type { SpreadsheetColumn, SpreadsheetRow } from '../../../db/models';
import type { DayClock } from '../../../shared/lib/local-date';
import { Calculator, formulaKey } from './calculator';
import type { FormulaInput } from './calculator';
import { typedInput } from './sheet-values';
import type { Scalar } from './values';

export type CalculationRequest = {
  sequence: number;
  reset: boolean;
  refresh: boolean;
  height: number;
  columns: Pick<SpreadsheetColumn, 'id' | 'kind'>[];
  rows: [number, SpreadsheetRow['cells'] | null][];
  instant: number;
  zone: string;
};

export type CalculationReply = {
  sequence: number;
  values: Map<number, Scalar>;
  evaluated: number;
  limit: boolean;
};

export class CalculationSession {
  private calculator?: Calculator;
  private known = new Map<number, Set<number>>();

  calculate(request: CalculationRequest): CalculationReply {
    const { columns, height, sequence, instant, zone } = request;
    if (request.reset || !this.calculator) {
      this.calculator = new Calculator(height, columns.length);
      this.known.clear();
    }
    const index = new Map(
      columns.map((column, position) => [column.id, position]),
    );
    const changes: FormulaInput[] = [];
    for (const [row, values] of request.rows) {
      const next = new Set<number>();
      for (const [id, cell] of Object.entries(values ?? {})) {
        const column = index.get(id);
        if (column === undefined) continue;
        next.add(column);
        changes.push({
          key: formulaKey(row, column),
          input: typedInput(cell, columns[column].kind),
        });
      }
      for (const column of this.known.get(row) ?? [])
        if (!next.has(column))
          changes.push({ key: formulaKey(row, column), input: null });
      if (next.size) this.known.set(row, next);
      else this.known.delete(row);
    }
    const clock: DayClock = {
      now: () => new Date(instant),
      timeZone: () => zone,
    };
    return {
      sequence,
      ...this.calculator.update(changes, clock, request.refresh),
    };
  }
}
