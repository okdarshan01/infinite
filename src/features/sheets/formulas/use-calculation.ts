import { useEffect, useMemo, useRef, useState } from 'react';
import { deviceClock } from '../../../shared/lib/local-date';
import { useLocalToday } from '../../../shared/lib/use-local-today';
import type { SheetDocument, SheetRows } from '../sheet-domain';
import type {
  CalculationReply,
  CalculationRequest,
} from './calculation-session';

type Snapshot = {
  columns: SheetDocument['sheet']['columns'];
  height: number;
  rows: SheetRows;
  day: string;
};

function requestFor(
  snapshot: Snapshot,
  previous: Snapshot | undefined,
  sequence: number,
): CalculationRequest {
  const { rows, columns, height, day } = snapshot;
  const reset =
    !previous ||
    height !== previous.height ||
    columns.length !== previous.columns.length ||
    columns.some(
      (column, index) =>
        column.id !== previous.columns[index].id ||
        column.kind !== previous.columns[index].kind,
    );
  const patch: CalculationRequest['rows'] = [];
  if (reset) patch.push(...rows);
  else if (previous.rows !== rows) {
    for (const [row, cells] of rows)
      if (previous.rows.get(row) !== cells) patch.push([row, cells]);
    for (const row of previous.rows.keys())
      if (!rows.has(row)) patch.push([row, null]);
  }
  return {
    reset,
    sequence,
    height,
    columns: columns.map(({ id, kind }) => ({ id, kind })),
    rows: patch,
    refresh: previous?.day !== day,
    instant: deviceClock.now().getTime(),
    zone: deviceClock.timeZone(),
  };
}

export function useCalculation(doc: SheetDocument) {
  const day = useLocalToday();
  const { columns, rowCount: height } = doc.sheet;
  const snapshot = useMemo(
    () => ({ rows: doc.rows, columns, height, day }),
    [doc.rows, columns, height, day],
  );
  const [state, setState] = useState<{
    snapshot: Snapshot;
    reply?: CalculationReply;
  }>();
  const worker = useRef<Worker | null>(null);
  const lastRequest = useRef<
    { snapshot: Snapshot; sequence: number } | undefined
  >(undefined);
  const count = useRef(0);

  useEffect(() => {
    let instance: Worker;
    try {
      instance = new Worker(new URL('./formula-worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      return;
    }
    worker.current = instance;
    instance.onmessage = (event: MessageEvent<CalculationReply>) => {
      const request = lastRequest.current;
      if (request && event.data.sequence === request.sequence)
        setState({ snapshot: request.snapshot, reply: event.data });
    };
    instance.onerror = (event) => {
      event.preventDefault();
      instance.terminate();
      worker.current = null;
      const request = lastRequest.current;
      if (request) setState({ snapshot: request.snapshot });
    };
    return () => {
      instance.terminate();
      worker.current = null;
      lastRequest.current = undefined;
    };
  }, []);

  useEffect(() => {
    const request = requestFor(
      snapshot,
      lastRequest.current?.snapshot,
      ++count.current,
    );
    lastRequest.current = { snapshot, sequence: request.sequence };
    if (worker.current) worker.current.postMessage(request);
    else setState({ snapshot });
  }, [snapshot]);

  if (state?.snapshot !== snapshot)
    return { calculating: true, values: undefined, failed: false };
  return {
    calculating: false,
    values: state.reply?.values,
    failed: !state.reply,
  };
}
