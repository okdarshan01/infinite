import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router';
import { useSettings } from '../../app/settings-context';
import { planningRepository } from '../../db/planning-repository';
import { useLiveData } from '../../shared/lib/use-live-data';
import { Button, Input } from '../../shared/ui/controls';
import { Card, EmptyState, Skeleton } from '../../shared/ui/surfaces';
import {
  cellAt,
  columnLetter,
  filterRows,
  findCells,
  sortPositions,
} from './sheet-domain';
import type { CellPosition, Selection, SheetDocument } from './sheet-domain';
import { SheetGrid } from './sheet-grid';
import { sheetRepository } from './sheet-repository';
import { SheetDetails, SheetTools } from './sheet-tools';
import type { SheetFilter, SheetSort } from './sheet-tools';
import { ExportSheet } from './sheet-transfer';
import { useSheetSession } from './use-sheet-session';
import { formulaKey } from './formulas/calculator';
import { FormulaBar } from './formulas/formula-bar';
import { hasFormula, literalText } from './formulas/sheet-values';
import { useCalculation } from './formulas/use-calculation';
import { useFormulaEditor } from './formulas/use-formula-editor';
import { plainValue } from './formulas/values';
import styles from './sheets.module.css';

const saveLabels = {
  saved: 'All changes saved on this device.',
  pending: 'Changes ready to save.',
  saving: 'Saving changes…',
  error: 'Changes couldn’t be saved. Try again.',
  quota:
    'This device is out of space. Your edits are still open. Free some space and try again.',
  conflict:
    'This sheet changed in another tab. Your edits are still here. Save a copy to keep both versions.',
};

function SheetEditor({ original }: { original: SheetDocument }) {
  const navigate = useNavigate();
  const session = useSheetSession(original);
  const { doc } = session;
  const calculation = useCalculation(doc);
  const editor = useFormulaEditor(session);
  const [selection, setSelection] = useState<Selection>({
    anchor: { row: 0, column: 0 },
    active: { row: 0, column: 0 },
  });
  const [filter, setFilter] = useState<SheetFilter>();
  const [sort, setSort] = useState<SheetSort>();
  const [find, setFind] = useState(false);
  const [query, setQuery] = useState('');
  const [match, setMatch] = useState(-1);
  const [details, setDetails] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [copying, setCopying] = useState(false);
  const grid = useRef<HTMLDivElement>(null);
  const findInput = useRef<HTMLInputElement>(null);
  const allowedFilter =
    filter && filter.column < doc.sheet.columns.length ? filter : undefined;
  const allowedSort =
    sort && sort.column < doc.sheet.columns.length ? sort : undefined;
  const visible = useMemo(() => {
    const resolved = (row: number, column: number) => {
      const cell = cellAt(doc, row, column);
      if (!hasFormula(cell)) return literalText(cell);
      return plainValue(
        calculation.values?.get(formulaKey(row, column)) ?? null,
      );
    };
    const rows = allowedFilter
      ? filterRows(
          doc,
          allowedFilter.column,
          allowedFilter.operator,
          allowedFilter.query,
          (row) => resolved(row, allowedFilter.column),
        )
      : Array.from({ length: doc.sheet.rowCount }, (_, index) => index);
    return allowedSort
      ? sortPositions(
          rows,
          (row) => resolved(row, allowedSort.column),
          allowedSort.direction,
        )
      : rows;
  }, [doc, allowedFilter, allowedSort, calculation.values]);
  const matches = useMemo(() => {
    const shown = new Set(visible);
    return find
      ? findCells(doc, query).filter((point) => shown.has(point.row))
      : [];
  }, [doc, find, query, visible]);

  function constrain(point: CellPosition) {
    return {
      row: visible.includes(point.row)
        ? point.row
        : (visible[0] ?? Math.min(doc.sheet.rowCount - 1, point.row)),
      column: Math.min(point.column, doc.sheet.columns.length - 1),
    };
  }

  useEffect(() => {
    document.title = doc.sheet.title + ' · Sheets · Liminal';
  }, [doc.sheet.title]);

  useEffect(() => {
    if (find) findInput.current?.focus();
  }, [find]);

  function nextMatch(step: number) {
    if (!matches.length) return;
    const next =
      match < 0
        ? step < 0
          ? matches.length - 1
          : 0
        : (match + step + matches.length) % matches.length;
    setMatch(next);
    const point = matches[next];
    setSelection({ anchor: point, active: point });
  }
  function closeFind() {
    setFind(false);
    setQuery('');
    setMatch(-1);
    grid.current?.focus();
  }
  return (
    <section aria-label="Edit spreadsheet" className={styles.page}>
      <header className={styles.heading}>
        <div>
          <Link to="/sheets/all">All sheets</Link>
          <h2>{doc.sheet.title}</h2>
          {doc.sheet.description && (
            <p className={styles.hint}>{doc.sheet.description}</p>
          )}
        </div>
        <div className={styles.actions}>
          <Button variant="secondary" onClick={() => setDetails(true)}>
            Sheet details
          </Button>
          <Button variant="secondary" onClick={() => setFind(true)}>
            Find in sheet
          </Button>
          <Button
            variant="secondary"
            disabled={calculation.calculating || calculation.failed}
            onClick={() => setExporting(true)}
          >
            Export sheet
          </Button>
        </div>
      </header>
      <div className={styles.bar}>
        <span className={styles.hint} role="status">
          {saveLabels[session.status]}
        </span>
        {(session.status === 'error' || session.status === 'quota') && (
          <Button variant="quiet" onClick={() => void session.flush()}>
            Retry save
          </Button>
        )}
        {session.status === 'conflict' && (
          <Button
            variant="quiet"
            loading={copying}
            onClick={() => {
              setCopying(true);
              void session
                .saveCopy()
                .then((sheet) => navigate('/sheets/' + sheet.sheetId))
                .catch(session.showError)
                .finally(() => setCopying(false));
            }}
          >
            Save edits as copy
          </Button>
        )}
        {doc.sheet.archived && (
          <span className={styles.hint}>Archived sheet</span>
        )}
      </div>
      {session.checkpointFailed && (
        <p role="alert">
          Draft recovery storage is full or unavailable. Leave this sheet open
          until it says your changes are saved.
        </p>
      )}
      {session.error && <p role="alert">{session.error}</p>}
      {calculation.calculating && (
        <p className={styles.visuallyHidden} role="status">
          Calculating formulas…
        </p>
      )}
      {calculation.failed && (
        <p role="alert">
          Formulas couldn’t be calculated. Reload this sheet to try again.
        </p>
      )}
      {find && (
        <form
          className={styles.controls}
          aria-label="Find text in sheet"
          onSubmit={(event) => {
            event.preventDefault();
            nextMatch(1);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') closeFind();
          }}
        >
          <Input
            ref={findInput}
            label="Find cell text"
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setMatch(-1);
            }}
          />
          <Button variant="secondary" disabled={!matches.length} type="submit">
            Next match
          </Button>
          <Button
            variant="quiet"
            disabled={!matches.length}
            onClick={() => nextMatch(-1)}
          >
            Previous match
          </Button>
          <Button variant="quiet" onClick={closeFind}>
            Close find
          </Button>
          <span role="status" className={styles.hint}>
            {matches.length} {matches.length === 1 ? 'match' : 'matches'}
            {match >= 0 && matches[match]
              ? ' · ' +
                columnLetter(matches[match].column) +
                (matches[match].row + 1)
              : ''}
          </span>
        </form>
      )}
      <SheetTools
        session={session}
        selection={{
          anchor: constrain(selection.anchor),
          active: constrain(selection.active),
        }}
        visible={visible}
        filter={allowedFilter}
        onFilter={setFilter}
        sort={allowedSort}
        onSort={setSort}
        grid={grid}
      />
      {allowedFilter && (
        <div className={styles.bar}>
          <p role="status" className={styles.hint}>
            Filter active · {visible.length} of {doc.sheet.rowCount} rows
          </p>
          <Button variant="quiet" onClick={() => setFilter(undefined)}>
            Show all rows
          </Button>
        </div>
      )}
      {allowedSort && (
        <div className={styles.bar}>
          <p className={styles.hint}>Sorted view</p>
          <Button variant="quiet" onClick={() => setSort(undefined)}>
            Show stored order
          </Button>
        </div>
      )}
      <FormulaBar
        session={session}
        point={constrain(selection.active)}
        editor={editor}
        value={calculation.values?.get(
          formulaKey(
            constrain(selection.active).row,
            constrain(selection.active).column,
          ),
        )}
        grid={grid}
        available={!!visible.length}
      />
      <SheetGrid
        session={session}
        selection={{
          anchor: constrain(selection.anchor),
          active: constrain(selection.active),
        }}
        select={setSelection}
        visible={visible}
        grid={grid}
        openFind={() => setFind(true)}
        view={!!(allowedFilter || allowedSort)}
        editor={editor}
        values={calculation.values}
      />
      {details && (
        <SheetDetails session={session} close={() => setDetails(false)} />
      )}
      {exporting && (
        <ExportSheet
          document={doc}
          values={calculation.values}
          close={() => setExporting(false)}
        />
      )}
    </section>
  );
}

export default function SheetScreen() {
  const { sheetId } = useParams();
  const { workspace } = useSettings();
  const location = useLocation();
  const [attempt, setAttempt] = useState(0);
  const read = useCallback(async () => {
    if (!sheetId || attempt < 0) return {};
    const document = await sheetRepository.read(workspace.workspaceId, sheetId);
    if (document) return { document };
    const habitSheet = await planningRepository.habitSheet(
      workspace.workspaceId,
    );
    return {
      habit:
        sheetId === 'table' ||
        habitSheet?.habits.some((item) => item.habitId === sheetId),
    };
  }, [sheetId, workspace.workspaceId, attempt]);
  const result = useLiveData(read);
  if (!result) return <Skeleton label="Opening spreadsheet" />;
  if (result.failed)
    return (
      <Card>
        <EmptyState
          title="This sheet couldn’t open"
          description="Try reading the spreadsheet from this device again."
          action={
            <Button onClick={() => setAttempt(attempt + 1)}>Try again</Button>
          }
        />
      </Card>
    );
  if (result.data?.habit)
    return (
      <Navigate
        replace
        to={'/habits/' + sheetId + location.search + location.hash}
      />
    );
  const document = result.data?.document;
  if (!document || document.sheet.trashedAt)
    return (
      <Card>
        <EmptyState
          title="This sheet is unavailable"
          description="It may be in Trash or in another workspace. Visit Sheets to see what’s available."
          action={<Link to="/sheets/all">Go to Sheets</Link>}
        />
      </Card>
    );
  return <SheetEditor key={document.sheet.sheetId} original={document} />;
}
