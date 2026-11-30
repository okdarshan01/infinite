import { useEffect, useRef, useState } from 'react';
import { registerPendingEdits } from '../../app/pending-edits';
import { planningRepository } from '../../db/planning-repository';
import type { HabitLogChange } from '../../db/planning-repository';
import { PlanningError } from '../planning/planning-domain';
import { planningMessage } from '../planning/planning-ui';

type Revision = Awaited<
  ReturnType<typeof planningRepository.updateHabitLogs>
>[number];
type HistoryStep = {
  changes: readonly Pick<HabitLogChange, 'habitId' | 'localDate'>[];
  edits: Revision[];
};
type Status =
  | { kind: 'idle' | 'saving' | 'saved' }
  | { kind: 'failed'; message: string; retry?: () => void };

const limit = 20;

export function useHabitTableEdits(workspaceId: string) {
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [history, setHistory] = useState<{
    undo: HistoryStep[];
    redo: HistoryStep[];
  }>({ undo: [], redo: [] });
  const pending = useRef<Promise<boolean> | undefined>(undefined);
  const busy = status.kind === 'saving';

  useEffect(() => {
    const unregister = registerPendingEdits(
      () => pending.current ?? Promise.resolve(true),
    );
    const warn = (event: BeforeUnloadEvent) => {
      if (!pending.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      unregister();
      window.removeEventListener('beforeunload', warn);
    };
  }, []);

  function fail(reason: unknown, retry?: () => void) {
    setStatus({
      kind: 'failed',
      message: planningMessage(
        reason,
        'Couldn’t save these check-ins. Try again.',
      ),
      retry,
    });
  }

  function save(
    changes: readonly HabitLogChange[],
    onSaved: (edits: Revision[]) => void,
  ) {
    if (pending.current || !changes.length) return;
    setStatus({ kind: 'saving' });
    const operation = planningRepository
      .updateHabitLogs(workspaceId, changes)
      .then(
        (edits) => {
          onSaved(edits);
          setStatus({ kind: 'saved' });
          return true;
        },
        (reason: unknown) => {
          fail(
            reason,
            reason instanceof PlanningError
              ? undefined
              : () => save(changes, onSaved),
          );
          return false;
        },
      )
      .finally(() => {
        pending.current = undefined;
      });
    pending.current = operation;
  }

  function remember(changes: HistoryStep['changes'], edits: Revision[]) {
    setHistory((previous) => ({
      undo: [...previous.undo, { changes, edits }].slice(-limit),
      redo: [],
    }));
    setStatus({ kind: 'saved' });
  }

  function apply(changes: readonly HabitLogChange[]) {
    save(changes, (edits) =>
      remember(
        changes.map(({ habitId, localDate }) => ({ habitId, localDate })),
        edits,
      ),
    );
  }

  function replay(direction: 'undo' | 'redo') {
    const step = history[direction].at(-1);
    if (!step) return;
    const destination = direction === 'undo' ? 'redo' : 'undo';
    const changes = step.changes.map(({ habitId, localDate }, index) => {
      const { previous, saved } = step.edits[index];
      const state = direction === 'undo' ? previous : saved;
      const prior = direction === 'undo' ? saved : previous;
      return {
        habitId,
        localDate,
        state: state?.state,
        note: state?.note,
        expected: prior ?? null,
        restoredAt: state?.checkedAt,
      };
    });
    save(changes, () =>
      setHistory((previous) => ({
        ...previous,
        [direction]: previous[direction].slice(0, -1),
        [destination]: [...previous[destination], step],
      })),
    );
  }

  return {
    apply,
    remember,
    busy,
    status,
    fail,
    canUndo: Boolean(history.undo.length),
    canRedo: Boolean(history.redo.length),
    replay,
    clearStatus: () => setStatus({ kind: 'idle' }),
  };
}
