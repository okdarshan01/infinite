import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Button } from '../../shared/ui/controls';
import { DuplicatePdf, libraryRepository } from './library-repository';
import type { PreparedPdf } from './library-repository';
import { libraryError, pdfPagePath } from './library-domain';
import { takeLibraryFiles } from './library-upload-request';
import type { LibraryItem } from '../../db/models';
import styles from './library.module.css';

type ImportState =
  | { kind: 'waiting' }
  | { kind: 'working'; percent: number }
  | { kind: 'duplicate'; item: LibraryItem; add: () => void }
  | { kind: 'success'; item: LibraryItem }
  | { kind: 'error'; message: string }
  | { kind: 'canceled' };

interface ImportJob {
  id: string;
  name: string;
  state: ImportState;
  controller: AbortController;
}

export function LibraryImport({
  workspaceId,
  requestKey,
  persistenceRequested = false,
}: {
  workspaceId: string;
  requestKey: string;
  persistenceRequested?: boolean;
}) {
  const [jobs, setJobs] = useState<ImportJob[]>([]);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const queue = useRef<
    { job: ImportJob; file: File; allowDuplicate?: boolean }[]
  >([]);
  const controllers = useRef(new Set<AbortController>());
  const running = useRef(false);
  const active = useRef(true);
  const dragDepth = useRef(0);

  useEffect(() => {
    active.current = true;
    const operations = controllers.current;
    return () => {
      active.current = false;
      for (const controller of operations) controller.abort();
      queue.current = [];
    };
  }, []);

  function update(job: ImportJob, state: ImportState) {
    if (active.current)
      setJobs((current) =>
        current.map((entry) =>
          entry.id === job.id ? { ...entry, state } : entry,
        ),
      );
  }

  async function drain() {
    if (running.current) return;
    running.current = true;
    try {
      while (queue.current.length) {
        const entry = queue.current.shift();
        if (entry) await upload(entry.job, entry.file, entry.allowDuplicate);
      }
    } finally {
      running.current = false;
    }
  }

  async function upload(job: ImportJob, file: File, allowDuplicate = false) {
    const signal = job.controller.signal;
    let awaitingChoice = false;
    try {
      signal.throwIfAborted();
      update(job, { kind: 'working', percent: 5 });
      const { preparePdf } = await import('./pdf-engine');
      const pdf: PreparedPdf = await preparePdf(
        file,
        signal,
        (percent) => update(job, { kind: 'working', percent }),
        async (hash) => {
          if (allowDuplicate) return;
          const existing = await libraryRepository.findDuplicate(
            workspaceId,
            hash,
          );
          if (existing) throw new DuplicatePdf(existing);
        },
      );
      const item = await libraryRepository.add(workspaceId, pdf, {
        signal,
        allowDuplicate,
      });
      update(job, { kind: 'success', item });
      if (!persistenceRequested) void requestPersistence();
    } catch (error) {
      if (!signal.aborted && error instanceof DuplicatePdf) {
        awaitingChoice = true;
        update(job, {
          kind: 'duplicate',
          item: error.item,
          add: () => {
            update(job, { kind: 'waiting' });
            queue.current.push({ job, file, allowDuplicate: true });
            void drain();
          },
        });
      } else {
        update(
          job,
          signal.aborted
            ? { kind: 'canceled' }
            : {
                kind: 'error',
                message: libraryError(
                  error,
                  'This PDF couldn’t be saved. Try again or choose another file.',
                ),
              },
        );
      }
    } finally {
      if (!awaitingChoice) controllers.current.delete(job.controller);
    }
  }

  function add(files: readonly File[]) {
    if (!files.length) return;
    const entries = files.map((file) => {
      const job: ImportJob = {
        id: crypto.randomUUID(),
        name: file.name,
        controller: new AbortController(),
        state: { kind: 'waiting' },
      };
      controllers.current.add(job.controller);
      return { job, file };
    });
    queue.current.push(...entries);
    setJobs((current) => [...current, ...entries.map(({ job }) => job)]);
    void drain();
  }

  useEffect(() => {
    const consume = window.setTimeout(() => add(takeLibraryFiles()), 0);
    return () => window.clearTimeout(consume);
    // Consume the palette's pending File objects once per navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  return (
    <section
      aria-label="Import PDFs"
      className={styles.import}
      data-dragging={dragging || undefined}
      onDragEnter={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        add(Array.from(event.dataTransfer.files));
      }}
    >
      <div className={styles.importAction}>
        <div>
          <h2>Add to your Library</h2>
          <p>Choose or drop PDFs up to 50 MiB each.</p>
        </div>
        <Button onClick={() => picker.current?.click()}>Add PDF</Button>
        <input
          ref={picker}
          hidden
          type="file"
          aria-label="Choose PDFs"
          accept=".pdf,application/pdf"
          multiple
          onChange={(event) => {
            add(Array.from(event.currentTarget.files ?? []));
            event.currentTarget.value = '';
          }}
        />
      </div>
      {jobs.length > 0 && (
        <ul className={styles.jobs} aria-label="PDF imports">
          {jobs.map(({ id, name, state, controller }) => (
            <li key={id}>
              <strong>{name}</strong>
              {state.kind === 'working' && (
                <progress
                  value={state.percent}
                  max={100}
                  aria-label={'Importing ' + name}
                />
              )}
              {state.kind === 'waiting' && <span>Waiting to import</span>}
              {state.kind === 'duplicate' && (
                <>
                  <p role="status">This PDF is already in your Library.</p>
                  <div className={styles.actions}>
                    <Link to={pdfPagePath(state.item.itemId)}>
                      Open existing
                    </Link>
                    <Button variant="secondary" onClick={state.add}>
                      Add anyway
                    </Button>
                  </div>
                </>
              )}
              {state.kind === 'success' && (
                <span role="status">Added to Library</span>
              )}
              {state.kind === 'canceled' && (
                <span role="status">Import canceled</span>
              )}
              {state.kind === 'error' && (
                <p className={styles.error} role="alert">
                  {state.message}
                </p>
              )}
              {['waiting', 'working', 'duplicate'].includes(state.kind) ? (
                <Button
                  variant="quiet"
                  aria-label={'Cancel import of ' + name}
                  onClick={() => {
                    controller.abort();
                    controllers.current.delete(controller);
                    update(
                      { id, name, state, controller },
                      { kind: 'canceled' },
                    );
                  }}
                >
                  Cancel
                </Button>
              ) : (
                <Button
                  variant="quiet"
                  aria-label={'Dismiss import status for ' + name}
                  onClick={() =>
                    setJobs((current) =>
                      current.filter((entry) => entry.id !== id),
                    )
                  }
                >
                  Dismiss
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

let storageRequest: Promise<unknown> | undefined;

async function requestPersistence() {
  storageRequest ??= (async () => {
    let granted = false;
    try {
      granted = (await navigator.storage?.persist?.()) ?? false;
    } catch {
      // Private and restricted browsers can reject the request.
    }
    await libraryRepository.setDevice({
      libraryPersistence: granted ? 'granted' : 'unavailable',
    });
  })().catch(() => {
    storageRequest = undefined;
  });
  await storageRequest;
}
