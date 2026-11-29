import { describe, expect, it } from 'vitest';
import type { Highlight } from '../../db/models';
import {
  highlightsMarkdown,
  MAX_PDF_BYTES,
  normalizeRectangles,
  readingProgress,
} from './library-domain';
import { hashPdf, validatePdf } from './pdf-file';
import { findText, pageText } from './pdf-text';

describe('PDF file validation', () => {
  const synthetic = (text: string, size = text.length) => ({
    size,
    slice: (from: number, to: number) => ({
      text: async () => text.slice(from, to),
    }),
  });
  it('checks bytes before parsing and enforces the PDF size limit', async () => {
    await expect(
      validatePdf(synthetic('%PDF-1.7', MAX_PDF_BYTES)),
    ).resolves.toBeUndefined();
    await expect(
      validatePdf(synthetic('%PDF-1.7', MAX_PDF_BYTES + 1)),
    ).rejects.toThrow('larger than 50 MiB');
    await expect(validatePdf(synthetic('Renamed text'))).rejects.toThrow(
      'does not begin with a PDF header',
    );
    await expect(validatePdf(synthetic('%PDF'))).rejects.toThrow('PDF header');
  });
  it('computes a deterministic SHA-256 over original bytes', async () => {
    const bytes = new Uint8Array([97, 98, 99]);
    await expect(hashPdf(bytes.buffer)).resolves.toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

it('stores identical rectangles at different zoom levels and clips page edges', () => {
  const original = { x: 0.25, y: 0.125, width: 0.5, height: 0.125 };
  for (const zoom of [0.5, 1, 2, 3]) {
    const page = { left: 20, top: 30, width: 400 * zoom, height: 800 * zoom };
    expect(
      normalizeRectangles(
        [
          {
            left: 20 + 100 * zoom,
            top: 30 + 100 * zoom,
            right: 20 + 300 * zoom,
            bottom: 30 + 200 * zoom,
          },
        ],
        page,
      ),
    ).toEqual([original]);
    expect(
      normalizeRectangles(
        [{ left: 0, top: 0, right: 21, bottom: 31 }],
        page,
      )[0],
    ).toMatchObject({ x: 0, y: 0 });
  }
});

it('calculates bounded progress and finds case-insensitive phrases across text runs', () => {
  expect([
    readingProgress(0, 10),
    readingProgress(2, 3),
    readingProgress(6, 4),
  ]).toEqual([0, 67, 100]);
  const base = {
    dir: 'ltr',
    width: 20,
    height: 12,
    transform: [1, 0, 0, 1, 0, 0],
    fontName: 'sample',
  };
  const { text, runs } = pageText({
    items: [
      { ...base, str: 'Study', hasEOL: true },
      { ...base, str: 'notes (A)', hasEOL: false },
    ],
    styles: {},
    lang: null,
  });
  expect(text).toBe('Study\nnotes (A)');
  expect(runs).toEqual([
    { start: 0, end: 5 },
    { start: 6, end: 15 },
  ]);
  expect(findText(text, 'STUDY notes (a)')).toEqual([{ start: 0, end: 15 }]);
  expect(findText(text, '(b)')).toEqual([]);
});

it('exports escaped title and quotes grouped by page, with comments', () => {
  const make = (page: number, quote: string, comment?: string): Highlight => ({
    workspaceId: 'workspace',
    itemId: 'pdf',
    highlightId: String(page),
    page,
    quote,
    comment,
    textRange: { start: 0, end: quote.length },
    tone: 'sage',
    createdAt: '',
    updatedAt: '',
    revision: 0,
  });
  const output = highlightsMarkdown(
    { title: 'Field [notes]', author: 'Sample Press' },
    [make(3, 'Later'), make(1, '<script>\nFirst', 'Revisit')],
  );
  expect(output).toContain('# Field \\[notes\\]\n\nBy Sample Press');
  expect(output).toContain(
    '## Page 1\n\n> \\<script\\>\n> First\n\n> Comment: Revisit\n\n## Page 3',
  );
});
