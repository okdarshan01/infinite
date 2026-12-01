import { sheetSummary } from './sheet-summary';
import { describe, expect, it } from 'vitest';
import {
  detectDelimiter,
  detectKinds,
  exportSheet,
  parseDelimited,
  writeDelimited,
} from './delimited';
import {
  cellAt,
  changeAxis,
  displayCell,
  filterRows,
  findCells,
  parseNumber,
  pasteRows,
  sortPositions,
  updateCells,
} from './sheet-domain';
import { changeSelection, moveCell, selectionPositions } from './sheet-grid';
import { blankSheet } from './sheet-repository';

const base = () => blankSheet('workspace', 'Synthetic', 5, 3);
const example = () =>
  pasteRows(base(), { row: 0, column: 0 }, [
    ['Study', '5'],
    ['Read', '15'],
    ['', '2'],
  ]);

describe('sheet operations', () => {
  it('stores raw data sparsely and preserves stable column data on reorder', () => {
    const doc = example();
    expect(doc.rows.size).toBe(3);
    expect(Object.keys(doc.rows.get(2)!)).toHaveLength(1);
    const moved = changeAxis(doc, 'column', 'move', 1, 0);
    expect(moved.rows).toBe(doc.rows);
    expect(cellAt(moved, 0, 0).raw).toBe('5');
    const inserted = changeAxis(moved, 'column', 'insert', 1);
    expect(cellAt(inserted, 0, 1).raw).toBe('');
    expect(cellAt(inserted, 0, 2).raw).toBe('Study');
    const deleted = changeAxis(inserted, 'column', 'delete', 0);
    expect(deleted.rows.size).toBe(2);
    const cleared = updateCells(deleted, [
      { row: 0, column: 1, cell: { raw: '' } },
    ]);
    expect(cleared.rows.has(0)).toBe(false);
  });

  it('shifts and moves rows without duplicating sparse records', () => {
    const inserted = changeAxis(example(), 'row', 'insert', 1);
    expect(cellAt(inserted, 2, 0).raw).toBe('Read');
    const moved = changeAxis(inserted, 'row', 'move', 2, 0);
    expect(cellAt(moved, 0, 0).raw).toBe('Read');
    const deleted = changeAxis(moved, 'row', 'delete', 0);
    expect(cellAt(deleted, 0, 0).raw).toBe('Study');
    expect(deleted.sheet.rowCount).toBe(5);
  });

  it('sorts numeric data, filters without changing the document, and finds values', () => {
    const doc = example();
    expect(filterRows(doc, 1, 'greater', '3')).toEqual([0, 1]);
    expect(filterRows(doc, 0, 'empty', '')).toEqual([2, 3, 4]);
    expect(filterRows(doc, 0, 'contains', 'READ')).toEqual([1]);
    expect(findCells(doc, 'read')).toEqual([{ row: 1, column: 0 }]);
    const sorted = sortPositions(
      [0, 1, 2, 3, 4],
      (row) => cellAt(doc, row, 1).raw,
      'asc',
    );
    expect(sorted.slice(0, 4).map((row) => cellAt(doc, row, 1).raw)).toEqual([
      '2',
      '5',
      '15',
      '',
    ]);
    expect(cellAt(doc, 0, 0).raw).toBe('Study');
  });

  it('rejects oversized operations before changing any cells', () => {
    const doc = blankSheet('workspace', 'Limit', 5000, 50);
    expect(() => changeAxis(doc, 'row', 'insert', 0)).toThrow('5,000');
    expect(() => pasteRows(doc, { row: 0, column: 49 }, [['a', 'b']])).toThrow(
      '50 columns',
    );
    expect(() =>
      updateCells(doc, [
        { row: 0, column: 0, cell: { raw: 'a'.repeat(20001) } },
      ]),
    ).toThrow('20,000');
    expect(doc.rows.size).toBe(0);
  });

  it('navigates and selects visible rows, with limits', () => {
    const point = { row: 0, column: 1 };
    const visible = [0, 4, 8];
    const end = moveCell(point, visible, 3, 1, 100);
    expect(end).toEqual({ row: 4, column: 2 });
    const selection = changeSelection(
      { anchor: point, active: point },
      end,
      true,
    );
    expect(selectionPositions(selection, visible)).toEqual({
      rows: [0, 4],
      first: 1,
      last: 2,
    });
    expect(moveCell(end, visible, 3, -10, -10)).toEqual({ row: 0, column: 0 });
  });

  it('uses decimal and shared ISO date parsing and keeps formulas as text', () => {
    expect(parseNumber(' -2.5 ')).toBe(-2.5);
    expect(parseNumber('2,5')).toBeUndefined();
    expect(displayCell('2.5', 'currency')).toBe('$2.50');
    expect(displayCell('2.5', 'percent')).toBe('2.5%');
    expect(displayCell('2024-02-30', 'date')).toBe('2024-02-30');
    expect(displayCell('2024-02-29', 'date')).not.toBe('2024-02-29');
    expect(displayCell('=2+2', 'number')).toBe('=2+2');
  });

  it('summarizes active metadata without reading cells', () => {
    const doc = example();
    const hidden = { ...doc.sheet, title: 'Archived sheet', archived: true };
    expect(sheetSummary([doc.sheet, hidden])).toEqual({
      count: 1,
      titles: ['Synthetic'],
    });
    expect(JSON.stringify(sheetSummary([doc.sheet]))).not.toContain('Read');
  });
});

describe('plain text interchange', () => {
  it('supports BOM, delimiters, Unicode, quotes, and embedded line breaks', () => {
    const csv = '\uFEFFTopic;Value\r\n"অভ্যাস; नमूना";"a ""quote""\nline"\r\n';
    expect(detectDelimiter(csv)).toBe(';');
    expect(parseDelimited(csv)).toEqual([
      ['Topic', 'Value'],
      ['অভ্যাস; नमूना', 'a "quote"\nline'],
    ]);
    const input = [['x\ty', 'A\r\nB', 'જીવંત', '"Q"']];
    expect(parseDelimited(writeDelimited(input, '\t'), '\t')).toEqual(input);
    expect(detectKinds([['true', '2024-02-29', '15.5%', '0.2']], 4)).toEqual([
      'checkbox',
      'date',
      'percent',
      'number',
    ]);
  });

  it('rejects oversize or broken records and protects CSV and Markdown exports', () => {
    expect(() => parseDelimited('x\n'.repeat(5002))).toThrow('5,000');
    expect(() => parseDelimited('a,'.repeat(50))).toThrow('50 columns');
    expect(() => parseDelimited('"unclosed')).toThrow('closing quote');
    const doc = pasteRows(
      base(),
      { row: 0, column: 0 },
      [
        ['=2+2', '+sample', ' -2'],
        ['@name', 'a|b', '<tag>'],
      ],
      true,
    );
    const csv = exportSheet(doc, 'csv', true, true);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(parseDelimited(csv).slice(1)).toEqual([
      ["'=2+2", "'+sample", "' -2"],
      ["'@name", 'a|b', '<tag>'],
    ]);
    expect(parseDelimited(exportSheet(doc, 'csv', false, false))[1][0]).toBe(
      '=2+2',
    );
    expect(exportSheet(doc, 'markdown', true, false)).toContain(
      'a\\|b | &lt;tag&gt;',
    );
  });
});
