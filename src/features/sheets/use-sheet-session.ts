import { useEffect, useRef, useState } from 'react';
import { registerPendingEdits } from '../../app/pending-edits';
import { tabDraftPrefix } from '../../db/workspace-identifiers';
import { preserveLiteralCells } from '../../db/models';
import type { Spreadsheet, SpreadsheetRow } from '../../db/models';
import { SheetConflict, SheetError } from './sheet-domain';
import type { SheetDocument } from './sheet-domain';
import { changedRows, sheetRepository } from './sheet-repository';

type Draft = {
  version?: 9;
  revision: number;
  sheet: Spreadsheet;
  rows: [number, SpreadsheetRow['cells'] | null][];
};
type Status = 'saved' | 'pending' | 'saving' | 'error' | 'quota' | 'conflict';
const historyLimit = 30;

function restore(key: string, original: SheetDocument) {
  try {
    const value = sessionStorage.getItem(key);
    if (!value) return;
    const draft = JSON.parse(value) as Draft;
    const rows = new Map(original.rows);
    for (const [row, values] of draft.rows) {
      if (values)
        rows.set(
          row,
          draft.version === 9 ? values : preserveLiteralCells(values),
        );
      else rows.delete(row);
    }
    return {
      conflict: draft.revision !== original.sheet.revision,
      doc: { sheet: draft.sheet, rows },
    };
  } catch {
    return;
  }
}

export function useSheetSession(original: SheetDocument) {
  const key =
    tabDraftPrefix +
    'sheet:' +
    original.sheet.workspaceId +
    ':' +
    original.sheet.sheetId;
  const [initial] = useState(() => restore(key, original));
  const [doc, setDoc] = useState(initial?.doc ?? original);
  const [status, setStatus] = useState<Status>(
    initial?.conflict ? 'conflict' : initial ? 'pending' : 'saved',
  );
  const [checkpointFailed, setCheckpointFailed] = useState(false);
  const checkpointUnavailable = useRef(false);
  const [error, setError] = useState('');
  const base = useRef(original);
  const current = useRef(doc);
  const preview = useRef<SheetDocument | null>(null);
  const latestStatus = useRef(status);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const history = useRef<{ past: SheetDocument[]; future: SheetDocument[] }>({
    past: [],
    future: [],
  });

  useEffect(() => {
    if (original.sheet.revision <= base.current.sheet.revision) return;
    if (inFlight.current) return;
    if (base.current !== current.current || preview.current) {
      latestStatus.current = 'conflict';
      setStatus('conflict');
      return;
    }
    base.current = original;
    current.current = original;
    history.current = { past: [], future: [] };
    setDoc(original);
  }, [original]);

  function mark(next: Status) {
    latestStatus.current = next;
    setStatus(next);
  }

  function checkpoint(next: SheetDocument) {
    const before = base.current;
    try {
      if (next === before) sessionStorage.removeItem(key);
      else {
        const rows = changedRows(before.rows, next.rows).map(
          (row): Draft['rows'][number] => [row, next.rows.get(row) ?? null],
        );
        sessionStorage.setItem(
          key,
          JSON.stringify({
            version: 9,
            revision: before.sheet.revision,
            sheet: next.sheet,
            rows,
          } satisfies Draft),
        );
      }
      checkpointUnavailable.current = false;
      setCheckpointFailed(false);
    } catch {
      checkpointUnavailable.current = true;
      setCheckpointFailed(true);
    }
  }

  function publish(next: SheetDocument) {
    current.current = next;
    setDoc(next);
    if (latestStatus.current !== 'conflict') mark('pending');
    checkpoint(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 350);
  }

  function apply(change: (current: SheetDocument) => SheetDocument) {
    try {
      const previous = current.current;
      const next = change(previous);
      if (next === previous) return;
      history.current.past = [
        ...history.current.past.slice(1 - historyLimit),
        previous,
      ];
      history.current.future = [];
      preview.current = null;
      setError('');
      publish(next);
    } catch (reason) {
      showError(reason);
    }
  }

  function changePreview(next: SheetDocument | null) {
    preview.current = next;
    checkpoint(next ?? current.current);
  }

  function commitPreview() {
    if (preview.current) apply(() => preview.current!);
  }

  function travel(direction: 'undo' | 'redo') {
    const source =
      direction === 'undo' ? history.current.past : history.current.future;
    const destination =
      direction === 'undo' ? history.current.future : history.current.past;
    const next = source.pop();
    if (!next) return;
    destination.push(current.current);
    publish(next);
  }

  function flush(): Promise<boolean> {
    clearTimeout(timer.current);
    if (inFlight.current)
      return inFlight.current.then((success) => (success ? flush() : false));
    if (latestStatus.current === 'conflict') return Promise.resolve(false);
    const before = base.current;
    const next = current.current;
    if (before === next) return Promise.resolve(true);
    mark('saving');
    const task = sheetRepository
      .save(before, next)
      .then((saved) => {
        base.current = saved;
        if (current.current === next) {
          current.current = saved;
          setDoc(saved);
          mark('saved');
        } else mark('pending');
        checkpoint(preview.current ?? current.current);
        return true;
      })
      .catch((reason: unknown) => {
        mark(
          reason instanceof SheetConflict
            ? 'conflict'
            : reason instanceof Error && reason.name === 'QuotaExceededError'
              ? 'quota'
              : 'error',
        );
        return false;
      })
      .finally(() => {
        inFlight.current = null;
      });
    inFlight.current = task;
    return task;
  }

  // The callbacks read current edits from refs, including when this editor has just unmounted.
  const actions = useRef({ commitPreview, flush });
  useEffect(() => {
    actions.current = { commitPreview, flush };
  });
  useEffect(() => {
    const finish = () => {
      actions.current.commitPreview();
      return actions.current.flush();
    };
    const onHide = () => {
      void finish();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') onHide();
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (base.current === current.current && !preview.current) return;
      // The session draft already covers reload. This warns on closing the tab.
      if (
        latestStatus.current === 'conflict' ||
        latestStatus.current === 'quota' ||
        checkpointUnavailable.current
      )
        event.preventDefault();
    };
    const unregister = registerPendingEdits(finish);
    window.addEventListener('pagehide', onHide);
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('visibilitychange', onVisibility);
    void actions.current.flush();
    return () => {
      unregister();
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('visibilitychange', onVisibility);
      void finish();
    };
  }, []);

  function showError(reason: unknown) {
    setError(
      reason instanceof SheetError
        ? reason.message
        : 'This change couldn’t be made. Try again.',
    );
  }

  async function saveCopy() {
    const local = current.current;
    const saved = await sheetRepository.create(
      local.sheet.workspaceId,
      local.sheet.title.slice(0, 109) + ' local copy',
      local,
    );
    try {
      sessionStorage.removeItem(key);
    } catch {
      /* Storage may be unavailable. */
    }
    // The draft is now durable on the copy. Prevent unmount from writing it over the original.
    preview.current = null;
    current.current = base.current;
    return saved;
  }

  return {
    doc,
    status,
    checkpointFailed,
    error,
    apply,
    showError,
    flush,
    changePreview,
    commitPreview,
    travel,
    saveCopy,
    canUndo: history.current.past.length > 0,
    canRedo: history.current.future.length > 0,
  };
}
