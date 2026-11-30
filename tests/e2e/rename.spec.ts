import { expect, test } from '@playwright/test';
import { schemaVersions } from '../../src/db/database';
import type {
  DeviceSettings,
  Goal,
  HabitLog,
  LibraryItem,
  Note,
  Sheet,
} from '../../src/db/models';
import { syntheticPdf } from '../fixtures/synthetic-pdf';

const workspaceId = 'previous-workspace';
const date = '2026-11-24';
const time = date + 'T12:00:00Z';
const editable = { workspaceId, createdAt: time, updatedAt: time, revision: 0 };
const paragraph = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

test('opens a pre-rename workspace and retires only its old application cache', async ({
  page,
  baseURL,
}) => {
  const previousAddress = new URL('/infinite/', baseURL).href;
  const obsoletePrecaches = [
    previousAddress,
    new URL('/Infinite/', baseURL).href,
  ].map((address) => 'infinite-precache-v2-' + address);
  const unrelatedPrecache =
    'infinite-precache-v2-' + new URL('/other-app/', baseURL).href;
  const previousStores = Object.assign(
    {},
    ...schemaVersions
      .filter(({ version }) => version <= 6)
      .map(({ stores }) => stores),
  ) as Record<string, string>;
  const pdf = Array.from(syntheticPdf({ title: 'Existing reading PDF' }));
  const note = {
    ...editable,
    noteId: 'kept-note',
    title: 'Existing study note',
    createdOn: date,
    plainText: 'Previously saved text.',
    bodyJson: paragraph('Previously saved text.'),
    folderId: null,
    tagIds: [],
    pinned: false,
    archived: false,
    trashedAt: null,
  } satisfies Note;
  const goal = {
    ...editable,
    goalId: 'kept-goal',
    title: 'Existing learning goal',
    dueDate: '2030-01-01',
    status: 'open',
  } satisfies Goal;
  const sheet = {
    ...editable,
    sheetId: 'kept-sheet',
    title: 'Habits',
    kind: 'habits',
    frozenHeader: true,
    habits: [
      {
        habitId: 'kept-habit',
        title: 'Existing reading habit',
        createdOn: date,
        startOn: date,
        goalId: goal.goalId,
        links: [],
        revision: 0,
        status: 'active',
        schedules: [{ effectiveOn: date, rule: { kind: 'daily' } }],
      },
    ],
  } satisfies Sheet;
  const log = {
    workspaceId,
    sheetId: sheet.sheetId,
    habitId: 'kept-habit',
    localDate: date,
    checkedAt: time,
    state: 'completed',
  } satisfies HabitLog;
  const libraryItem = {
    ...editable,
    itemId: 'kept-pdf',
    title: 'Existing reading PDF',
    addedAt: time,
    originalFilename: 'fixture.pdf',
    blobId: 'kept-blob',
    byteLength: pdf.length,
    pageCount: 3,
    lastPage: 1,
    lastZoom: 'width',
    status: 'to-read',
    progress: 0,
    tagIds: [],
  } satisfies LibraryItem;
  const theme = {
    id: 'device',
    theme: 'dark',
    allowedContext: [],
  } satisfies DeviceSettings;

  const diagnostics: string[] = [];
  page.on('console', (message) => {
    if (['warning', 'error'].includes(message.type()))
      diagnostics.push(message.text());
  });
  page.on('pageerror', (error) => diagnostics.push(error.message));
  await page.route(previousAddress, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Previous workspace fixture</title><link rel="icon" href="data:,">',
    }),
  );
  await page.goto(previousAddress);

  // The fixture uses the last shipped schema and identifiers before Liminal is opened.
  await page.evaluate(
    async ({
      previousStores,
      obsoletePrecaches,
      unrelatedPrecache,
      note,
      goal,
      sheet,
      log,
      libraryItem,
      pdf,
      theme,
      draft,
    }) => {
      await Promise.all(obsoletePrecaches.map((key) => caches.open(key)));
      await caches.open(unrelatedPrecache);
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('infinite-workspace', 60);
        const keyPath = (key: string) =>
          key.startsWith('[') ? key.slice(1, -1).split('+') : key;
        request.onupgradeneeded = () => {
          for (const [storeName, indexList] of Object.entries(previousStores)) {
            const [primary, ...indexes] = indexList
              .split(',')
              .map((value) => value.trim());
            const store = request.result.createObjectStore(storeName, {
              keyPath: keyPath(primary),
            });
            for (const index of indexes) {
              const unique = index.startsWith('&');
              const name = unique ? index.slice(1) : index;
              store.createIndex(name, keyPath(name), { unique });
            }
          }
          const transaction = request.transaction!;
          const { workspaceId, createdAt } = note;
          const records = {
            workspaceGenerations: {
              workspaceId,
              createdAt,
              state: 'active',
              revision: 0,
            },
            deviceMeta: { id: 'device', activeWorkspaceId: workspaceId },
            deviceSettings: theme,
            workspaceSettings: {
              workspaceId,
              onboarded: true,
              formatVersion: 1,
            },
            notes: note,
            goals: goal,
            sheets: sheet,
            habitLogs: log,
            libraryItems: libraryItem,
            pdfBlobs: {
              workspaceId,
              blobId: libraryItem.blobId,
              byteLength: pdf.length,
              mediaType: 'application/pdf',
              blob: new Blob([new Uint8Array(pdf)], {
                type: 'application/pdf',
              }),
            },
          };
          for (const [name, record] of Object.entries(records)) {
            transaction.objectStore(name).add(record);
          }
        };
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          request.result.close();
          resolve();
        };
      });
      sessionStorage.setItem(
        'infinite:tab-draft:' + note.workspaceId + ':' + note.noteId,
        JSON.stringify({
          title: note.title,
          revision: note.revision,
          bodyJson: draft,
        }),
      );
    },
    {
      previousStores,
      obsoletePrecaches,
      unrelatedPrecache,
      note,
      goal,
      sheet,
      log,
      libraryItem,
      pdf,
      theme,
      draft: paragraph('A recovered edit from the previous app.'),
    },
  );

  await page.goto(baseURL + '#/notes/' + note.noteId);
  await expect(page).toHaveTitle('Note · Liminal');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('textbox', { name: 'Note title' })).toHaveValue(
    note.title,
  );
  await expect(page.locator('.tiptap')).toContainText(
    'A recovered edit from the previous app.',
  );
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.goto('#/goals/' + goal.goalId);
  await expect(page.getByRole('heading', { name: goal.title })).toBeVisible();
  await page.goto('#/sheets?view=table&week=2026-11-23');
  await expect(
    page.getByText('Existing reading habit', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('gridcell', {
      name: /Existing reading habit.*Completed/,
    }),
  ).toBeVisible();
  await page.goto('#/library/' + libraryItem.itemId);
  await expect(
    page.getByRole('heading', { name: libraryItem.title }),
  ).toBeVisible();
  await expect(
    page.getByLabel('PDF page 1', { exact: true }).locator('canvas'),
  ).toBeVisible();

  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() => page.evaluate(() => caches.keys()))
    .toEqual(
      expect.arrayContaining([
        unrelatedPrecache,
        'liminal-precache-v2-' + baseURL,
      ]),
    );
  await expect
    .poll(() =>
      page.evaluate(
        async (keys) =>
          (await caches.keys()).filter((key) => keys.includes(key)),
        obsoletePrecaches,
      ),
    )
    .toEqual([]);
  expect(diagnostics).toEqual([]);
});
