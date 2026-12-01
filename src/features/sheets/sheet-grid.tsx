import { useId, useLayoutEffect, useRef, useState } from 'react';
import type {
  ClipboardEvent,
  CSSProperties,
  KeyboardEvent,
  RefObject,
} from 'react';
import { parseDelimited, writeDelimited } from './delimited';
import {
  cellAt,
  columnLetter,
  displayCell,
  maxCellLength,
  pasteRows,
  SheetError,
  updateCells,
} from './sheet-domain';
import type { CellPosition, Selection, SheetDocument } from './sheet-domain';
import type { useSheetSession } from './use-sheet-session';
import styles from './sheets.module.css';

const rowHeight = 36;
const rowHeaderWidth = 52;
const rowOverscan = 5;
const columnOverscan = 288;
const editableKeys = ['Enter', 'F2'];

function viewportBounds(element: HTMLDivElement) {
  return {
    top: element.scrollTop,
    left: element.scrollLeft,
    height: element.clientHeight,
    width: element.clientWidth,
  };
}

export function selectionPositions(selection: Selection, visible: number[]) {
  const indexes = [
    visible.indexOf(selection.anchor.row),
    visible.indexOf(selection.active.row),
  ];
  const rows = indexes.some((index) => index < 0)
    ? []
    : visible.slice(Math.min(...indexes), Math.max(...indexes) + 1);
  const first = Math.min(selection.anchor.column, selection.active.column);
  const last = Math.max(selection.anchor.column, selection.active.column);
  return { rows, first, last };
}

export function changeSelection(
  selection: Selection,
  point: CellPosition,
  extend: boolean,
): Selection {
  return { anchor: extend ? selection.anchor : point, active: point };
}

export function moveCell(
  point: CellPosition,
  rows: number[],
  columns: number,
  rowStep: number,
  columnStep: number,
): CellPosition {
  const index = Math.max(0, rows.indexOf(point.row));
  return {
    row:
      rows[Math.max(0, Math.min(rows.length - 1, index + rowStep))] ??
      point.row,
    column: Math.max(0, Math.min(columns - 1, point.column + columnStep)),
  };
}

interface GridProps {
  session: ReturnType<typeof useSheetSession>;
  selection: Selection;
  select: (selection: Selection) => void;
  visible: number[];
  grid: RefObject<HTMLDivElement | null>;
  openFind: () => void;
  filtered?: boolean;
}

export function SheetGrid({
  session,
  selection,
  select,
  visible,
  grid,
  openFind,
  filtered = false,
}: GridProps) {
  const { doc } = session;
  const { columns } = doc.sheet;
  const id = useId();
  const [position, setPosition] = useState({
    top: 0,
    left: 0,
    height: 420,
    width: 900,
  });
  const [edit, setEdit] = useState<{ point: CellPosition; raw: string }>();
  const editor = useRef<HTMLTextAreaElement>(null);
  const editingCell = edit !== undefined;
  const cursor = selection.active;
  const activeIndex = visible.indexOf(cursor.row);
  const start = Math.max(0, Math.floor(position.top / rowHeight) - rowOverscan);
  const end = Math.min(
    visible.length,
    start + Math.ceil(position.height / rowHeight) + 2 * rowOverscan,
  );
  const pinned = doc.sheet.frozen && visible[0] === 0;
  const shown = new Set(visible.slice(start, end));
  if (pinned) shown.add(0);
  if (edit && visible.includes(edit.point.row)) shown.add(edit.point.row);
  const cellId = (point: CellPosition) =>
    id + '-' + point.row + '-' + point.column;
  const selected = selectionPositions(selection, visible);
  const selectedRows = new Set(selected.rows);
  const available = visible.length > 0;
  let width = rowHeaderWidth;
  const shownColumns = columns.flatMap((column, index) => {
    const start = width;
    width += column.width;
    const nearViewport =
      width >= position.left + rowHeaderWidth - columnOverscan &&
      start <= position.left + position.width + columnOverscan;
    return nearViewport || index === edit?.point.column
      ? [{ column, index }]
      : [];
  });
  const metrics = {
    '--sheet-width': width + 'px',
    '--row-height': rowHeight + 'px',
    '--sheet-columns':
      rowHeaderWidth +
      'px ' +
      columns.map(({ width }) => width + 'px').join(' '),
  } as CSSProperties;

  useLayoutEffect(() => {
    const viewport = grid.current;
    if (!viewport || activeIndex < 0) return;
    const x = columns
      .slice(0, cursor.column)
      .reduce((sum, column) => sum + column.width, rowHeaderWidth);
    if (x < viewport.scrollLeft + rowHeaderWidth)
      viewport.scrollLeft = x - rowHeaderWidth;
    else if (
      x + columns[cursor.column].width >
      viewport.scrollLeft + viewport.clientWidth
    )
      viewport.scrollLeft =
        x + columns[cursor.column].width - viewport.clientWidth;
    if (pinned && activeIndex === 0) return;
    const y = (activeIndex + 1) * rowHeight;
    const sticky = rowHeight * (pinned ? 2 : 1);
    if (y < viewport.scrollTop + sticky) viewport.scrollTop = y - sticky;
    else if (y + rowHeight > viewport.scrollTop + viewport.clientHeight)
      viewport.scrollTop = y + rowHeight - viewport.clientHeight;
  }, [activeIndex, columns, cursor.column, grid, pinned]);

  useLayoutEffect(() => {
    const viewport = grid.current;
    if (!viewport) return;
    const measure = () => setPosition(viewportBounds(viewport));
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    measure();
    return () => observer.disconnect();
  }, [grid]);

  useLayoutEffect(() => {
    if (editor.current) {
      editor.current.focus();
      editor.current.setSelectionRange(
        editor.current.value.length,
        editor.current.value.length,
      );
    }
  }, [editingCell]);

  function draft(point: CellPosition, raw: string) {
    if (!available) return;
    setEdit({ point, raw });
    const cell = cellAt(doc, point.row, point.column);
    session.changePreview(
      raw === cell.raw
        ? null
        : updateCells(doc, [{ ...point, cell: { ...cell, raw } }]),
    );
  }

  function finish(save: boolean) {
    setEdit(undefined);
    if (save) {
      session.commitPreview();
      void session.flush();
    } else session.changePreview(null);
  }

  function pick(point: CellPosition, expand = false) {
    if (edit) finish(true);
    select(changeSelection(selection, point, expand));
    grid.current?.focus({ preventScroll: true });
  }

  function all() {
    if (!available) return;
    select({
      anchor: { row: visible[0], column: 0 },
      active: { row: visible.at(-1)!, column: columns.length - 1 },
    });
  }

  function transformSelection(clearFormatting: boolean) {
    session.apply((current) =>
      editSelected(current, selection, visible, (cell) =>
        clearFormatting ? { raw: cell.raw } : { ...cell, raw: '' },
      ),
    );
  }

  function toggleCheckbox(point: CellPosition) {
    session.apply((current) => {
      const cell = cellAt(current, point.row, point.column);
      return updateCells(current, [
        {
          ...point,
          cell: {
            ...cell,
            raw: checkboxValue(cell.raw) === 'true' ? 'false' : 'true',
          },
        },
      ]);
    });
  }

  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget || !available) return;
    const command = event.ctrlKey || event.metaKey;
    const lower = event.key.toLowerCase();
    const steps: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    if (command && ['a', 'f', 'z', 'y'].includes(lower)) {
      event.preventDefault();
      if (lower === 'a') all();
      if (lower === 'f') openFind();
      if (lower === 'z') session.travel(event.shiftKey ? 'redo' : 'undo');
      if (lower === 'y') session.travel('redo');
    } else if (event.key === ' ' && (event.shiftKey || command)) {
      event.preventDefault();
      if (event.shiftKey) {
        select({
          anchor: { row: cursor.row, column: 0 },
          active: { row: cursor.row, column: columns.length - 1 },
        });
      } else {
        select({
          anchor: { row: visible[0], column: cursor.column },
          active: { row: visible.at(-1)!, column: cursor.column },
        });
      }
    } else if (event.key in steps) {
      event.preventDefault();
      const [rowStep, columnStep] = steps[event.key];
      pick(
        moveCell(
          cursor,
          visible,
          columns.length,
          rowStep * (command ? visible.length : 1),
          columnStep * (command ? columns.length : 1),
        ),
        event.shiftKey,
      );
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const end = event.key === 'End';
      pick(
        {
          row: command ? (end ? visible.at(-1)! : visible[0]) : cursor.row,
          column: end ? columns.length - 1 : 0,
        },
        event.shiftKey,
      );
    } else if (event.key === 'Tab') {
      const next = tabDestination(
        cursor,
        visible,
        columns.length,
        event.shiftKey,
      );
      if (next) {
        event.preventDefault();
        pick(next);
      }
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      transformSelection(false);
    } else if (editableKeys.includes(event.key)) {
      event.preventDefault();
      draft(cursor, cellAt(doc, cursor.row, cursor.column).raw);
    } else if (
      event.key === ' ' &&
      columns[cursor.column].kind === 'checkbox'
    ) {
      event.preventDefault();
      toggleCheckbox(cursor);
    } else if (event.key.length === 1 && !command && !event.altKey) {
      event.preventDefault();
      draft(cursor, event.key);
    }
  }

  function copy(event: ClipboardEvent, cut: boolean) {
    if (edit || !available) return;
    const rows = selected.rows.map((row) =>
      Array.from(
        { length: selected.last - selected.first + 1 },
        (_, column) => cellAt(doc, row, selected.first + column).raw,
      ),
    );
    event.preventDefault();
    event.clipboardData.setData('text/plain', writeDelimited(rows, '\t'));
    if (cut) transformSelection(false);
  }

  function paste(event: ClipboardEvent) {
    if (edit || !available) return;
    if (!event.clipboardData.types.includes('text/plain')) return;
    event.preventDefault();
    try {
      const rows = parseDelimited(
        event.clipboardData.getData('text/plain'),
        '\t',
        5000,
      );
      const top = selected.rows[0] ?? cursor.row;
      if (filtered) {
        const target = visible.slice(
          visible.indexOf(top),
          visible.indexOf(top) + rows.length,
        );
        if (
          target.length !== rows.length ||
          rows.some((line) => selected.first + line.length > columns.length)
        ) {
          throw new SheetError(
            'The pasted range does not fit the filtered view. Clear the filter or use a smaller range.',
          );
        }
        session.apply((current) =>
          updateCells(
            current,
            rows.flatMap((line, index) =>
              line.map((raw, offset) => {
                const row = target[index];
                const column = selected.first + offset;
                return {
                  row,
                  column,
                  cell: { ...cellAt(current, row, column), raw },
                };
              }),
            ),
          ),
        );
      } else {
        session.apply((current) =>
          pasteRows(current, { row: top, column: selected.first }, rows),
        );
      }
    } catch (reason) {
      session.showError(reason);
    }
  }

  const sorted = [...shown].sort((a, b) => a - b);
  const active = available ? cellAt(doc, cursor.row, cursor.column) : undefined;

  function drawRow(row: number) {
    const index = visible.indexOf(row);
    const isPinned = pinned && row === 0;
    return (
      <div
        key={row}
        role="row"
        aria-rowindex={index + 2}
        className={styles.gridRow}
        data-pinned={isPinned || undefined}
        style={
          isPinned ? undefined : { top: (index - Number(pinned)) * rowHeight }
        }
      >
        <button
          type="button"
          role="rowheader"
          tabIndex={-1}
          className={styles.rowHeading}
          aria-label={'Select row ' + (row + 1)}
          aria-colindex={1}
          onClick={() => {
            select({
              anchor: { row, column: 0 },
              active: { row, column: columns.length - 1 },
            });
            grid.current?.focus({ preventScroll: true });
          }}
        >
          {row + 1}
        </button>
        {shownColumns.map(({ column: { id, kind }, index: column }) => {
          const cell = cellAt(doc, row, column);
          const point = { row, column };
          const name = columnLetter(column) + (row + 1);
          const cellSelected =
            selectedRows.has(row) &&
            column >= selected.first &&
            column <= selected.last;
          const focused = row === cursor.row && column === cursor.column;
          const editing =
            edit?.point.row === row && edit.point.column === column;
          const display = displayCell(cell.raw, kind);
          const checked =
            kind === 'checkbox' ? checkboxValue(cell.raw) : undefined;
          return (
            <div
              key={id}
              id={cellId(point)}
              role="gridcell"
              aria-colindex={column + 2}
              aria-selected={cellSelected}
              aria-label={
                editing ? name : name + (display ? ', ' + display : ', empty')
              }
              className={styles.cell}
              style={{ gridColumn: column + 2 }}
              data-active={focused || undefined}
              data-kind={kind}
              data-bold={cell.bold || undefined}
              data-color={cell.color}
              data-fill={cell.fill}
              data-selected={cellSelected || undefined}
              onClick={(event) => {
                if (!editing) pick(point, event.shiftKey);
              }}
              onDoubleClick={() => {
                if (!editing) draft(point, cell.raw);
              }}
            >
              {editing ? (
                <textarea
                  ref={editor}
                  aria-label={'Edit cell ' + name}
                  value={edit.raw}
                  maxLength={maxCellLength}
                  onChange={(event) => draft(point, event.target.value)}
                  onBlur={() => finish(true)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.preventDefault();
                      finish(false);
                      grid.current?.focus();
                    }
                    if (event.key === 'Enter' && !event.altKey) {
                      event.preventDefault();
                      finish(true);
                      pick(
                        moveCell(
                          edit.point,
                          visible,
                          columns.length,
                          event.shiftKey ? -1 : 1,
                          0,
                        ),
                      );
                    }
                    if (event.key === 'Tab') {
                      const next = tabDestination(
                        edit.point,
                        visible,
                        columns.length,
                        event.shiftKey,
                      );
                      if (next) {
                        event.preventDefault();
                        finish(true);
                        pick(next);
                      }
                    }
                  }}
                />
              ) : kind === 'checkbox' && (checked || !cell.raw) ? (
                <button
                  type="button"
                  tabIndex={-1}
                  className={styles.checkboxCell}
                  aria-label={'Toggle checkbox ' + name}
                  aria-pressed={checked === 'true'}
                  onDoubleClick={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    pick(point);
                    toggleCheckbox(point);
                  }}
                >
                  <span aria-hidden="true">
                    {checked === 'true' ? '☑' : '☐'}
                  </span>
                </button>
              ) : (
                display
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <>
      <div
        ref={grid}
        role="grid"
        aria-label={doc.sheet.title + ' spreadsheet'}
        aria-describedby={id + '-keys'}
        aria-rowcount={visible.length + 1}
        aria-colcount={columns.length + 1}
        aria-multiselectable="true"
        aria-activedescendant={
          shown.has(cursor.row) &&
          shownColumns.some(({ index }) => index === cursor.column) &&
          !edit
            ? cellId(cursor)
            : undefined
        }
        tabIndex={0}
        className={styles.viewport}
        style={metrics}
        onKeyDown={onKey}
        onCopy={(event) => copy(event, false)}
        onCut={(event) => copy(event, true)}
        onPaste={paste}
        onScroll={(event) => {
          setPosition(viewportBounds(event.currentTarget));
        }}
      >
        <div role="row" aria-rowindex={1} className={styles.gridHeader}>
          <button
            type="button"
            tabIndex={-1}
            className={styles.rowHeading}
            role="columnheader"
            aria-colindex={1}
            aria-label="Select all cells"
            onClick={() => {
              all();
              grid.current?.focus();
            }}
          >
            ↘
          </button>
          {shownColumns.map(({ column, index }) => (
            <button
              key={column.id}
              type="button"
              role="columnheader"
              aria-colindex={index + 2}
              tabIndex={-1}
              className={styles.columnHeading}
              style={{ gridColumn: index + 2 }}
              onClick={() => {
                if (!available) return;
                select({
                  anchor: { row: visible[0], column: index },
                  active: { row: visible.at(-1)!, column: index },
                });
                grid.current?.focus({ preventScroll: true });
              }}
              title={column.header}
            >
              {columnLetter(index)} · {column.header}
            </button>
          ))}
        </div>
        {pinned && drawRow(0)}
        <div
          role="rowgroup"
          className={styles.gridBody}
          style={{ height: (visible.length - Number(pinned)) * rowHeight }}
        >
          {sorted.filter((row) => !pinned || row !== 0).map(drawRow)}
        </div>
      </div>
      {!available && (
        <p role="status">No rows match the filter. Clear it to see all rows.</p>
      )}
      <p id={id + '-keys'} className={styles.hint}>
        Use arrows to move, Shift to select, and Enter or F2 to edit. Tab moves
        across cells and leaves the grid at a row edge. Shift+Space selects a
        row. Ctrl or Cmd+Space selects a column. Space toggles a checkbox.
      </p>
      <p role="status" className={styles.visuallyHidden}>
        {active &&
          columnLetter(cursor.column) +
            (cursor.row + 1) +
            ', ' +
            (active.raw || 'empty')}
      </p>
    </>
  );
}

function tabDestination(
  point: CellPosition,
  rows: number[],
  columns: number,
  backward: boolean,
) {
  const column = point.column + (backward ? -1 : 1);
  if (column < 0 || column >= columns || !rows.includes(point.row)) return;
  return { row: point.row, column };
}

function checkboxValue(raw: string) {
  const value = raw.toLowerCase();
  return value === 'true' || value === 'false' ? value : undefined;
}

export function editSelected(
  doc: SheetDocument,
  selection: Selection,
  visible: number[],
  transform: (cell: ReturnType<typeof cellAt>) => ReturnType<typeof cellAt>,
) {
  const { rows, first, last } = selectionPositions(selection, visible);
  return updateCells(
    doc,
    rows.flatMap((row) =>
      Array.from({ length: last - first + 1 }, (_, index) => {
        const column = first + index;
        return { row, column, cell: transform(cellAt(doc, row, column)) };
      }),
    ),
  );
}
