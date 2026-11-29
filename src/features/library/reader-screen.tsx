import { TextLayer } from 'pdfjs-dist';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router';
import {
  flushPendingEdits,
  registerPendingEdits,
} from '../../app/pending-edits';
import { useSettings } from '../../app/settings-context';
import type {
  Highlight,
  HighlightTone,
  LibraryItem,
  PdfZoom,
} from '../../db/models';
import { Button, Input } from '../../shared/ui/controls';
import { Card, EmptyState, Skeleton } from '../../shared/ui/surfaces';
import { useToast } from '../../shared/ui/toast';
import { notesRepository } from '../notes/notes-repository';
import { HighlightsPanel, SendToNote } from './highlights-panel';
import { highlightsMarkdown, libraryError } from './library-domain';
import { libraryRepository } from './library-repository';
import { loadPdf, readablePdfError } from './pdf-engine';
import type { PageSize, SelectionDraft } from './pdf-page';
import { findText, pageText } from './pdf-text';
import { OutlinePanel, readOutline, ThumbnailsPanel } from './reader-panels';
import { useLibraryData } from './use-library-data';
import { VirtualPages } from './virtual-pages';
import type { Match } from './virtual-pages';
import styles from './reader.module.css';

type OpenPdf = { pdf: PDFDocumentProxy; firstSize: PageSize };

function OpenReader({
  item,
  page,
  highlight,
}: {
  item: LibraryItem;
  page?: number;
  highlight?: string;
}) {
  const [attempt, setAttempt] = useState(0);
  const [doc, setDoc] = useState<OpenPdf>();
  const [failure, setFailure] = useState('');
  const { workspaceId, blobId } = item;
  useEffect(() => {
    let stopped = false;
    let task: PDFDocumentLoadingTask | undefined;
    async function open() {
      const blob = await libraryRepository.blob(workspaceId, blobId);
      if (!blob) throw new Error('The PDF bytes are missing.');
      const bytes = await blob.arrayBuffer();
      if (stopped) return;
      task = loadPdf(bytes);
      const pdf = await task.promise;
      const first = await pdf.getPage(1);
      const { width, height } = first.getViewport({ scale: 1 });
      if (!stopped) setDoc({ pdf, firstSize: { width, height } });
    }
    void open().catch((reason: unknown) => {
      if (!stopped) setFailure(readablePdfError(reason).message);
    });
    return () => {
      stopped = true;
      void task
        ?.destroy()
        .catch(() => undefined)
        .finally(() => TextLayer.cleanup());
    };
  }, [workspaceId, blobId, attempt]);

  if (!doc)
    return failure ? (
      <Card>
        <EmptyState
          title="This PDF couldn’t open"
          description={failure}
          action={
            <div className={styles.actions}>
              <Link to="/library">Back to Library</Link>
              <Button
                variant="secondary"
                onClick={() => {
                  setFailure('');
                  setAttempt((value) => value + 1);
                }}
              >
                Try again
              </Button>
            </div>
          }
        />
      </Card>
    ) : (
      <Skeleton label="Opening PDF" />
    );
  return (
    <Reader
      item={item}
      document={doc}
      requestedPage={page}
      requestedHighlight={highlight}
    />
  );
}

function Reader({
  item,
  document: { pdf, firstSize },
  requestedPage,
  requestedHighlight,
}: {
  item: LibraryItem;
  document: OpenPdf;
  requestedPage?: number;
  requestedHighlight?: string;
}) {
  const { device } = useSettings();
  const navigate = useNavigate();
  const toast = useToast();
  const clamp = (value: number) =>
    Math.min(pdf.numPages, Math.max(1, Math.trunc(value) || 1));
  const [page, setPage] = useState(() => clamp(requestedPage ?? item.lastPage));
  const [jump, setJump] = useState({ page, key: 0 });
  const [jumpField, setJumpField] = useState(String(page));
  const displayedScale = useRef(1);
  const [zoom, setZoom] = useState<PdfZoom>(item.lastZoom);
  const [softSurround, setSoftSurround] = useState(
    device.pdfSoftSurround ?? false,
  );
  const [continuous, setContinuous] = useState(device.pdfContinuous ?? false);
  const [textPanel, setTextPanel] = useState(false);
  const [panel, setPanel] = useState<'highlights' | 'outline' | 'thumbnails'>();
  const [outline, setOutline] = useState<
    Awaited<ReturnType<typeof readOutline>>
  >([]);
  const [highlight, setHighlight] = useState(requestedHighlight);
  const [sendEntries, setSendEntries] = useState<Highlight[]>();
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [queryRun, setQueryRun] = useState('');
  const [searchResult, setSearchResult] = useState<{
    query: string;
    entries: Match[];
    text: boolean;
    error?: boolean;
  }>();
  const [activeIndex, setActiveIndex] = useState(0);
  const searchField = useRef<HTMLInputElement>(null);
  const searchToggle = useRef<HTMLButtonElement>(null);
  const latestProgress = useRef<Promise<boolean>>(Promise.resolve(true));
  const [progressStatus, setProgressStatus] = useState<
    'saving' | 'saved' | 'failed'
  >('saving');
  const { workspaceId, itemId } = item;
  const read = useCallback(
    () => libraryRepository.highlights(workspaceId, itemId),
    [workspaceId, itemId],
  );
  const highlightData = useLibraryData(read);
  const noteReader = useCallback(
    () =>
      sendEntries ? notesRepository.all(workspaceId) : Promise.resolve([]),
    [sendEntries, workspaceId],
  );
  const noteData = useLibraryData(noteReader);
  const highlights = highlightData?.data ?? [];
  const currentSearch =
    searchResult?.query === queryRun ? searchResult : undefined;
  const matches = currentSearch?.entries ?? [];
  const activeMatch = matches[activeIndex];
  const scaleLabel =
    typeof zoom === 'number'
      ? Math.round(zoom * 100) + '%'
      : zoom === 'width'
        ? 'Fit width'
        : 'Fit page';

  useEffect(() => {
    let current = true;
    void readOutline(pdf).then(
      (entries) => {
        if (current) setOutline(entries);
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [pdf]);

  useEffect(() => {
    const unregister = registerPendingEdits(() => latestProgress.current);
    return () => {
      unregister();
    };
  }, []);

  useEffect(() => {
    setProgressStatus('saving');
    const write = libraryRepository
      .updateProgress(workspaceId, itemId, page, zoom)
      .then(
        () => {
          if (latestProgress.current === write) setProgressStatus('saved');
          return true;
        },
        () => {
          if (latestProgress.current === write) setProgressStatus('failed');
          return false;
        },
      );
    latestProgress.current = write;
  }, [workspaceId, itemId, page, zoom]);

  useEffect(() => {
    if (!queryRun) return;
    const controller = new AbortController();
    async function scan() {
      const entries: Match[] = [];
      let text = false;
      for (let number = 1; number <= pdf.numPages; number += 1) {
        if (controller.signal.aborted) return;
        const candidate = await pdf.getPage(number);
        if (controller.signal.aborted) return;
        const content = await candidate.getTextContent();
        const { text: body } = pageText(content);
        text ||= Boolean(body.trim());
        entries.push(
          ...findText(body, queryRun).map((range) => ({ page: number, range })),
        );
        if (entries.length >= 1000) break;
      }
      if (controller.signal.aborted) return;
      setSearchResult({
        query: queryRun,
        entries: entries.slice(0, 1000),
        text,
      });
      if (entries[0]) {
        const number = entries[0].page;
        setPage(number);
        setJumpField(String(number));
        setJump((prior) => ({ page: number, key: prior.key + 1 }));
      }
    }
    void scan().catch(() => {
      if (!controller.signal.aborted)
        setSearchResult({
          query: queryRun,
          entries: [],
          text: false,
          error: true,
        });
    });
    return () => controller.abort();
  }, [pdf, queryRun]);

  function go(value: number, source?: string) {
    const next = clamp(value);
    setHighlight(source);
    setPage(next);
    setJumpField(String(next));
    setJump((prior) => ({ page: next, key: prior.key + 1 }));
    if (next !== page) setProgressStatus('saving');
  }

  function changeZoom(value: PdfZoom) {
    if (value === zoom) return;
    setProgressStatus('saving');
    setZoom(value);
    go(page, highlight);
  }

  function zoomBy(amount: number) {
    changeZoom(
      Math.min(
        3,
        Math.max(
          0.1,
          Math.round((displayedScale.current + amount) * 100) / 100,
        ),
      ),
    );
  }

  function showSearch() {
    setSearchOpen(true);
    window.requestAnimationFrame(() => searchField.current?.focus());
  }

  function closeSearch() {
    setSearchOpen(false);
    setQueryRun('');
    searchToggle.current?.focus();
  }

  function changeMatch(offset: number) {
    if (!matches.length) return;
    const index = (activeIndex + offset + matches.length) % matches.length;
    setActiveIndex(index);
    go(matches[index].page);
  }

  function startSearch(event: FormEvent) {
    event.preventDefault();
    if (query.trim() === queryRun) {
      if (activeMatch) go(activeMatch.page);
      return;
    }
    setActiveIndex(0);
    setQueryRun(query.trim());
  }

  async function save(draft: SelectionDraft, tone: HighlightTone) {
    try {
      const entry = await libraryRepository.addHighlight(workspaceId, itemId, {
        ...draft,
        tone,
      });
      setHighlight(entry.highlightId);
      toast({ kind: 'success', message: 'Highlight saved.' });
      return true;
    } catch (reason) {
      toast({
        kind: 'error',
        message: libraryError(
          reason,
          'This highlight couldn’t be saved. Try again.',
        ),
      });
      return false;
    }
  }

  async function update(
    id: string,
    patch: Partial<Pick<Highlight, 'comment' | 'tone'>>,
  ) {
    try {
      await libraryRepository.updateHighlight(workspaceId, id, patch);
      return true;
    } catch (reason) {
      toast({
        kind: 'error',
        message: libraryError(reason, 'This highlight couldn’t be updated.'),
      });
      return false;
    }
  }

  async function remove(id: string) {
    try {
      const deleted = await libraryRepository.deleteHighlight(workspaceId, id);
      if (highlight === id) setHighlight(undefined);
      toast({
        message: 'Highlight removed.',
        action: {
          label: 'Undo',
          run: () => {
            void libraryRepository.restoreHighlight(deleted).then(
              () => toast({ kind: 'success', message: 'Highlight restored.' }),
              (reason: unknown) =>
                toast({
                  kind: 'error',
                  message: libraryError(
                    reason,
                    'This highlight couldn’t be restored.',
                  ),
                }),
            );
          },
        },
      });
    } catch (reason) {
      toast({
        kind: 'error',
        message: libraryError(reason, 'This highlight couldn’t be removed.'),
      });
    }
  }

  function exportHighlights() {
    const url = URL.createObjectURL(
      new Blob([highlightsMarkdown(item, highlights)], {
        type: 'text/markdown;charset=utf-8',
      }),
    );
    const anchor = window.document.createElement('a');
    anchor.href = url;
    anchor.download =
      (item.title.replace(/[\\/:*?"<>|]/g, '-').slice(0, 90) || 'reading') +
      '-highlights.md';
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function chooseNotes(entries: Highlight[]) {
    try {
      const note = await libraryRepository.linkedNote(workspaceId, entries);
      if (note) void navigate('/notes/' + note.noteId);
      else setSendEntries(entries);
    } catch (reason) {
      toast({
        kind: 'error',
        message: libraryError(reason, 'Notes couldn’t open. Try again.'),
      });
    }
  }

  function togglePanel(next: typeof panel) {
    setPanel((current) => (current === next ? undefined : next));
  }

  return (
    <div
      className={styles.reader}
      onKeyDown={(event) => {
        if (
          (event.ctrlKey || event.metaKey) &&
          event.key.toLowerCase() === 'f'
        ) {
          event.preventDefault();
          showSearch();
          return;
        }
        if (
          (event.target instanceof HTMLElement &&
            event.target.closest('input, textarea, select, button, a')) ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey
        )
          return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          go(page + (event.key === 'ArrowLeft' ? -1 : 1));
        } else if (
          event.key === '+' ||
          event.key === '=' ||
          event.key === '-'
        ) {
          event.preventDefault();
          zoomBy(event.key === '-' ? -0.2 : 0.2);
        }
      }}
    >
      <header className={styles.header}>
        <Link to="/library">Back to Library</Link>
        <h2>{item.title}</h2>
        {item.author && <p>{item.author}</p>}
        <div className={styles.actions} role="group" aria-label="PDF controls">
          <Button
            variant="secondary"
            disabled={page === 1}
            onClick={() => go(page - 1)}
          >
            Previous page
          </Button>
          <form
            className={styles.jump}
            onSubmit={(event) => {
              event.preventDefault();
              go(Number(jumpField));
            }}
          >
            <Input
              label="Page"
              type="number"
              min={1}
              max={pdf.numPages}
              value={jumpField}
              onChange={(event) => setJumpField(event.target.value)}
              required
            />
            <Button variant="quiet" type="submit">
              Go
            </Button>
            <span>of {pdf.numPages}</span>
          </form>
          <Button
            variant="secondary"
            disabled={page === pdf.numPages}
            onClick={() => go(page + 1)}
          >
            Next page
          </Button>
          <Button
            variant="quiet"
            disabled={zoom === 0.1}
            onClick={() => zoomBy(-0.2)}
          >
            Zoom out
          </Button>
          <span className={styles.zoomLabel} aria-label="Current zoom">
            {scaleLabel}
          </span>
          <Button
            variant="quiet"
            disabled={zoom === 3}
            onClick={() => zoomBy(0.2)}
          >
            Zoom in
          </Button>
          <Button
            variant="quiet"
            aria-pressed={zoom === 'width'}
            onClick={() => changeZoom('width')}
          >
            Fit width
          </Button>
          <Button
            variant="quiet"
            aria-pressed={zoom === 'page'}
            onClick={() => changeZoom('page')}
          >
            Fit page
          </Button>
          <Button
            variant="quiet"
            aria-pressed={continuous}
            onClick={() => {
              setContinuous(!continuous);
              setJump((prior) => ({ page, key: prior.key + 1 }));
              void libraryRepository
                .setDevice({ pdfContinuous: !continuous })
                .catch(() =>
                  toast({
                    kind: 'error',
                    message: 'Your scrolling preference couldn’t be saved.',
                  }),
                );
            }}
          >
            Continuous scroll
          </Button>
          <Button
            variant="quiet"
            aria-pressed={softSurround}
            title="Soften the area around the page while keeping its original colors"
            onClick={() => {
              const pdfSoftSurround = !softSurround;
              setSoftSurround(pdfSoftSurround);
              void libraryRepository.setDevice({ pdfSoftSurround }).catch(() =>
                toast({
                  kind: 'error',
                  message:
                    'Your reading surround preference couldn’t be saved.',
                }),
              );
            }}
          >
            Soft surround
          </Button>
        </div>
        <div className={styles.actions} role="group" aria-label="Reading tools">
          <Button
            ref={searchToggle}
            variant="secondary"
            aria-expanded={searchOpen}
            onClick={() => {
              if (searchOpen) closeSearch();
              else showSearch();
            }}
          >
            Find in PDF
          </Button>
          <Button
            variant="quiet"
            aria-pressed={textPanel}
            onClick={() => setTextPanel(!textPanel)}
          >
            Page text
          </Button>
          <Button
            variant="quiet"
            aria-pressed={panel === 'thumbnails'}
            onClick={() => togglePanel('thumbnails')}
          >
            Thumbnails
          </Button>
          {outline.length > 0 && (
            <Button
              variant="quiet"
              aria-pressed={panel === 'outline'}
              onClick={() => togglePanel('outline')}
            >
              Contents
            </Button>
          )}
          <Button
            variant="quiet"
            aria-pressed={panel === 'highlights'}
            onClick={() => togglePanel('highlights')}
          >
            Highlights
            {highlights.length > 0 ? ' (' + highlights.length + ')' : ''}
          </Button>
          <span className={styles.progress} role="status">
            {progressStatus === 'saved'
              ? 'Reading position saved'
              : progressStatus === 'saving'
                ? 'Saving reading position…'
                : 'Reading position couldn’t be saved'}
          </span>
        </div>
        {searchOpen && (
          <form
            className={styles.search}
            onSubmit={startSearch}
            onKeyDown={(event) => {
              if (event.key === 'Escape') closeSearch();
            }}
          >
            <Input
              ref={searchField}
              label="Search PDF text"
              type="search"
              maxLength={200}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <Button type="submit" variant="secondary" disabled={!query.trim()}>
              Find matches
            </Button>
            <Button
              variant="quiet"
              disabled={!matches.length}
              onClick={() => changeMatch(-1)}
            >
              Previous match
            </Button>
            <Button
              variant="quiet"
              disabled={!matches.length}
              onClick={() => changeMatch(1)}
            >
              Next match
            </Button>
            <Button variant="quiet" onClick={closeSearch}>
              Close search
            </Button>
            {queryRun && (
              <span role="status">
                {!currentSearch ? (
                  'Searching…'
                ) : currentSearch.error ? (
                  'Some pages couldn’t be searched.'
                ) : !currentSearch.text ? (
                  'This PDF has no selectable text to search.'
                ) : matches.length ? (
                  <Button
                    variant="quiet"
                    onClick={() => activeMatch && go(activeMatch.page)}
                  >
                    Match {activeIndex + 1} of {matches.length} · Page{' '}
                    {activeMatch?.page}
                  </Button>
                ) : (
                  'No matches found.'
                )}
              </span>
            )}
          </form>
        )}
      </header>
      <div className={styles.workArea} data-panel={panel || undefined}>
        <VirtualPages
          pdf={pdf}
          page={page}
          zoom={zoom}
          displayedScale={displayedScale}
          firstSize={firstSize}
          continuous={continuous}
          softSurround={softSurround}
          matches={matches}
          activeMatch={activeMatch}
          activeHighlight={highlight}
          textPanel={textPanel}
          highlights={highlights}
          jump={jump}
          save={save}
          onPage={(number) => {
            setProgressStatus('saving');
            setPage(number);
            setJumpField(String(number));
          }}
        />
        {panel === 'highlights' &&
          (highlightData?.failed ? (
            <p role="alert">Saved highlights couldn’t be loaded.</p>
          ) : (
            <HighlightsPanel
              highlights={highlights}
              current={highlight}
              jump={(entry) => go(entry.page, entry.highlightId)}
              update={update}
              remove={(id) => void remove(id)}
              send={(entries) => void chooseNotes(entries)}
              download={exportHighlights}
            />
          ))}
        {panel === 'outline' && (
          <OutlinePanel
            outline={outline}
            jump={(entry) => {
              void (async () => {
                const destination =
                  typeof entry.destination === 'string'
                    ? await pdf.getDestination(entry.destination)
                    : entry.destination;
                const target = destination?.[0];
                if (typeof target === 'number') go(target + 1);
                else if (
                  target &&
                  typeof target === 'object' &&
                  'num' in target &&
                  'gen' in target &&
                  typeof target.num === 'number' &&
                  typeof target.gen === 'number'
                )
                  go(
                    (await pdf.getPageIndex({
                      num: target.num,
                      gen: target.gen,
                    })) + 1,
                  );
                else throw new Error('Missing internal destination');
              })().catch(() =>
                toast({
                  kind: 'error',
                  message: 'This section’s page couldn’t be found.',
                }),
              );
            }}
          />
        )}
        {panel === 'thumbnails' && (
          <ThumbnailsPanel pdf={pdf} current={page} jump={go} />
        )}
      </div>
      {sendEntries && (
        <SendToNote
          count={sendEntries.length}
          notes={noteData?.data ?? []}
          defaultTitle={item.title + ' · Reading notes'}
          onClose={() => setSendEntries(undefined)}
          send={async (target) => {
            if (!(await flushPendingEdits()))
              throw new Error('Pending changes could not be saved');
            const note = await libraryRepository.sendToNote(
              workspaceId,
              sendEntries.map(({ highlightId }) => highlightId),
              target,
            );
            toast({
              kind: 'success',
              message: 'Highlight added to your note.',
            });
            void navigate('/notes/' + note.noteId);
          }}
        />
      )}
    </div>
  );
}

export default function ReaderScreen() {
  const {
    workspace: { workspaceId },
  } = useSettings();
  const { itemId = '' } = useParams();
  const [query] = useSearchParams();
  const location = useLocation();
  const read = useCallback(
    () => libraryRepository.get(workspaceId, itemId),
    [workspaceId, itemId],
  );
  const result = useLibraryData(read);
  if (!result) return <Skeleton label="Finding your PDF" />;
  if (!result.data)
    return (
      <Card>
        <EmptyState
          title={
            result.failed
              ? 'Your Library couldn’t open'
              : 'This PDF is unavailable'
          }
          description={
            result.failed
              ? 'Check that this browser can access Infinite’s site data.'
              : 'The PDF may have been removed from this device.'
          }
          action={<Link to="/library">Back to Library</Link>}
        />
      </Card>
    );
  const page = Number(query.get('page'));
  return (
    <OpenReader
      key={location.key + itemId}
      item={result.data}
      page={Number.isSafeInteger(page) && page > 0 ? page : undefined}
      highlight={query.get('highlight') ?? undefined}
    />
  );
}
