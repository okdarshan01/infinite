import { expect, it } from 'vitest';
import { blankSheet } from '../sheet-repository';
import { cellAt, changeAxis, pasteRows } from '../sheet-domain';
import { fillCells, pasteClipboard, readOrigin } from '../sheet-clipboard';
import { exportSheet, parseDelimited } from '../delimited';
import { formulaKey } from './calculator';
import { hasFormula, literalText } from './sheet-values';

it('rewrites external formulas, formula ranges and absolute addresses when rows and columns change', () => {
  let doc = pasteRows(
    blankSheet('synthetic', 'Worksheet'),
    { row: 0, column: 0 },
    [['1', '2', '=$A$1+B1+SUM(A1:B2)'], ['3', '4', '=$A$2'], ["'=A1"]],
  );
  doc = changeAxis(doc, 'row', 'insert', 1);
  expect(cellAt(doc, 0, 2).raw).toBe('=$A$1+B1+SUM(A1:B3)');
  expect(cellAt(doc, 2, 2).raw).toBe('=$A$3');
  doc = changeAxis(doc, 'column', 'move', 0, 1);
  expect(cellAt(doc, 0, 2).raw).toBe('=$B$1+A1+SUM(A1:B3)');
  doc = changeAxis(doc, 'column', 'delete', 1);
  expect(cellAt(doc, 0, 1).raw).toBe('=#REF!+A1+SUM(A1:A3)');
  expect(cellAt(doc, 2, 1).raw).toBe('=#REF!');
  expect(hasFormula(cellAt(doc, 2, 1))).toBe(true);
});

it('copies relative references, moves a cut without retargeting inbound references, and fills in both directions', () => {
  const doc = pasteRows(
    blankSheet('synthetic', 'Worksheet'),
    { row: 0, column: 0 },
    [['=B2+$A$1', '', '', '=A1']],
  );
  const copy = { first: 0, rows: [0], cut: false, literal: [] };
  const destination = { row: 2, column: 1 };
  expect(
    cellAt(pasteClipboard(doc, destination, [['=B2+$A$1']], copy), 2, 1).raw,
  ).toBe('=C4+$A$1');
  const cut = pasteClipboard(doc, destination, [['=B2+$A$1']], {
    ...copy,
    cut: true,
  });
  expect(cellAt(cut, 2, 1).raw).toBe('=B2+$A$1');
  expect(cellAt(cut, 0, 3).raw).toBe('=A1');
  expect(cellAt(fillCells(doc, [0, 1, 2], 0, 0, 'down'), 2, 0).raw).toBe(
    '=B4+$A$1',
  );
  expect(cellAt(fillCells(doc, [0], 0, 2, 'right'), 0, 2).raw).toBe('=D2+$A$1');
  expect(
    readOrigin(JSON.stringify({ ...copy, rows: [1_000_000] }), [['=A1']]),
  ).toBeUndefined();
});

it('preserves legacy literals during copy and supports calculated, raw, and safe CSV export', () => {
  const original = pasteRows(
    blankSheet('synthetic', 'Worksheet'),
    { row: 0, column: 0 },
    [['=1+2', "'=keep", '=4', '=CONCAT("@","demo")']],
  );
  const legacy = pasteRows(original, { row: 0, column: 2 }, [['=4']], true);
  expect(hasFormula(cellAt(legacy, 0, 2))).toBe(false);
  expect(literalText(cellAt(legacy, 0, 1))).toBe('=keep');
  const copied = pasteClipboard(legacy, { row: 1, column: 2 }, [['=4']], {
    rows: [0],
    first: 2,
    cut: false,
    literal: [0],
  });
  expect(cellAt(copied, 1, 2)).toMatchObject({ raw: '=4', literal: true });

  const values = new Map<number, string | number>([
    [formulaKey(0, 0), 3],
    [formulaKey(0, 3), '@demo'],
  ]);
  expect(
    parseDelimited(
      exportSheet(legacy, 'csv', true, false, { values }),
    )[1].slice(0, 4),
  ).toEqual(['3', "'=keep", "'=4", "'@demo"]);
  expect(
    parseDelimited(
      exportSheet(legacy, 'csv', true, false, { values, mode: 'formulas' }),
    )[1].slice(0, 4),
  ).toEqual(["'=1+2", "'=keep", "'=4", '\'=CONCAT("@","demo")']);
  expect(
    exportSheet(legacy, 'markdown', false, false, { values, mode: 'formulas' }),
  ).toContain('| 3 | =keep | =4 | @demo |');
});
