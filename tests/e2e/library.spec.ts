import AxeBuilder from '@axe-core/playwright';
import { expect, test as base } from '@playwright/test';
import type { Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import {
  corruptedPdf,
  renamedPdf,
  syntheticPdf,
} from '../fixtures/synthetic-pdf';

const test = base.extend<{ diagnostics: void }>({
  diagnostics: [
    async ({ page, baseURL }, use) => {
      const problems: string[] = [];
      const origin = new URL(baseURL!).origin;
      page.on('console', (message) => {
        if (message.type() === 'error' || message.type() === 'warning')
          problems.push(message.text());
      });
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('request', (request) => {
        const url = new URL(request.url());
        if (/^https?:$/.test(url.protocol) && url.origin !== origin)
          problems.push('External request: ' + url.href);
      });
      await use();
      expect(
        problems,
        'Browser warnings, errors, and off-origin requests',
      ).toEqual([]);
    },
    { auto: true },
  ],
});

const title = 'Synthetic field guide';
const pdfPicker = (page: Page) =>
  page.getByLabel('Choose PDFs', { exact: true });
const readablePage = (page: Page, number: number) =>
  page.locator('[data-readable="' + number + '"]');
const catalog = (page: Page) =>
  page.getByRole('list', { name: 'Library PDFs' });

function pdfFile(buffer: Buffer, name = 'synthetic.pdf') {
  return { name, mimeType: 'application/pdf', buffer };
}

async function startLibrary(page: Page) {
  await page.goto('./#/library');
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Add PDF', exact: true }),
  ).toBeVisible();
}

async function importPdf(page: Page, buffer = syntheticPdf()) {
  await pdfPicker(page).setInputFiles(pdfFile(buffer));
  await expect(catalog(page).getByRole('link', { name: title })).toBeVisible();
}

async function openPdf(page: Page, number = 1) {
  await catalog(page).getByRole('link', { name: title }).click();
  await expect(readablePage(page, number)).toBeVisible();
}

async function selectPassage(page: Page, number: number) {
  const section = page.getByRole('region', {
    name: 'PDF page ' + number,
    exact: true,
  });
  const text = section
    .locator('span')
    .filter({ hasText: 'A steady reading practice builds momentum.' })
    .first();
  await expect(text).toBeVisible();
  await text.evaluate((span) => {
    const range = document.createRange();
    range.selectNodeContents(span);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    span.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  });
  await section.getByRole('button', { name: 'Sage', exact: true }).click();
  await expect(section.locator('rect[data-tone="sage"]')).toHaveCount(1);
}

test('renders a PDF without running its document-level or open action scripts', async ({
  page,
}) => {
  const dialogs: string[] = [];
  const scriptingRequests: string[] = [];
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.dismiss();
  });
  page.on('request', (request) => {
    if (/pdf\.sandbox|quickjs/i.test(new URL(request.url()).pathname))
      scriptingRequests.push(request.url());
  });

  await startLibrary(page);
  await importPdf(page, syntheticPdf({ scriptCanary: true }));
  await openPdf(page);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await page.getByRole('button', { name: 'Page text', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Page 1 text' })).toHaveValue(
    /Field guide page 1/,
  );
  expect(await page.evaluate(() => '__pdfScriptRan' in window)).toBe(false);
  expect(dialogs).toEqual([]);
  expect(scriptingRequests).toEqual([]);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

// This test deliberately causes a browser diagnostic. The regular Library
// fixture continues to reject every warning and error in its normal flows.
base(
  'blocks an inline script under the production reader CSP',
  async ({ baseURL, page }) => {
    const diagnostics: string[] = [];
    const pageErrors: string[] = [];
    const offOrigin: string[] = [];
    const origin = new URL(baseURL!).origin;
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning')
        diagnostics.push(message.text());
    });
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (/^https?:$/.test(url.protocol) && url.origin !== origin)
        offOrigin.push(url.href);
    });
    await startLibrary(page);
    await importPdf(page);
    await openPdf(page);
    const html = page.locator('html');

    await page.evaluate(() => {
      document.addEventListener('securitypolicyviolation', (event) => {
        if (event.blockedURI === 'inline' && event.disposition === 'enforce')
          document.documentElement.dataset.blockedInline =
            event.effectiveDirective;
      });
      const script = document.createElement('script');
      script.textContent = 'window.__readerInlineScriptRan = true';
      document.head.append(script);
      script.remove();
    });
    expect(await page.evaluate(() => '__readerInlineScriptRan' in window)).toBe(
      false,
    );
    await expect(html).toHaveAttribute(
      'data-blocked-inline',
      'script-src-elem',
    );
    await expect
      .poll(() => diagnostics)
      .toEqual([
        expect.stringMatching(
          /inline script.*(?:Content Security Policy|script-src)/is,
        ),
      ]);
    expect(pageErrors).toEqual([]);
    expect(offOrigin).toEqual([]);
  },
);

test('imports, reads and searches a local PDF, keeps highlights across reload, and retains the quote after deletion', async ({
  page,
}) => {
  await startLibrary(page);
  await importPdf(page);
  await expect(catalog(page).getByText('Sample Press')).toBeVisible();
  await expect(catalog(page).locator('img')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await openPdf(page);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await page.getByRole('button', { name: 'Contents' }).click();
  await page.getByRole('button', { name: 'Last chapter' }).click();
  await expect(readablePage(page, 3)).toBeVisible();
  await page.getByRole('button', { name: 'Thumbnails', exact: true }).click();
  const thumbnails = page.getByRole('region', { name: 'Page thumbnails' });
  await expect(thumbnails.locator('img').first()).toBeVisible();
  await thumbnails.getByRole('button', { name: 'Page 1', exact: true }).click();
  await page.getByRole('button', { name: 'Thumbnails', exact: true }).click();

  await page.getByRole('button', { name: 'Continuous scroll' }).click();
  const viewport = page.getByRole('region', { name: 'PDF pages', exact: true });
  await viewport.evaluate((element) => {
    element.scrollTop = Math.round(element.scrollHeight * 0.5);
  });
  await expect(
    page.getByRole('spinbutton', { name: 'Page', exact: true }),
  ).toHaveValue('2');
  await page.getByRole('button', { name: 'Continuous scroll' }).click();
  const fitted = (await readablePage(page, 2).boundingBox())!.width;
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect
    .poll(async () => (await readablePage(page, 2).boundingBox())?.width ?? 0)
    .toBeGreaterThan(fitted);
  await page.getByRole('button', { name: 'Find in PDF' }).click();
  await page
    .getByRole('searchbox', { name: 'Search PDF text' })
    .fill('steady reading');
  await page.getByRole('button', { name: 'Find matches' }).click();
  await expect(
    page.getByRole('button', { name: /Match 1 of 3/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Next match' }).click();
  await expect(
    page.getByRole('button', { name: /Match 2 of 3/ }),
  ).toBeVisible();
  await expect(
    readablePage(page, 2).locator('rect[data-search="true"]'),
  ).toHaveCount(1);
  await page.getByRole('button', { name: 'Previous match' }).click();
  await expect(readablePage(page, 1)).toBeVisible();
  await page.getByRole('button', { name: 'Next match' }).click();
  await page.getByRole('button', { name: 'Close search' }).click();
  await expect(readablePage(page, 2)).toBeVisible();
  await selectPassage(page, 2);
  const mark = readablePage(page, 2).locator('rect[data-tone="sage"]');
  const anchor = await mark.getAttribute('x');
  await page.getByRole('button', { name: 'Fit page' }).click();
  await expect(mark).toHaveAttribute('x', anchor!);
  await page.getByRole('button', { name: 'Fit width' }).click();
  await expect(page.getByText('Reading position saved')).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('spinbutton', { name: 'Page', exact: true }),
  ).toHaveValue('2');
  await expect(page.getByRole('button', { name: 'Fit width' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(mark).toHaveAttribute('x', anchor!);
  await page.getByRole('button', { name: 'Highlights (1)' }).click();
  await page.getByRole('button', { name: 'Add comment' }).click();
  await page
    .getByRole('textbox', { name: 'Comment' })
    .fill('Return to this passage.');
  await page.getByRole('button', { name: 'Save comment' }).click();
  const highlights = page.getByRole('region', { name: 'Highlights' });
  await expect(highlights.getByText('Return to this passage.')).toBeVisible();
  await highlights.getByLabel('Highlight color').selectOption('sand');
  await expect(
    readablePage(page, 2).locator('rect[data-tone="sand"]'),
  ).toHaveCount(1);
  const download = page.waitForEvent('download');
  await highlights.getByRole('button', { name: 'Export Markdown' }).click();
  expect((await download).suggestedFilename()).toBe(
    'Synthetic field guide-highlights.md',
  );
  await highlights.getByRole('button', { name: 'Delete highlight' }).click();
  await expect(
    highlights.getByText('Select text on a page', { exact: false }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(highlights.getByText('Return to this passage.')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await highlights
    .getByRole('button', { name: 'Send to note', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Send highlight', exact: true })
    .click();
  const noteUrl = page.waitForURL('**/#/notes/*');
  const source = page.getByRole('link', {
    name: title + ' · p. 2',
    exact: true,
  });
  await expect(source).toBeVisible();
  await noteUrl;
  const note = page.url();
  await source.click();
  await expect(page).toHaveURL(/\/library\/.+\?page=2&highlight=/);
  await expect(
    readablePage(page, 2).locator('rect[data-current="true"]'),
  ).toBeVisible();
  const readerLink = page.url();
  await page.getByRole('button', { name: 'Highlights (1)' }).click();
  await page.getByRole('button', { name: 'Send to note', exact: true }).click();
  await expect(page).toHaveURL(note);
  await page.goto(readerLink);
  await page.getByRole('link', { name: 'Back to Library' }).click();
  await page.getByRole('button', { name: 'Delete ' + title }).click();
  await expect(page.getByRole('dialog')).toContainText(
    'highlights will be removed',
  );
  await page.getByRole('button', { name: 'Delete PDF', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'A place for your reading' }),
  ).toBeVisible();
  await page.goto(readerLink);
  await expect(
    page.getByRole('heading', { name: 'This PDF is unavailable' }),
  ).toBeVisible();
  await page.goto(note);
  await expect(page.getByRole('textbox', { name: 'Note body' })).toContainText(
    'A steady reading practice builds momentum.',
  );
  await expect(source).toHaveCount(0);
});

test('reports invalid files independently, detects duplicates, and supports editing and workspace search', async ({
  page,
}) => {
  await startLibrary(page);
  await pdfPicker(page).setInputFiles([
    pdfFile(corruptedPdf, 'corrupted.pdf'),
    pdfFile(renamedPdf, 'renamed.pdf'),
    pdfFile(syntheticPdf()),
  ]);
  await expect(
    page.getByText('We couldn’t open this PDF.', { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByText('This file does not begin with a PDF header.', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(catalog(page).getByRole('link', { name: title })).toBeVisible();
  await pdfPicker(page).setInputFiles(
    fileURLToPath(
      new URL('../fixtures/password-protected.pdf', import.meta.url),
    ),
  );
  await expect(
    page.getByText('This PDF is password-protected.', { exact: false }),
  ).toBeVisible();
  await pdfPicker(page).setInputFiles(pdfFile(syntheticPdf(), 'copy.pdf'));
  await expect(page.getByRole('link', { name: 'Open existing' })).toBeVisible();
  await page.getByRole('button', { name: 'Add anyway' }).click();
  await expect(catalog(page).getByRole('link', { name: title })).toHaveCount(2);

  await page
    .getByRole('button', { name: 'Edit ' + title })
    .first()
    .click();
  await page
    .getByRole('textbox', { name: 'Title', exact: true })
    .fill('Reading example');
  await page.getByRole('textbox', { name: 'Add a tag' }).fill('Coursework');
  await page.getByLabel('Reading status').selectOption('reading');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(
    page.getByRole('heading', { name: 'Continue reading' }),
  ).toBeVisible();
  await page
    .getByLabel('Tag', { exact: true })
    .selectOption({ label: 'Coursework' });
  await expect(catalog(page).getByRole('link')).toHaveCount(1);
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await expect(catalog(page)).toHaveAttribute('data-view', 'list');
  await page.reload();
  await expect(catalog(page)).toHaveAttribute('data-view', 'list');

  await page.goto('#/settings');
  await expect(page.getByText(/Library storage · [1-9]/)).toBeVisible();
  await page.goto('#/search');
  await page
    .getByRole('searchbox', { name: 'Search workspace' })
    .fill('reading example');
  await expect(
    page
      .getByRole('region', { name: 'Library search results' })
      .getByRole('link', { name: 'Reading example' }),
  ).toBeVisible();

  await page.keyboard.press('Control+k');
  const palette = page.getByRole('combobox', { name: /Find a section/ });
  await palette.fill('Reading example');
  await palette.press('Enter');
  await expect(readablePage(page, 1)).toBeVisible();
});

test('accepts a dropped PDF while another import waits for a duplicate decision', async ({
  page,
}) => {
  await startLibrary(page);
  await importPdf(page);
  await pdfPicker(page).setInputFiles(pdfFile(syntheticPdf(), 'duplicate.pdf'));
  await expect(page.getByRole('link', { name: 'Open existing' })).toBeVisible();

  const transfer = await page.evaluateHandle(
    (bytes) => {
      const data = new DataTransfer();
      data.items.add(
        new File([new Uint8Array(bytes)], 'dropped.pdf', {
          type: 'application/pdf',
        }),
      );
      return data;
    },
    [...syntheticPdf({ title: 'Dropped guide' })],
  );
  await page
    .getByRole('region', { name: 'Import PDFs' })
    .dispatchEvent('drop', { dataTransfer: transfer });
  await expect(
    catalog(page).getByRole('link', { name: 'Dropped guide' }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Cancel import of duplicate.pdf' })
    .click();
  await expect(
    page.getByText('Import canceled', { exact: true }),
  ).toBeVisible();
  await expect(catalog(page).getByRole('link', { name: title })).toHaveCount(1);
});

test('opens a scanned PDF and reloads the reader offline with its worker and font data', async ({
  context,
  page,
}) => {
  await startLibrary(page);
  await pdfPicker(page).setInputFiles(
    pdfFile(syntheticPdf({ imageOnly: true, title: 'Synthetic scan' })),
  );
  await catalog(page).getByRole('link', { name: 'Synthetic scan' }).click();
  await expect(readablePage(page, 1)).toBeVisible();
  await expect(
    page.getByText('This page has no selectable text.', { exact: false }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Find in PDF' }).click();
  await page
    .getByRole('searchbox', { name: 'Search PDF text' })
    .fill('field guide');
  await page.getByRole('button', { name: 'Find matches' }).click();
  await expect(
    page.getByText('This PDF has no selectable text to search.'),
  ).toBeVisible();

  await page.goto('#/library');
  await pdfPicker(page).setInputFiles(pdfFile(syntheticPdf(), 'text.pdf'));
  await catalog(page).getByRole('link', { name: title }).click();
  await expect(readablePage(page, 1)).toBeVisible();
  await page.getByRole('button', { name: 'Page text', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Page 1 text' })).toHaveValue(
    /Field guide page 1/,
  );
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(readablePage(page, 1)).toBeVisible();
  await page.getByRole('button', { name: 'Page text', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Page 1 text' })).toHaveValue(
    /Field guide page 1/,
  );
});

test('supports a keyboard reading and highlighting path on a narrow screen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await startLibrary(page);
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('combobox', { name: /Find a section/ });
  await palette.fill('Add PDF');
  const choosing = page.waitForEvent('filechooser');
  await palette.press('Enter');
  await (await choosing).setFiles(pdfFile(syntheticPdf()));
  await expect(catalog(page).getByRole('link', { name: title })).toBeVisible();
  await page.keyboard.press('Control+k');
  await palette.fill(title);
  await palette.press('Enter');
  await expect(readablePage(page, 1)).toBeVisible();
  const reader = page.getByRole('region', { name: 'PDF pages', exact: true });
  await page.getByRole('button', { name: 'Soft surround' }).press('Enter');
  await expect(reader).toHaveAttribute('data-soft-surround', 'true');
  await reader.press('ArrowRight');
  await expect(readablePage(page, 2)).toBeVisible();
  const fitted = (await readablePage(page, 2).boundingBox())!.width;
  await reader.press('+');
  await expect
    .poll(async () => (await readablePage(page, 2).boundingBox())?.width ?? 0)
    .toBeGreaterThan(fitted);
  await reader.press('Control+f');
  await expect(
    page.getByRole('searchbox', { name: 'Search PDF text' }),
  ).toBeFocused();
  await page.keyboard.press('Escape');
  await page
    .getByRole('button', { name: 'Page text', exact: true })
    .press('Enter');
  const text = page.getByRole('textbox', { name: 'Page 2 text' });
  await expect(text).toBeVisible();
  await text.press('Control+a');
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('button', { name: 'Sage', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(
    readablePage(page, 2).locator('rect[data-tone="sage"]').first(),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390);
  await page.getByRole('button', { name: 'Highlights (1)' }).press('Enter');
  await page
    .getByRole('button', { name: 'Send to note', exact: true })
    .press('Enter');
  await page
    .getByRole('button', { name: 'Send highlight', exact: true })
    .press('Enter');
  const source = page.getByRole('link', {
    name: title + ' · p. 2',
    exact: true,
  });
  await source.press('Enter');
  await expect(page).toHaveURL(/\/library\/.+\?page=2&highlight=/);
  await expect(
    readablePage(page, 2).locator('rect[data-current="true"]').first(),
  ).toBeVisible();
  await expect(reader).toHaveAttribute('data-soft-surround', 'true');
});

test('keeps a bounded render window while scrolling a 300-page PDF', async ({
  page,
  context,
}) => {
  await startLibrary(page);
  await importPdf(page, syntheticPdf({ pages: 300 }));
  await openPdf(page);
  await page.getByRole('button', { name: 'Continuous scroll' }).click();
  const viewport = page.getByRole('region', { name: 'PDF pages', exact: true });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  async function heapBytes() {
    await cdp.send('HeapProfiler.collectGarbage');
    return (
      (await cdp.send('Performance.getMetrics')).metrics.find(
        ({ name }) => name === 'JSHeapUsedSize',
      )?.value ?? 0
    );
  }
  let maxSurfaces = 0;
  let maxPixels = 0;
  const before = await heapBytes();
  for (const fraction of [0.11, 0.25, 0.39, 0.61, 0.76, 0.92]) {
    const prior = await page
      .getByRole('spinbutton', { name: 'Page', exact: true })
      .inputValue();
    await viewport.evaluate((node, portion) => {
      node.scrollTop = node.scrollHeight * portion;
    }, fraction);
    await expect(
      page.getByRole('spinbutton', { name: 'Page', exact: true }),
    ).not.toHaveValue(prior);
    const current = Number(
      await page
        .getByRole('spinbutton', { name: 'Page', exact: true })
        .inputValue(),
    );
    await expect(readablePage(page, current)).toBeAttached();
    await expect(readablePage(page, 1)).toHaveCount(0);
    const surfaces = await viewport.locator('canvas').evaluateAll((canvases) =>
      canvases.map((canvas) => {
        const surface = canvas as HTMLCanvasElement;
        return surface.width * surface.height;
      }),
    );
    maxSurfaces = Math.max(maxSurfaces, surfaces.length);
    maxPixels = Math.max(
      maxPixels,
      surfaces.reduce((sum, size) => sum + size, 0),
    );
    expect(surfaces.length).toBeLessThanOrEqual(3);
    expect(surfaces.every((size) => size <= 3_000_000)).toBe(true);
  }
  const after = await heapBytes();
  await page.getByRole('link', { name: 'Back to Library' }).click();
  await expect(viewport.locator('canvas')).toHaveCount(0);
  console.log(
    'Library 300 pages: max surfaces=' +
      maxSurfaces +
      ', max active pixels=' +
      maxPixels +
      ', collected JS heap before=' +
      before +
      ', after=' +
      after +
      ', after leaving=' +
      (await heapBytes()),
  );
});

if (process.env.liminal_library_perf === '1') {
  test('@performance measures ten fresh reader loads for a 20 MiB PDF', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await startLibrary(page);
    await importPdf(page, syntheticPdf({ bytes: 20 * 1024 ** 2 }));
    await openPdf(page);
    const observations: number[] = [];
    for (let run = 0; run < 10; run += 1) {
      await page.reload({ waitUntil: 'domcontentloaded' });
      const ready = await page.waitForFunction(
        () => {
          const canvas = document.querySelector<HTMLCanvasElement>(
            '[data-readable="1"] canvas',
          );
          return (
            canvas?.width && canvas.height && Math.round(performance.now())
          );
        },
        undefined,
        { polling: 'raf' },
      );
      observations.push(Number(await ready.jsonValue()));
      await ready.dispose();
    }
    console.log(
      'Library 20 MiB, navigation to first readable page, ms: ' +
        observations.join(', '),
    );
    expect(
      observations.filter((value) => value < 2_000).length,
    ).toBeGreaterThanOrEqual(9);
  });

  test('@performance measures the catalog render with 200 PDF records', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await startLibrary(page);
    await importPdf(page);
    // Use one small original fixture to seed metadata with real Blob thumbnails at catalog scale.
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('infinite-workspace');
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            const transaction = db.transaction('libraryItems', 'readwrite');
            const store = transaction.objectStore('libraryItems');
            const sample = store.getAll();
            sample.onsuccess = () => {
              const first = sample.result[0];
              for (let index = 1; index <= 199; index += 1)
                store.put({
                  ...first,
                  itemId: 'measurement-' + index,
                  blobId: 'metadata-only-' + index,
                  title: 'Sample reading ' + String(index).padStart(3, '0'),
                });
            };
            transaction.oncomplete = () => {
              db.close();
              resolve();
            };
            transaction.onerror = () => {
              db.close();
              reject(transaction.error);
            };
          };
        }),
    );
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(catalog(page).getByRole('listitem')).toHaveCount(200);
    await expect(
      catalog(page).getByRole('link', { name: 'Sample reading 199' }),
    ).toBeAttached();
    console.log(
      'Library 200 items, navigation to rendered catalog, ms: ' +
        (await page.evaluate(() => Math.round(performance.now()))),
    );
    await page.evaluate(() => {
      performance.mark('filter-start');
    });
    await page
      .getByRole('searchbox', { name: 'Find a PDF' })
      .fill('Sample reading 199');
    await expect(catalog(page).getByRole('listitem')).toHaveCount(1);
    console.log(
      'Library 200 items, filtered result, ms: ' +
        (await page.evaluate(() =>
          Math.round(performance.measure('filter', 'filter-start').duration),
        )),
    );
  });
}
