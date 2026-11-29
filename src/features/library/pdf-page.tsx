import { createPortal } from 'react-dom';
import { TextLayer } from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
import { useEffect, useRef, useState } from 'react';
import type { Highlight, HighlightTone } from '../../db/models';
import { Button, Textarea } from '../../shared/ui/controls';
import { HighlightTools } from './highlights-panel';
import { pageRender } from './pdf-engine';
import {
  anchorRectangles,
  attachTextNodes,
  pageText,
  selectedText,
} from './pdf-text';
import type { TextRange } from './pdf-text';
import styles from './reader.module.css';

export type SelectionDraft = Pick<
  Highlight,
  'page' | 'quote' | 'textRange' | 'rectangles'
>;
export type PageSize = { width: number; height: number };

export function PdfPage({
  pdf,
  number,
  scale,
  onMeasure,
  highlights,
  matches,
  activeMatch,
  activeHighlight,
  useTextPanel,
  textTarget,
  save,
}: {
  pdf: PDFDocumentProxy;
  number: number;
  scale: number;
  onMeasure: (number: number, size: PageSize) => void;
  highlights: readonly Highlight[];
  matches: readonly TextRange[];
  activeMatch?: TextRange;
  activeHighlight?: string;
  useTextPanel: boolean;
  textTarget: HTMLDivElement | null;
  save: (draft: SelectionDraft, tone: HighlightTone) => Promise<boolean>;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const [rendered, setRendered] = useState<{
    size: PageSize;
    scale: number;
    text: string;
    nodes: ReturnType<typeof attachTextNodes>;
  }>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selection, setSelection] = useState<{
    draft: SelectionDraft;
    floating: boolean;
    scale: number;
  }>();
  const [saving, setSaving] = useState(false);
  const ready = rendered?.scale === scale ? rendered : undefined;
  const selected = selection?.scale === scale ? selection : undefined;

  useEffect(() => {
    let canceled = false;
    let page: PDFPageProxy | undefined;
    let renderTask: RenderTask | undefined;
    let textLayer: TextLayer | undefined;
    const output = canvas.current!;
    const text = layer.current!;
    const surface = paper.current!;
    async function run() {
      page = await pdf.getPage(number);
      if (canceled) return;
      const original = page.getViewport({ scale: 1 });
      onMeasure(number, { width: original.width, height: original.height });
      const viewport = page.getViewport({ scale });
      surface.style.inlineSize = viewport.width + 'px';
      surface.style.blockSize = viewport.height + 'px';
      surface.style.setProperty(
        '--total-scale-factor',
        String(viewport.scale * viewport.userUnit),
      );
      renderTask = pageRender(
        page,
        output,
        scale,
        window.devicePixelRatio || 1,
      );
      const render = renderTask.promise;
      // Attach a rejection handler immediately while the text layer is being prepared.
      void render.catch(() => undefined);
      const content = await page.getTextContent({ includeMarkedContent: true });
      if (canceled) return;
      textLayer = new TextLayer({
        textContentSource: content,
        viewport,
        container: text,
      });
      await Promise.all([render, textLayer.render()]);
      if (canceled) return;
      const map = pageText(content);
      setRendered({
        size: { width: viewport.width, height: viewport.height },
        scale,
        text: map.text,
        nodes: attachTextNodes(textLayer.textDivs, map.runs),
      });
    }
    void run().catch(() => {
      if (!canceled) setFailed(true);
    });
    return () => {
      canceled = true;
      renderTask?.cancel();
      textLayer?.cancel();
      text.replaceChildren();
      output.width = output.height = 0;
      page?.cleanup();
    };
  }, [pdf, number, scale, onMeasure, attempt]);

  useEffect(() => {
    if (!ready || (!activeHighlight && !activeMatch)) return;
    const surface = paper.current;
    const viewport = surface?.closest<HTMLElement>('[data-pdf-viewport]');
    const anchor = surface?.querySelector('rect[data-current="true"]');
    if (!viewport || !anchor) return;
    const target = anchor.getBoundingClientRect();
    const visible = viewport.getBoundingClientRect();
    if (target.top < visible.top || target.bottom > visible.bottom) {
      viewport.scrollTop +=
        target.top + target.height / 2 - (visible.top + visible.height / 2);
    }
    if (target.left < visible.left || target.right > visible.right) {
      viewport.scrollLeft +=
        target.left + target.width / 2 - (visible.left + visible.width / 2);
    }
  }, [ready, activeHighlight, activeMatch]);

  function select(range: TextRange, floating: boolean) {
    if (!ready || !paper.current || range.end <= range.start)
      return setSelection(undefined);
    const quote = ready.text.slice(range.start, range.end).trim();
    if (!quote) return setSelection(undefined);
    setSelection({
      scale,
      floating,
      draft: {
        page: number,
        quote,
        textRange: range,
        rectangles: anchorRectangles(ready.nodes, range, paper.current),
      },
    });
  }

  function pointerSelection() {
    const native = window.getSelection();
    if (!layer.current || !native || !ready) return;
    const range = selectedText(ready.nodes, layer.current, native);
    if (range) select(range, true);
  }

  function closeTools() {
    setSelection(undefined);
    if (selected?.floating) window.getSelection()?.removeAllRanges();
  }

  function tools(floating: boolean) {
    if (!selected || selected.floating !== floating || saving) return null;
    return (
      <HighlightTools
        floating={floating}
        anchor={selected.draft.rectangles?.[0]}
        close={closeTools}
        save={(tone) => {
          setSaving(true);
          void save(selected.draft, tone)
            .then((saved) => {
              if (saved) closeTools();
            })
            .finally(() => setSaving(false));
        }}
      />
    );
  }

  const rectangles = (range: TextRange) =>
    ready && paper.current
      ? anchorRectangles(ready.nodes, range, paper.current)
      : [];

  return (
    <section
      className={styles.renderedPage}
      aria-label={'PDF page ' + number}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && selected) closeTools();
      }}
    >
      <div
        className={styles.paper}
        ref={paper}
        data-readable={ready ? number : undefined}
      >
        <canvas ref={canvas} aria-hidden="true" />
        {ready && (
          <svg
            className={styles.marks}
            viewBox="0 0 1 1"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {highlights.map((highlight) =>
              (highlight.rectangles?.length
                ? highlight.rectangles
                : rectangles(highlight.textRange)
              ).map((rect, index) => (
                <rect
                  key={highlight.highlightId + '-' + index}
                  {...rect}
                  data-tone={highlight.tone}
                  data-current={
                    highlight.highlightId === activeHighlight || undefined
                  }
                />
              )),
            )}
            {matches.flatMap((range, index) =>
              rectangles(range).map((rect, rectIndex) => (
                <rect
                  key={'search-' + index + '-' + rectIndex}
                  {...rect}
                  data-search="true"
                  data-current={range === activeMatch || undefined}
                />
              )),
            )}
          </svg>
        )}
        <div
          ref={layer}
          className={styles.textLayer}
          aria-hidden="true"
          onPointerUp={pointerSelection}
          onTouchEnd={() => {
            window.requestAnimationFrame(pointerSelection);
          }}
        />
        {tools(true)}
      </div>
      {failed && (
        <p className={styles.pageState} role="alert">
          This page couldn’t render.{' '}
          <Button
            variant="secondary"
            onClick={() => {
              setFailed(false);
              setAttempt((value) => value + 1);
            }}
          >
            Retry page
          </Button>
        </p>
      )}
      {!ready && !failed && (
        <p className={styles.pageState}>Loading page {number}…</p>
      )}
      {textTarget &&
        ready &&
        !ready.text.trim() &&
        createPortal(
          <p className={styles.pageState}>
            This page has no selectable text. Search and text highlights are
            unavailable on scanned pages.
          </p>,
          textTarget,
        )}
      {textTarget &&
        ready?.text.trim() &&
        useTextPanel &&
        createPortal(
          <div className={styles.pageText}>
            <Textarea
              label={'Page ' + number + ' text'}
              hint="Select a passage, then choose a highlight color."
              value={ready.text}
              rows={6}
              readOnly
              onSelect={(event) =>
                select(
                  {
                    start: event.currentTarget.selectionStart,
                    end: event.currentTarget.selectionEnd,
                  },
                  false,
                )
              }
            />
            {tools(false)}
          </div>,
          textTarget,
        )}
    </section>
  );
}
