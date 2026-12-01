import AxeBuilder from '@axe-core/playwright';
import { expect, test as base } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { exportArchive } from '../../src/backup/archive';
import { backupDate, backupWorkspace } from '../fixtures/backup-workspace';
import {
  editManifest,
  makeZip,
  replaceJson,
  zipParts,
} from '../fixtures/backup-zip';
import { syntheticPdf } from '../fixtures/synthetic-pdf';

const test = base.extend<{ diagnostics: void }>({
  diagnostics: [
    async ({ context, baseURL }, use) => {
      const found: string[] = [];
      const origin = new URL(baseURL!).origin;
      context.on('page', (page) => {
        page.on('pageerror', (error) => found.push(error.message));
        page.on('console', (message) => {
          if (message.type() === 'warning' || message.type() === 'error')
            found.push(message.text());
        });
      });
      context.on('request', (request) => {
        const url = new URL(request.url());
        if (/^https?:$/.test(url.protocol) && url.origin !== origin)
          found.push(url.href);
      });
      await context.addInitScript(() => {
        Object.defineProperty(window, 'showSaveFilePicker', {
          value: undefined,
          configurable: true,
        });
        if (!crypto.subtle) return;
        const actual = crypto.subtle.digest.bind(crypto.subtle);
        Object.defineProperty(crypto.subtle, 'digest', {
          async value(algorithm: AlgorithmIdentifier, data: BufferSource) {
            if (
              document.documentElement.dataset.pauseBackupHash &&
              data.byteLength > 2000
            ) {
              document.documentElement.dataset.backupHashStarted = 'true';
              await new Promise((resolve) => setTimeout(resolve, 1400));
            }
            return actual(algorithm, data);
          },
        });
      });
      await use();
      expect(found).toEqual([]);
    },
    { auto: true },
  ],
});

const signal = () => new AbortController().signal;
const picker = (page: Page) =>
  page.getByLabel('Choose backup file', { exact: true });

async function fixture() {
  return (await exportArchive(
    await backupWorkspace('fixture-browser', 4096),
    { pdfs: true, coach: true },
    signal(),
    () => {},
  ))!;
}

async function choose(page: Page, file: Blob, name = 'test.liminal.zip') {
  await picker(page).setInputFiles({
    name,
    mimeType: 'application/zip',
    buffer: Buffer.from(await file.arrayBuffer()),
  });
}

async function openBackup(page: Page, onboard = true) {
  await page.goto('./#/settings/backup');
  if (
    onboard &&
    (await page.getByRole('button', { name: 'Skip', exact: true }).isVisible())
  ) {
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
  }
  await expect(picker(page)).toBeVisible();
}

async function openWorkspace(page: Page) {
  await page.goto('./#/notes');
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  await skip.click();
  await expect(
    page.getByRole('heading', { name: 'Notes', exact: true }),
  ).toBeVisible();
}

async function importPdf(page: Page) {
  await page.goto('#/library');
  await page.getByLabel('Choose PDFs', { exact: true }).setInputFiles({
    name: 'guide.pdf',
    mimeType: 'application/pdf',
    buffer: syntheticPdf({ bytes: 4096 }),
  });
  await expect(
    page.getByRole('link', { name: 'Synthetic field guide' }),
  ).toBeVisible();
}

async function confirmReplace(page: Page, skip: boolean) {
  if (skip)
    await page
      .getByLabel('I choose to continue without a safety backup')
      .check();
  await page
    .getByLabel('Type RESTORE to replace this workspace')
    .fill('RESTORE');
  await page
    .getByRole('button', { name: 'Replace workspace', exact: true })
    .click();
}

async function download(page: Page, label: string) {
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: label, exact: true }).click();
  const ready = await waiting;
  expect(ready.suggestedFilename()).toMatch(/\.liminal\.zip$/);
  return new Blob([new Uint8Array(await readFile((await ready.path())!))]);
}

async function secondContext(context: BrowserContext, baseURL: string) {
  const fresh = await context.browser()!.newContext({ baseURL });
  await fresh.addInitScript(() => {
    Object.defineProperty(window, 'showSaveFilePicker', {
      value: undefined,
      configurable: true,
    });
  });
  return fresh;
}

test('downloads a backup and restores the original PDF in a clean profile', async ({
  page,
  context,
  baseURL,
}) => {
  await openWorkspace(page);
  await importPdf(page);
  await page.goto('./#/sheets/all');
  await page.getByRole('button', { name: 'New sheet' }).click();
  await page.getByRole('button', { name: 'Reading log' }).click();
  await expect(
    page.getByRole('gridcell', { name: 'A1, Sample: A Field Guide to Clouds' }),
  ).toBeVisible();
  await openBackup(page);
  await expect(
    page.getByLabel('Include Coach conversations'),
  ).not.toBeChecked();
  const saved = await download(page, 'Download backup');
  await expect(
    page.getByText('Backup file ready.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/Last backup/)).not.toContainText(
    'No backup recorded',
  );
  const fresh = await secondContext(context, baseURL!);
  try {
    const target = await fresh.newPage();
    await target.goto('./#/onboarding');
    await target.getByRole('link', { name: 'Restore a backup' }).click();
    await choose(target, saved);
    await expect(
      target.getByRole('heading', { name: 'Review this backup' }),
    ).toBeVisible();
    await confirmReplace(target, false);
    await expect(
      target.getByRole('heading', { name: 'Workspace restored' }),
    ).toBeVisible();
    await target.getByRole('link', { name: 'Open workspace' }).click();
    await target.getByRole('link', { name: 'Library', exact: true }).click();
    await target.getByRole('link', { name: 'Synthetic field guide' }).click();
    await expect(target.locator('[data-readable="1"]')).toBeVisible();
    await target.getByRole('link', { name: 'Sheets', exact: true }).click();
    await target
      .getByRole('link', { name: 'Reading log', exact: true })
      .click();
    await expect(
      target.getByRole('gridcell', { name: /^B2, 1, formula/ }),
    ).toBeVisible();
    await expect(
      target.getByRole('gridcell', {
        name: 'A1, Sample: A Field Guide to Clouds',
      }),
    ).toBeVisible();
  } finally {
    await fresh.close();
  }
});

test('restores an equals-prefixed spreadsheet cell from a Part 1 backup as literal text', async ({
  page,
}) => {
  const parts = await zipParts(await fixture());
  await editManifest(parts, (manifest) => {
    manifest.schemaVersion = 8;
  });
  await page.goto('./#/onboarding');
  await page.getByRole('link', { name: 'Restore a backup' }).click();
  await choose(page, await makeZip(parts));
  await expect(
    page.getByRole('heading', { name: 'Review this backup' }),
  ).toBeVisible();
  await confirmReplace(page, false);
  await page.getByRole('link', { name: 'Open workspace' }).click();
  await page.getByRole('link', { name: 'Sheets', exact: true }).click();
  await page.getByRole('link', { name: 'Study tracker', exact: true }).click();
  const grid = page.getByRole('grid');
  await expect(
    grid.getByRole('gridcell', { name: 'A13, =Sample text' }),
  ).toHaveText('=Sample text');
  await grid.press('Control+Home');
  for (let row = 0; row < 12; row++) await grid.press('ArrowDown');
  await expect(page.getByRole('textbox', { name: 'Formula bar' })).toHaveValue(
    '=Sample text',
  );
  await expect(
    page.getByRole('button', { name: 'Calculate as formula' }),
  ).toBeVisible();
});

test('offers a safety backup and replaces only after confirmation', async ({
  page,
}) => {
  await openWorkspace(page);
  await importPdf(page);
  await openBackup(page);
  await choose(page, await fixture());
  await expect(
    page.getByRole('heading', { name: 'Review this backup' }),
  ).toBeVisible();
  await expect(
    page.getByLabel('Type RESTORE to replace this workspace'),
  ).toBeDisabled();
  const backup = await download(
    page,
    'Download a backup of my current data first',
  );
  expect((await zipParts(backup)).get('coach.json')).toBeUndefined();
  await confirmReplace(page, false);
  await expect(
    page.getByRole('heading', { name: 'Workspace restored' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Open workspace' }).click();
  await expect(
    page.getByText('Reading notes', { exact: true }).first(),
  ).toBeVisible();
});

test('reports corrupt, renamed, truncated, tampered and newer files without changing the current workspace', async ({
  page,
}) => {
  await openWorkspace(page);
  await importPdf(page);
  await openBackup(page);
  const file = await fixture();
  const entries = await zipParts(file);
  const corrupt = Buffer.from(await file.arrayBuffer());
  corrupt.writeUInt32LE(0, corrupt.length - 22);
  const cases: [Blob, RegExp][] = [
    [new Blob(['A renamed file']), /not a Liminal backup/],
    [new Blob([new Uint8Array(corrupt)]), /damaged or incomplete/],
    [file.slice(0, file.size - 100), /damaged or incomplete/],
  ];
  entries.set('notes.json', new Blob(['[]']));
  cases.push([await makeZip(entries), /notes.json failed its check/]);
  await editManifest(entries, (manifest) => {
    manifest.formatVersion = 99;
  });
  cases.push([await makeZip(entries), /update the app/i]);
  for (const [input, message] of cases) {
    await choose(page, input);
    await expect(page.getByRole('alert')).toContainText(message);
    await expect(
      page.getByRole('heading', { name: 'Review this backup' }),
    ).toHaveCount(0);
  }
  await page.getByRole('link', { name: 'Library', exact: true }).click();
  await expect(
    page.getByRole('link', { name: 'Synthetic field guide' }),
  ).toBeVisible();
});

test('cancels mid-write and mid-restore and pauses a second tab during replacement', async ({
  page,
  context,
  baseURL,
}) => {
  await openWorkspace(page);
  await importPdf(page);
  await openBackup(page);
  await page.evaluate(() => {
    document.documentElement.dataset.pauseBackupHash = 'true';
  });
  await page
    .getByRole('button', { name: 'Download backup', exact: true })
    .click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-backup-hash-started',
    'true',
  );
  await page
    .getByRole('button', { name: 'Cancel backup', exact: true })
    .click();
  await expect(
    page.getByText('Backup cancelled.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/Last backup/)).toContainText(
    'No backup recorded',
  );
  await page.evaluate(() => {
    delete document.documentElement.dataset.pauseBackupHash;
    delete document.documentElement.dataset.backupHashStarted;
  });
  await choose(page, await fixture());
  await expect(
    page.getByRole('heading', { name: 'Review this backup' }),
  ).toBeVisible();
  const other = await context.newPage();
  await other.goto(baseURL! + '#/notes');
  await expect(
    other.getByRole('heading', { name: 'Notes', exact: true }),
  ).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.dataset.pauseBackupHash = 'true';
  });
  await confirmReplace(page, true);
  await expect(
    other.getByText('A restore is in progress', { exact: false }),
  ).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute(
    'data-backup-hash-started',
    'true',
  );
  await page
    .getByRole('button', { name: 'Cancel replacement', exact: true })
    .click();
  await expect(
    page.getByText('Replacement cancelled.', { exact: false }),
  ).toBeVisible();
  await expect(
    other.getByText('A restore is in progress', { exact: false }),
  ).toHaveCount(0);
  await confirmReplace(page, true);
  await expect(
    page.getByRole('heading', { name: 'Workspace restored' }),
  ).toBeVisible();
  await expect(
    other.getByText('Reading notes', { exact: true }).first(),
  ).toBeVisible();
});

test('restores an older schema while offline through the mobile keyboard path', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWorkspace(page);
  const entries = await zipParts(await fixture());
  await replaceJson(entries, 'weekly-reviews.json', [
    {
      weekStart: '2026-11-30',
      savedAt: backupDate,
      reflection: 'Earlier review',
      nextAction: 'Study again',
    },
  ]);
  await editManifest(entries, (manifest) => {
    manifest.schemaVersion = 6;
  });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('combobox', {
    name: 'Find a section, note or PDF',
  });
  await palette.fill('Restore from backup');
  await palette.press('Enter');
  await expect(picker(page)).toBeFocused();
  await choose(page, await makeZip(entries));
  await expect(
    page.getByRole('heading', { name: 'Review this backup' }),
  ).toBeVisible();
  const confirm = page.getByLabel('Type RESTORE to replace this workspace');
  await confirm.focus();
  await page.keyboard.type('RESTORE');
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('button', { name: 'Replace workspace' }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Workspace restored' }),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.body.scrollWidth))
    .toBeLessThanOrEqual(390);
});

test('uses a quiet reminder on Today and Settings and erases only after strong confirmation', async ({
  page,
  context,
  baseURL,
}) => {
  await openWorkspace(page);
  await importPdf(page);
  await page.evaluate(async () => {
    const open = indexedDB.open('infinite-workspace');
    await new Promise<void>((resolve, reject) => {
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('workspaceGenerations', 'readwrite');
        const cursor = tx.objectStore('workspaceGenerations').openCursor();
        cursor.onsuccess = () =>
          cursor.result?.update({
            ...cursor.result.value,
            createdAt: '2020-01-01T00:00:00.000Z',
          });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
    });
  });
  await page.goto('#/calendar');
  await expect(
    page.getByRole('region', { name: 'Backup reminder' }),
  ).toBeVisible();
  await page.goto('#/settings');
  const reminder = page.getByRole('region', { name: 'Backup reminder' });
  await expect(reminder).toBeVisible();
  await reminder.getByRole('button', { name: 'Remind me later' }).click();
  await expect(reminder).toHaveCount(0);
  await openBackup(page);
  const other = await context.newPage();
  await other.goto(baseURL! + '#/notes');
  await expect(
    other.getByRole('heading', { name: 'Notes', exact: true }),
  ).toBeVisible();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await page.evaluate(async () => {
    sessionStorage.setItem('infinite:tab-draft:synthetic', 'working copy');
    localStorage.setItem('liminal:tab-draft:synthetic', 'old working copy');
    localStorage.setItem('another-app', 'preserve');
    await caches.open('unrelated-site-cache');
  });
  await page
    .getByRole('button', { name: 'Erase all data', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByRole('button', { name: 'Erase this workspace' }),
  ).toBeDisabled();
  await dialog.getByLabel('I choose to erase without a safety backup').check();
  await dialog.getByLabel('Type ERASE to remove your data').fill('ERASE');
  await dialog.getByRole('button', { name: 'Erase this workspace' }).click();
  await expect(
    page.getByRole('heading', { name: 'Welcome to Liminal.' }),
  ).toBeVisible();
  await expect(
    page.getByText('Your workspace data has been erased.'),
  ).toBeVisible();
  await expect(
    other.getByText('Your workspace data has been erased.'),
  ).toBeVisible();
  await other.close();
  expect(
    await page.evaluate(async () => ({
      draft: sessionStorage.getItem('infinite:tab-draft:synthetic'),
      oldDraft: localStorage.getItem('liminal:tab-draft:synthetic'),
      otherApp: localStorage.getItem('another-app'),
      cacheNames: await caches.keys(),
    })),
  ).toEqual({
    draft: null,
    oldDraft: null,
    otherApp: 'preserve',
    cacheNames: ['unrelated-site-cache'],
  });
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Notes', exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Library', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'A place for your reading' }),
  ).toBeVisible();
});

for (const theme of ['light', 'dark'] as const) {
  test(
    'passes axe in ' +
      theme +
      ' for Backup, restore preview and erase confirmation',
    async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await openWorkspace(page);
      await openBackup(page);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      await choose(page, await fixture());
      await expect(
        page.getByRole('heading', { name: 'Review this backup' }),
      ).toBeVisible();
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      await page
        .getByRole('button', { name: 'Cancel restore', exact: true })
        .click();
      await page
        .getByRole('button', { name: 'Erase all data', exact: true })
        .click();
      await expect(page.getByRole('dialog')).toBeVisible();
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    },
  );
}

if (process.env.liminal_backup_perf === '1') {
  for (const sizeMiB of [100, 200]) {
    test(
      'measures export and restore of ' +
        sizeMiB +
        ' MiB, 1,000 notes and a 5,000 × 50 sheet @performance',
      async ({ page, context }) => {
        test.setTimeout(150_000);
        const { mkdtemp, rm, writeFile } = await import('node:fs/promises');
        const { tmpdir } = await import('node:os');
        const { join } = await import('node:path');
        const directory = await mkdtemp(
          join(tmpdir(), 'liminal-backup-performance-'),
        );
        const files: string[] = [];
        try {
          for (let index = 0; index < sizeMiB / 25; index++) {
            const name = join(directory, 'guide-' + index + '.pdf');
            await writeFile(
              name,
              syntheticPdf({
                bytes: 25 * 1024 ** 2,
                title: 'Performance guide ' + index,
              }),
            );
            files.push(name);
          }
          await openWorkspace(page);
          await page.goto('#/library');
          await page
            .getByLabel('Choose PDFs', { exact: true })
            .setInputFiles(files);
          await expect(
            page.getByRole('link', {
              name: 'Performance guide ' + (files.length - 1),
              exact: true,
            }),
          ).toBeVisible({ timeout: 30_000 });
          await page.evaluate(async () => {
            const open = indexedDB.open('infinite-workspace');
            await new Promise<void>((resolve, reject) => {
              open.onerror = () => reject(open.error);
              open.onsuccess = () => {
                const db = open.result;
                const tx = db.transaction(
                  ['deviceMeta', 'notes', 'spreadsheets', 'spreadsheetRows'],
                  'readwrite',
                );
                const get = tx.objectStore('deviceMeta').get('device');
                get.onsuccess = () => {
                  const workspaceId = get.result.activeWorkspaceId as string;
                  const now = new Date().toISOString();
                  const sheetId = 'backup-benchmark';
                  const columns = Array.from({ length: 50 }, (_, index) => ({
                    id: 'c' + index,
                    header: 'Field ' + index,
                    width: 144,
                    kind: 'number',
                  }));
                  tx.objectStore('spreadsheets').add({
                    workspaceId,
                    sheetId,
                    columns,
                    rowCount: 5000,
                    frozen: false,
                    archived: false,
                    trashedAt: null,
                    title: 'Large synthetic sheet',
                    description: '',
                    tagIds: [],
                    createdAt: now,
                    updatedAt: now,
                    revision: 0,
                  });
                  for (let row = 0; row < 5000; row++) {
                    tx.objectStore('spreadsheetRows').add({
                      workspaceId,
                      sheetId,
                      row,
                      cells: Object.fromEntries(
                        columns.map((column, index) => [
                          column.id,
                          { raw: String(row * 50 + index) },
                        ]),
                      ),
                    });
                  }
                  for (let index = 0; index < 1000; index++) {
                    const body = 'Study note ' + index;
                    tx.objectStore('notes').add({
                      workspaceId,
                      noteId: 'note-' + index,
                      title: body,
                      createdAt: now,
                      updatedAt: now,
                      createdOn: now.slice(0, 10),
                      revision: 0,
                      folderId: null,
                      tagIds: [],
                      pinned: false,
                      archived: false,
                      trashedAt: null,
                      plainText: body,
                      bodyJson: {
                        type: 'doc',
                        content: [
                          {
                            type: 'paragraph',
                            content: [{ type: 'text', text: body }],
                          },
                        ],
                      },
                    });
                  }
                };
                tx.oncomplete = () => {
                  db.close();
                  resolve();
                };
                tx.onerror = () => reject(tx.error);
              };
            });
          });
          await openBackup(page);
          if (sizeMiB === 200) {
            await page.evaluate(() => {
              Object.defineProperty(window, 'showSaveFilePicker', {
                configurable: true,
                async value() {
                  return (await navigator.storage.getDirectory()).getFileHandle(
                    'benchmark.liminal.zip',
                    { create: true },
                  );
                },
              });
            });
          }
          const cdp = await context.browser()!.newBrowserCDPSession();
          async function measured(label: string, action: () => Promise<void>) {
            async function rss() {
              const { processInfo } = await cdp.send(
                'SystemInfo.getProcessInfo',
              );
              const samples = await Promise.all(
                processInfo.map(async ({ id }) => {
                  const status = await readFile(
                    '/proc/' + id + '/status',
                    'utf8',
                  ).catch(() => '');
                  return (
                    Number(/^VmRSS:\s+(\d+)/m.exec(status)?.[1] ?? 0) / 1024
                  );
                }),
              );
              return samples.reduce((sum, sample) => sum + sample, 0);
            }
            const baseline = await rss();
            let peak = baseline;
            const interval = setInterval(() => {
              void rss().then((value) => {
                peak = Math.max(peak, value);
              });
            }, 125);
            await page.evaluate(() => {
              const element = document.documentElement;
              delete element.dataset.backupFrames;
              delete element.dataset.backupFrameGap;
              let count = 0;
              let max = 0;
              let previous = performance.now();
              function frame(now: number) {
                max = Math.max(max, now - previous);
                previous = now;
                element.dataset.backupFrames = String(++count);
                element.dataset.backupFrameGap = String(Math.round(max));
                if (element.dataset.measureBackup === 'true')
                  requestAnimationFrame(frame);
              }
              element.dataset.measureBackup = 'true';
              requestAnimationFrame(frame);
            });
            const started = performance.now();
            try {
              await action();
              const duration = Math.round(performance.now() - started);
              const { frames, gap } = await page.evaluate(() => {
                delete document.documentElement.dataset.measureBackup;
                return {
                  frames: Number(document.documentElement.dataset.backupFrames),
                  gap: Number(document.documentElement.dataset.backupFrameGap),
                };
              });
              console.log(
                JSON.stringify({
                  sizeMiB,
                  label,
                  duration,
                  baselineMiB: Math.round(baseline),
                  peakMiB: Math.round(peak),
                  frames,
                  maxFrameGapMs: gap,
                }),
              );
              expect(frames).toBeGreaterThan(0);
              expect(gap).toBeLessThan(1200);
              expect(peak).toBeGreaterThan(0);
            } finally {
              clearInterval(interval);
            }
          }
          let diskPath: string | undefined;
          await measured(
            sizeMiB === 100 ? 'download' : 'streamed export',
            async () => {
              const saved =
                sizeMiB === 100 ? page.waitForEvent('download') : undefined;
              await page
                .getByRole('button', { name: 'Download backup', exact: true })
                .click();
              if (saved) diskPath = (await (await saved).path()) ?? undefined;
              await expect(
                page.getByText('Backup file ready.', { exact: true }),
              ).toBeVisible({ timeout: 30_000 });
            },
          );
          await measured('validation and replacement', async () => {
            if (sizeMiB === 100) {
              await picker(page).setInputFiles(diskPath!);
            } else {
              await picker(page).evaluate(async (input: HTMLInputElement) => {
                const directory = await navigator.storage.getDirectory();
                const file = await (
                  await directory.getFileHandle('benchmark.liminal.zip')
                ).getFile();
                const data = new DataTransfer();
                data.items.add(file);
                input.files = data.files;
                input.dispatchEvent(new Event('change', { bubbles: true }));
              });
            }
            await expect(
              page.getByRole('heading', { name: 'Review this backup' }),
            ).toBeVisible({ timeout: 30_000 });
            await confirmReplace(page, true);
            await expect(
              page.getByRole('heading', { name: 'Workspace restored' }),
            ).toBeVisible({ timeout: 30_000 });
          });
          await cdp.detach();
        } finally {
          await rm(directory, { recursive: true, force: true });
        }
      },
    );
  }
}
