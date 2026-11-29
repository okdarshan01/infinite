import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Highlight, HighlightTone, PdfZoom } from '../../db/models';
import { PdfPage } from './pdf-page';
import type { PageSize, SelectionDraft } from './pdf-page';
import type { TextRange } from './pdf-text';
import styles from './reader.module.css';

export type Match = { page: number; range: TextRange };

const gutter = 24;
const separation = 20;

function pageScale(zoom: PdfZoom, size: PageSize, view: PageSize) {
  if (typeof zoom === 'number') return zoom;
  const width = Math.max(0.1, (view.width - gutter) / size.width);
  return Math.min(
    3,
    zoom === 'width'
      ? width
      : Math.max(0.1, Math.min(width, (view.height - gutter) / size.height)),
  );
}

export function VirtualPages({
  pdf,
  page,
  zoom,
  displayedScale,
  firstSize,
  continuous,
  softSurround,
  matches,
  activeMatch,
  activeHighlight,
  textPanel,
  highlights,
  onPage,
  jump,
  save,
}: {
  pdf: PDFDocumentProxy;
  page: number;
  zoom: PdfZoom;
  displayedScale: RefObject<number>;
  firstSize: PageSize;
  continuous: boolean;
  softSurround: boolean;
  matches: Match[];
  activeMatch?: Match;
  activeHighlight?: string;
  textPanel: boolean;
  highlights: Highlight[];
  onPage: (number: number) => void;
  jump: { page: number; key: number };
  save: (draft: SelectionDraft, tone: HighlightTone) => Promise<boolean>;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [textTarget, setTextTarget] = useState<HTMLDivElement | null>(null);
  const [view, setView] = useState<PageSize>({ width: 800, height: 660 });
  const [sizes, setSizes] = useState(new Map<number, PageSize>());
  const measure = useMemo(
    () => (number: number, size: PageSize) =>
      setSizes((known) => {
        const prior = known.get(number);
        return prior?.width === size.width && prior.height === size.height
          ? known
          : new Map(known).set(number, size);
      }),
    [],
  );
  const layout = useMemo(() => {
    let top = gutter / 2;
    const entries = Array.from({ length: pdf.numPages }, (_, index) => {
      const size = sizes.get(index + 1) ?? firstSize;
      const scale = pageScale(zoom, size, view);
      const entry = {
        top,
        height: size.height * scale,
        width: size.width * scale,
        scale,
      };
      top += entry.height + separation;
      return entry;
    });
    const last = entries.at(-1);
    return { entries, height: Math.max(top, (last?.top ?? 0) + view.height) };
  }, [pdf, sizes, firstSize, zoom, view]);
  const lastJump = useRef<
    { key?: number; zoom?: PdfZoom; continuous?: boolean } | undefined
  >(undefined);
  const lastLayout = useRef<typeof layout | undefined>(undefined);
  const scrollFrame = useRef(0);
  const mounted = continuous
    ? [page - 1, page, page + 1].filter(
        (number) => number > 0 && number <= pdf.numPages,
      )
    : [page];

  useLayoutEffect(() => {
    const element = viewport.current!;
    const resize = () => {
      const next = { width: element.clientWidth, height: element.clientHeight };
      setView((before) =>
        next.width === before.width && next.height === before.height
          ? before
          : next,
      );
    };
    const observe = new ResizeObserver(resize);
    resize();
    observe.observe(element);
    return () => {
      observe.disconnect();
      window.cancelAnimationFrame(scrollFrame.current);
    };
  }, []);

  useLayoutEffect(() => {
    const element = viewport.current!;
    const previous = lastJump.current;
    if (
      previous?.key !== jump.key ||
      previous.zoom !== zoom ||
      previous.continuous !== continuous
    ) {
      element.scrollTop = continuous
        ? (layout.entries[jump.page - 1]?.top ?? 0) - gutter / 2
        : 0;
      element.scrollLeft = 0;
      lastJump.current = { key: jump.key, zoom, continuous };
    } else if (continuous && lastLayout.current !== layout) {
      const before = lastLayout.current?.entries[page - 1]?.top;
      if (before !== undefined)
        element.scrollTop += layout.entries[page - 1].top - before;
    }
    lastLayout.current = layout;
    displayedScale.current = layout.entries[page - 1].scale;
  }, [jump, layout, page, zoom, continuous, displayedScale]);

  function trackScroll() {
    if (!continuous || scrollFrame.current) return;
    scrollFrame.current = window.requestAnimationFrame(() => {
      scrollFrame.current = 0;
      const element = viewport.current;
      if (!element) return;
      const nearTop = element.scrollTop + gutter / 2 + 2;
      let low = 0;
      let high = layout.entries.length - 1;
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        if (layout.entries[mid].top <= nearTop) low = mid;
        else high = mid - 1;
      }
      if (low + 1 !== page) onPage(low + 1);
    });
  }

  const contentWidth = Math.max(
    view.width,
    ...mounted.map((number) => layout.entries[number - 1].width + gutter),
  );
  return (
    <div className={styles.pageColumn}>
      <div
        ref={viewport}
        data-pdf-viewport
        data-soft-surround={softSurround || undefined}
        className={styles.viewport}
        onScroll={trackScroll}
        tabIndex={0}
        role="region"
        aria-label="PDF pages"
      >
        <div
          className={styles.pageStack}
          data-continuous={continuous || undefined}
          style={{
            width: contentWidth,
            ...(continuous ? { height: layout.height } : {}),
          }}
        >
          {mounted.map((number) => {
            const current = layout.entries[number - 1];
            return (
              <div
                key={number}
                className={styles.pageSlot}
                style={
                  continuous
                    ? { top: current.top, minHeight: current.height }
                    : undefined
                }
              >
                <PdfPage
                  pdf={pdf}
                  number={number}
                  scale={current.scale}
                  onMeasure={measure}
                  highlights={highlights.filter(
                    (entry) => entry.page === number,
                  )}
                  matches={matches
                    .filter((entry) => entry.page === number)
                    .map((entry) => entry.range)}
                  activeMatch={
                    activeMatch?.page === number ? activeMatch.range : undefined
                  }
                  activeHighlight={activeHighlight}
                  textTarget={number === page ? textTarget : null}
                  useTextPanel={textPanel && number === page}
                  save={save}
                />
              </div>
            );
          })}
        </div>
      </div>
      <div ref={setTextTarget} />
    </div>
  );
}
