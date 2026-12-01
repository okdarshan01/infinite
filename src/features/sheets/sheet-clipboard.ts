import type { SpreadsheetCell } from '../../db/models';
import { translate } from './formulas/rewrite';
import { hasFormula, rawInput } from './formulas/sheet-values';
import {
  cellAt,
  maxColumns,
  maxRows,
  pasteRows,
  SheetError,
  updateCells,
} from './sheet-domain';
import type { CellPosition, SheetDocument } from './sheet-domain';

export const clipboardType = 'application/x-liminal-sheet-cells';
export type ClipboardOrigin = {
  rows: number[];
  first: number;
  cut: boolean;
  literal: number[];
};

export function readOrigin(
  text: string,
  rows: string[][],
): ClipboardOrigin | undefined {
  if (!text || text.length > 2_000_000) return;
  try {
    const value = JSON.parse(text) as ClipboardOrigin;
    const valid = (n: number, max: number) =>
      Number.isInteger(n) && n >= 0 && n < max;
    if (
      !Array.isArray(value.rows) ||
      value.rows.length !== rows.length ||
      !value.rows.every((row) => valid(row, maxRows)) ||
      !valid(value.first, maxColumns) ||
      typeof value.cut !== 'boolean' ||
      !Array.isArray(value.literal) ||
      !value.literal.every((cell) => valid(cell, maxRows * maxColumns))
    )
      return;
    return value;
  } catch {
    return;
  }
}

function relocated(
  cell: SpreadsheetCell,
  source: CellPosition,
  destination: CellPosition,
  cut = false,
) {
  return {
    ...cell,
    raw:
      !cut && hasFormula(cell)
        ? translate(
            cell.raw,
            destination.row - source.row,
            destination.column - source.column,
          )
        : cell.raw,
  };
}

export function pasteClipboard(
  doc: SheetDocument,
  at: CellPosition,
  data: string[][],
  origin?: ClipboardOrigin,
  view?: number[],
) {
  if (!data.length) return doc;
  const target = view?.slice(
    view.indexOf(at.row),
    view.indexOf(at.row) + data.length,
  );
  if (
    target &&
    (target.length !== data.length ||
      data.some((line) => at.column + line.length > doc.sheet.columns.length))
  ) {
    throw new SheetError(
      'The pasted range does not fit this view. Clear sort or filter, or use a smaller range.',
    );
  }
  const literal = new Set(origin?.literal);
  const transformed = data.map((line, offset) =>
    line.map((raw, index) => {
      if (!origin) return raw;
      return relocated(
        rawInput(raw, literal.has(offset * maxColumns + index)),
        { row: origin.rows[offset], column: origin.first + index },
        { row: target?.[offset] ?? at.row + offset, column: at.column + index },
        origin.cut,
      ).raw;
    }),
  );
  if (!target)
    return pasteRows(doc, at, transformed, (row, col) =>
      literal.has(row * maxColumns + col),
    );
  return updateCells(
    doc,
    transformed.flatMap((line, index) =>
      line.map((raw, offset) => {
        const row = target[index];
        const column = at.column + offset;
        return {
          row,
          column,
          cell: {
            ...cellAt(doc, row, column),
            ...rawInput(raw, literal.has(index * maxColumns + offset)),
          },
        };
      }),
    ),
  );
}

export function fillCells(
  doc: SheetDocument,
  rows: number[],
  first: number,
  last: number,
  direction: 'down' | 'right',
) {
  const edits: Parameters<typeof updateCells>[1][number][] = [];
  for (const row of rows)
    for (let column = first; column <= last; column++) {
      const source = {
        row: direction === 'down' ? rows[0] : row,
        column: direction === 'right' ? first : column,
      };
      if (row === source.row && column === source.column) continue;
      const origin = cellAt(doc, source.row, source.column);
      edits.push({
        row,
        column,
        cell: relocated(origin, source, { row, column }),
      });
    }
  return edits.length ? updateCells(doc, edits) : doc;
}
