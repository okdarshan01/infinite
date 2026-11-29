import { useEffect, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Button } from '../../shared/ui/controls';
import { thumbnail } from './pdf-engine';
import { useObjectUrl } from './use-object-url';
import styles from './reader.module.css';

type OutlineEntry = {
  title: string;
  destination: string | unknown[];
  children: OutlineEntry[];
};

export async function readOutline(
  pdf: PDFDocumentProxy,
): Promise<OutlineEntry[]> {
  const outline = (await pdf.getOutline()) ?? [];
  function internal(entries: typeof outline, depth: number): OutlineEntry[] {
    if (depth > 12) return [];
    return entries.slice(0, 200).flatMap((entry) => {
      const children = internal(entry.items, depth + 1);
      if (!entry.dest || entry.url) return children;
      return [
        {
          title: entry.title || 'Untitled section',
          destination: entry.dest,
          children,
        },
      ];
    });
  }
  return internal(outline, 0);
}

export function OutlinePanel({
  outline,
  jump,
}: {
  outline: OutlineEntry[];
  jump: (entry: OutlineEntry) => void;
}) {
  return (
    <section className={styles.panel} aria-label="Document outline">
      <h3>Contents</h3>
      <OutlineTree entries={outline} jump={jump} />
    </section>
  );
}

function OutlineTree({
  entries,
  jump,
}: {
  entries: OutlineEntry[];
  jump: (entry: OutlineEntry) => void;
}) {
  return (
    <ul className={styles.outline}>
      {entries.map((entry, index) => (
        <li key={index}>
          <Button variant="quiet" onClick={() => jump(entry)}>
            {entry.title}
          </Button>
          {entry.children.length > 0 && (
            <OutlineTree entries={entry.children} jump={jump} />
          )}
        </li>
      ))}
    </ul>
  );
}

const THUMBNAIL_BATCH = 8;

function Preview({
  page,
  blob,
  active,
  jump,
}: {
  page: number;
  blob?: Blob;
  active: boolean;
  jump: () => void;
}) {
  const url = useObjectUrl(blob);
  return (
    <Button
      variant="secondary"
      aria-current={active ? 'page' : undefined}
      onClick={jump}
    >
      {url && <img loading="lazy" src={url} alt="" />}
      <span>Page {page}</span>
    </Button>
  );
}

export function ThumbnailsPanel({
  pdf,
  current,
  jump,
}: {
  pdf: PDFDocumentProxy;
  current: number;
  jump: (page: number) => void;
}) {
  const [first, setFirst] = useState(
    () => Math.floor((current - 1) / THUMBNAIL_BATCH) * THUMBNAIL_BATCH + 1,
  );
  const [previews, setPreviews] = useState<{
    first: number;
    pages: Map<number, Blob>;
  }>();
  const [failed, setFailed] = useState(false);
  const last = Math.min(pdf.numPages, first + THUMBNAIL_BATCH - 1);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      for (let page = first; page <= last; page += 1) {
        const blob = await thumbnail(pdf, page, controller.signal);
        if (controller.signal.aborted) return;
        if (blob)
          setPreviews((current) => ({
            first,
            pages: new Map([
              ...(current?.first === first ? current.pages : []),
              [page, blob],
            ]),
          }));
      }
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [pdf, first, last]);

  return (
    <section className={styles.panel} aria-label="Page thumbnails">
      <h3>Pages</h3>
      <p>
        Pages {first}–{last} of {pdf.numPages}
      </p>
      <div className={styles.actions}>
        <Button
          variant="quiet"
          disabled={first === 1}
          onClick={() => setFirst(first - THUMBNAIL_BATCH)}
        >
          Previous thumbnails
        </Button>
        <Button
          variant="quiet"
          disabled={last === pdf.numPages}
          onClick={() => setFirst(first + THUMBNAIL_BATCH)}
        >
          Next thumbnails
        </Button>
      </div>
      {failed && (
        <p role="status">
          Some previews couldn’t load. You can still jump to those pages.
        </p>
      )}
      <div className={styles.previews}>
        {Array.from({ length: last - first + 1 }, (_, index) => {
          const page = first + index;
          return (
            <Preview
              key={page}
              page={page}
              active={current === page}
              blob={
                previews?.first === first ? previews.pages.get(page) : undefined
              }
              jump={() => jump(page)}
            />
          );
        })}
      </div>
    </section>
  );
}
