import type {
  Highlight,
  HighlightTone,
  LibraryItem,
  PageRectangle,
  ReadingStatus,
} from '../../db/models';
import { markdownText } from '../notes/note-document';

export const MAX_PDF_BYTES = 50 * 1024 ** 2;
export const MAX_LIBRARY_BYTES = 512 * 1024 ** 2 - 16 * 1024 ** 2;

export const statuses: Record<ReadingStatus, string> = {
  'to-read': 'To read',
  reading: 'Reading',
  finished: 'Finished',
};

export const tones: Record<HighlightTone, string> = {
  sage: 'Sage',
  mist: 'Mist',
  stone: 'Stone',
  sand: 'Sand',
};

export type LibrarySort = 'recent' | 'added' | 'title' | 'progress';
export interface LibraryFilters {
  query?: string;
  status?: ReadingStatus;
  tag?: string;
  sort?: LibrarySort;
}

export function filterLibrary(
  items: readonly LibraryItem[],
  filters: LibraryFilters = {},
) {
  const term = filters.query?.trim().toLocaleLowerCase();
  return items
    .filter(
      (item) =>
        (!term ||
          [item.title, item.author].some((value) =>
            value?.toLocaleLowerCase().includes(term),
          )) &&
        (!filters.status || item.status === filters.status) &&
        (!filters.tag || item.tagIds.includes(filters.tag)),
    )
    .sort((left, right) => {
      const title = () =>
        left.title.localeCompare(right.title) ||
        left.itemId.localeCompare(right.itemId);
      switch (filters.sort) {
        case 'title':
          return title();
        case 'progress':
          return right.progress - left.progress || title();
        case 'added':
          return right.addedAt.localeCompare(left.addedAt) || title();
        default:
          return (
            (right.lastOpenedAt ?? '').localeCompare(left.lastOpenedAt ?? '') ||
            right.addedAt.localeCompare(left.addedAt) ||
            title()
          );
      }
    });
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(1) + ' KiB';
  return (bytes / 1024 ** 2).toFixed(1) + ' MiB';
}

export function readingProgress(page: number, count: number) {
  return Math.min(
    100,
    Math.max(0, Math.round((page / Math.max(1, count)) * 100)),
  );
}

export function normalizeRectangles(
  rects: Iterable<Pick<DOMRectReadOnly, 'left' | 'right' | 'top' | 'bottom'>>,
  page: Pick<DOMRectReadOnly, 'left' | 'top' | 'width' | 'height'>,
): PageRectangle[] {
  if (page.width <= 0 || page.height <= 0) return [];
  const clamp = (value: number) => Math.max(0, Math.min(value, 1));
  return Array.from(rects)
    .flatMap((rect) => {
      const x = clamp((rect.left - page.left) / page.width);
      const y = clamp((rect.top - page.top) / page.height);
      const width = clamp((rect.right - page.left) / page.width) - x;
      const height = clamp((rect.bottom - page.top) / page.height) - y;
      return width > 0 && height > 0 ? [{ x, y, width, height }] : [];
    })
    .slice(0, 1500);
}

export const pdfPagePath = (id: string, page?: number, highlight?: string) => {
  const query = new URLSearchParams();
  if (page) query.set('page', String(page));
  if (highlight) query.set('highlight', highlight);
  return '/library/' + encodeURIComponent(id) + (query.size ? '?' + query : '');
};

export function highlightsMarkdown(
  item: Pick<LibraryItem, 'title' | 'author'>,
  highlights: readonly Highlight[],
) {
  let previousPage: number | undefined;
  const quote = (value: string) =>
    value
      .split(/\r?\n/)
      .map((line) => '> ' + markdownText(line))
      .join('\n');
  const entries = [...highlights].sort(
    (a, b) => a.page - b.page || a.textRange.start - b.textRange.start,
  );
  return (
    [
      '# ' + markdownText(item.title.replace(/\s+/g, ' ')),
      ...(item.author
        ? ['By ' + markdownText(item.author.replace(/\s+/g, ' '))]
        : []),
      ...entries.flatMap((entry) => {
        const header =
          entry.page !== previousPage ? ['## Page ' + entry.page] : [];
        previousPage = entry.page;
        return [
          ...header,
          quote(entry.quote),
          ...(entry.comment ? [quote('Comment: ' + entry.comment)] : []),
        ];
      }),
    ].join('\n\n') + '\n'
  );
}

export function hasErrorName(error: unknown, name: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === name
  );
}

export function libraryError(error: unknown, fallback: string) {
  if (error instanceof LibraryError) return error.message;
  const causes =
    error && typeof error === 'object'
      ? [
          'cause' in error ? error.cause : undefined,
          'inner' in error ? error.inner : undefined,
        ]
      : [];
  if (
    [error, ...causes].some((reason) =>
      hasErrorName(reason, 'QuotaExceededError'),
    )
  ) {
    return 'This browser is low on storage. Remove a PDF or free some space, then try again.';
  }
  return fallback;
}

export class LibraryError extends Error {}
