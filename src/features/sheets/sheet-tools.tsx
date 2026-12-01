import { useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Button, Input, Textarea } from '../../shared/ui/controls';
import { Dialog } from '../../shared/ui/dialog';
import type { CellColor, CellFill, CellKind } from '../../db/models';
import {
  cellAt,
  changeAxis,
  parseNumber,
  columnLetter,
  maxWidth,
  minWidth,
  SheetError,
  sheetTitle,
} from './sheet-domain';
import type { FilterKind, Selection } from './sheet-domain';
import { editSelected, selectionPositions } from './sheet-grid';
import { fillCells } from './sheet-clipboard';
import { Kinds } from './sheet-transfer';
import type { useSheetSession } from './use-sheet-session';
import styles from './sheets.module.css';

export type SheetFilter = {
  column: number;
  operator: FilterKind;
  query: string;
};

export type SheetSort = { column: number; direction: 'asc' | 'desc' };

export function SheetTools({
  session,
  selection,
  visible,
  filter,
  onFilter,
  sort,
  onSort,
  grid,
}: {
  session: ReturnType<typeof useSheetSession>;
  selection: Selection;
  visible: number[];
  filter: SheetFilter | undefined;
  onFilter: (filter: SheetFilter | undefined) => void;
  sort?: SheetSort;
  onSort?: (sort: SheetSort | undefined) => void;
  grid: RefObject<HTMLDivElement | null>;
}) {
  const [panel, setPanel] = useState<'columns' | 'rows' | 'format' | 'sort'>();
  const [direction, setDirection] = useState<'asc' | 'desc'>('asc');
  const [filterColumn, setFilterColumn] = useState(0);
  const [operator, setOperator] = useState<FilterKind>('contains');
  const [query, setQuery] = useState('');
  const column = session.doc.sheet.columns[selection.active.column];
  const row = selection.active.row;
  const bold = !!cellAt(session.doc, row, selection.active.column).bold;
  const panelNames = {
    columns: 'Columns',
    rows: 'Rows',
    format: 'Format',
    sort: 'Sort and filter',
  } as const;
  const [width, setWidth] = useState('');
  const [header, setHeader] = useState('');
  const lastColumn = useRef(column.id);
  const currentWidth =
    lastColumn.current === column.id && width ? width : String(column.width);
  const currentHeader =
    lastColumn.current === column.id && header !== '' ? header : column.header;

  function structure(
    axis: 'row' | 'column',
    operation: 'insert' | 'delete' | 'move',
    from: number,
    to?: number,
  ) {
    session.apply((doc) => changeAxis(doc, axis, operation, from, to));
  }

  return (
    <>
      <div role="group" aria-label="Grid tools" className={styles.bar}>
        <Button
          variant="quiet"
          disabled={!session.canUndo}
          onClick={() => session.travel('undo')}
        >
          Undo
        </Button>
        <Button
          variant="quiet"
          disabled={!session.canRedo}
          onClick={() => session.travel('redo')}
        >
          Redo
        </Button>
        <Button
          variant="quiet"
          disabled={!visible.length}
          onClick={() => {
            grid.current?.focus();
            grid.current?.dispatchEvent(
              new KeyboardEvent('keydown', { key: 'F2', bubbles: true }),
            );
          }}
        >
          Edit cell
        </Button>
        {(['down', 'right'] as const).map((direction) => {
          const { rows, first, last } = selectionPositions(selection, visible);
          return (
            <Button
              key={direction}
              variant="quiet"
              disabled={direction === 'down' ? rows.length < 2 : first === last}
              onClick={() =>
                session.apply((current) =>
                  fillCells(current, rows, first, last, direction),
                )
              }
            >
              {direction === 'down' ? 'Fill down' : 'Fill right'}
            </Button>
          );
        })}
        {Object.entries(panelNames).map(([type, name]) => (
          <Button
            key={type}
            variant="secondary"
            aria-expanded={panel === type}
            onClick={() => {
              setPanel(
                panel === type ? undefined : (type as keyof typeof panelNames),
              );
              lastColumn.current = column.id;
              setWidth('');
              setHeader('');
            }}
          >
            {name}
          </Button>
        ))}
      </div>
      {panel === 'columns' && (
        <section className={styles.panel} aria-label="Column tools">
          <p className={styles.hint}>
            Column {columnLetter(selection.active.column)} · {column.header}
          </p>
          <form
            className={styles.controls}
            onSubmit={(event) => {
              event.preventDefault();
              const nextWidth = Number(currentWidth);
              session.apply((doc) => {
                if (
                  !Number.isInteger(nextWidth) ||
                  nextWidth < minWidth ||
                  nextWidth > maxWidth
                )
                  throw new SheetError(
                    'Column width must be between 72 and 420 pixels.',
                  );
                const name = currentHeader.trim();
                if (!name) throw new SheetError('Enter a column name.');
                return {
                  ...doc,
                  sheet: {
                    ...doc.sheet,
                    columns: doc.sheet.columns.map((entry) =>
                      entry.id === column.id
                        ? { ...entry, header: name, width: nextWidth }
                        : entry,
                    ),
                  },
                };
              });
            }}
          >
            <Input
              label="Column name"
              value={currentHeader}
              maxLength={120}
              onChange={(event) => {
                if (lastColumn.current !== column.id) {
                  lastColumn.current = column.id;
                  setWidth('');
                }
                setHeader(event.target.value);
              }}
            />
            <Input
              label="Column width in pixels"
              type="number"
              min={minWidth}
              max={maxWidth}
              value={currentWidth}
              onChange={(event) => {
                if (lastColumn.current !== column.id) {
                  lastColumn.current = column.id;
                  setHeader('');
                }
                setWidth(event.target.value);
              }}
            />
            <Button type="submit" variant="secondary">
              Apply column details
            </Button>
          </form>
          <div className={styles.actions}>
            <Button
              variant="quiet"
              onClick={() =>
                structure('column', 'insert', selection.active.column + 1)
              }
            >
              Insert column after
            </Button>
            <Button
              variant="quiet"
              disabled={session.doc.sheet.columns.length === 1}
              onClick={() =>
                structure('column', 'delete', selection.active.column)
              }
            >
              Delete column
            </Button>
            <Button
              variant="quiet"
              disabled={selection.active.column === 0}
              onClick={() =>
                structure(
                  'column',
                  'move',
                  selection.active.column,
                  selection.active.column - 1,
                )
              }
            >
              Move column left
            </Button>
            <Button
              variant="quiet"
              disabled={
                selection.active.column === session.doc.sheet.columns.length - 1
              }
              onClick={() =>
                structure(
                  'column',
                  'move',
                  selection.active.column,
                  selection.active.column + 1,
                )
              }
            >
              Move column right
            </Button>
          </div>
        </section>
      )}
      {panel === 'rows' && (
        <section className={styles.panel} aria-label="Row tools">
          <p className={styles.hint}>Row {row + 1}</p>
          <div className={styles.actions}>
            <Button
              variant="quiet"
              onClick={() => structure('row', 'insert', row + 1)}
            >
              Insert row below
            </Button>
            <Button
              variant="quiet"
              disabled={session.doc.sheet.rowCount === 1 || !visible.length}
              onClick={() => structure('row', 'delete', row)}
            >
              Delete row
            </Button>
            <Button
              variant="quiet"
              disabled={row === 0 || !visible.length}
              onClick={() => structure('row', 'move', row, row - 1)}
            >
              Move row up
            </Button>
            <Button
              variant="quiet"
              disabled={
                row === session.doc.sheet.rowCount - 1 || !visible.length
              }
              onClick={() => structure('row', 'move', row, row + 1)}
            >
              Move row down
            </Button>
            <label>
              <input
                type="checkbox"
                checked={session.doc.sheet.frozen}
                onChange={(event) => {
                  const frozen = event.target.checked;
                  session.apply((doc) => ({
                    ...doc,
                    sheet: { ...doc.sheet, frozen },
                  }));
                }}
              />{' '}
              Freeze first data row
            </label>
          </div>
        </section>
      )}
      {panel === 'format' && (
        <section className={styles.panel} aria-label="Formatting tools">
          <div className={styles.controls}>
            <label>
              Column type{' '}
              <select
                value={column.kind}
                onChange={(event) => {
                  const kind = event.target.value as CellKind;
                  session.apply((doc) => ({
                    ...doc,
                    sheet: {
                      ...doc.sheet,
                      columns: doc.sheet.columns.map((entry) =>
                        entry.id === column.id ? { ...entry, kind } : entry,
                      ),
                    },
                  }));
                }}
              >
                <Kinds />
              </select>
            </label>
            <Button
              variant="secondary"
              disabled={!visible.length}
              aria-pressed={bold}
              onClick={() =>
                session.apply((doc) =>
                  editSelected(doc, selection, visible, (cell) => ({
                    ...cell,
                    bold: !bold,
                  })),
                )
              }
            >
              Bold selection
            </Button>
            <label>
              Text colour
              <select
                defaultValue=""
                onChange={(event) => {
                  const color = (
                    event.target.value === 'default'
                      ? undefined
                      : event.target.value
                  ) as CellColor | undefined;
                  session.apply((doc) =>
                    editSelected(doc, selection, visible, (cell) => ({
                      ...cell,
                      color,
                    })),
                  );
                  event.target.value = '';
                }}
              >
                <option value="" disabled>
                  Choose a colour
                </option>
                <option value="default">Default</option>
                <option value="accent">Accent</option>
                <option value="caution">Amber</option>
                <option value="error">Ruby</option>
              </select>
            </label>
            <label>
              Cell fill
              <select
                defaultValue=""
                onChange={(event) => {
                  const fill = (
                    event.target.value === 'default'
                      ? undefined
                      : event.target.value
                  ) as CellFill | undefined;
                  session.apply((doc) =>
                    editSelected(doc, selection, visible, (cell) => ({
                      ...cell,
                      fill,
                    })),
                  );
                  event.target.value = '';
                }}
              >
                <option value="" disabled>
                  Choose a fill
                </option>
                <option value="default">Default</option>
                <option value="accent">Sage</option>
                <option value="caution">Sand</option>
                <option value="success">Leaf</option>
                <option value="info">Mist</option>
              </select>
            </label>
            <Button
              variant="quiet"
              disabled={!visible.length}
              onClick={() =>
                session.apply((doc) =>
                  editSelected(doc, selection, visible, ({ raw, literal }) => ({
                    raw,
                    literal,
                  })),
                )
              }
            >
              Clear formatting
            </Button>
          </div>
          <p className={styles.hint}>
            Use a decimal point for numbers and YYYY-MM-DD for dates. Enter 12.5
            for 12.5%. Start formulas with = or add an apostrophe to keep the
            entry as text.
          </p>
        </section>
      )}
      {panel === 'sort' && (
        <section className={styles.panel} aria-label="Sort and filter tools">
          <div className={styles.controls}>
            <label>
              Column
              <select
                value={Math.min(
                  filterColumn,
                  session.doc.sheet.columns.length - 1,
                )}
                onChange={(event) =>
                  setFilterColumn(Number(event.target.value))
                }
              >
                {session.doc.sheet.columns.map((entry, index) => (
                  <option key={entry.id} value={index}>
                    {columnLetter(index)} · {entry.header}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Sort direction
              <select
                value={direction}
                onChange={(event) =>
                  setDirection(event.target.value as typeof direction)
                }
              >
                <option value="asc">Ascending</option>
                <option value="desc">Descending</option>
              </select>
            </label>
            <Button
              variant="secondary"
              onClick={() =>
                onSort?.({
                  column: Math.min(
                    filterColumn,
                    session.doc.sheet.columns.length - 1,
                  ),
                  direction,
                })
              }
            >
              Sort rows
            </Button>
            {sort && (
              <Button variant="quiet" onClick={() => onSort?.(undefined)}>
                Clear sort
              </Button>
            )}
          </div>
          <form
            className={styles.controls}
            onSubmit={(event) => {
              event.preventDefault();
              if (
                (operator === 'greater' || operator === 'less') &&
                parseNumber(query) === undefined
              ) {
                session.showError(
                  new SheetError('Enter a valid number using a decimal point.'),
                );
                return;
              }
              onFilter({
                column: Math.min(
                  filterColumn,
                  session.doc.sheet.columns.length - 1,
                ),
                operator,
                query,
              });
            }}
          >
            <label>
              Filter rule
              <select
                value={operator}
                onChange={(event) =>
                  setOperator(event.target.value as FilterKind)
                }
              >
                <option value="contains">Text contains</option>
                <option value="greater">Number is greater than</option>
                <option value="less">Number is less than</option>
                <option value="empty">Is empty</option>
                <option value="filled">Is not empty</option>
              </select>
            </label>
            {operator !== 'empty' && operator !== 'filled' && (
              <Input
                label="Filter value"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            )}
            <Button type="submit" variant="secondary">
              Apply filter
            </Button>
            {filter && (
              <Button variant="quiet" onClick={() => onFilter(undefined)}>
                Clear filter
              </Button>
            )}
          </form>
          <p className={styles.hint}>
            Sorting and filtering change the view. Formulas use stored row and
            column addresses.
          </p>
        </section>
      )}
    </>
  );
}

export function SheetDetails({
  session,
  close,
}: {
  session: ReturnType<typeof useSheetSession>;
  close: () => void;
}) {
  const [title, setTitle] = useState(session.doc.sheet.title);
  const [description, setDescription] = useState(session.doc.sheet.description);
  const [error, setError] = useState('');
  return (
    <Dialog open title="Sheet details" onClose={close}>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          try {
            const name = sheetTitle(title);
            session.apply((doc) => ({
              ...doc,
              sheet: {
                ...doc.sheet,
                title: name,
                description: description.trim(),
              },
            }));
            void session.flush();
            close();
          } catch (reason) {
            setError(
              reason instanceof SheetError
                ? reason.message
                : 'Check the sheet details and try again.',
            );
          }
        }}
      >
        <Input
          label="Sheet title"
          maxLength={120}
          required
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
        <Textarea
          label="Description"
          maxLength={1000}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
        {error && <p role="alert">{error}</p>}
        <Button type="submit">Save sheet details</Button>
      </form>
    </Dialog>
  );
}
