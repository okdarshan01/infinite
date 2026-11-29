import AxeBuilder from '@axe-core/playwright';
import { expect, test as base } from '@playwright/test';
import type { Page } from '@playwright/test';

const test = base.extend<{ diagnostics: void }>({
  diagnostics: [
    async ({ context, page, baseURL }, use) => {
      const problems: string[] = [];
      const origin = new URL(baseURL!).origin;
      const observe = (tab: Page) => {
        tab.on('console', (message) => {
          if (message.type() === 'error' || message.type() === 'warning')
            problems.push(message.text());
        });
        tab.on('pageerror', (error) => problems.push(error.message));
        tab.on('request', (request) => {
          if (
            /^https?:/.test(request.url()) &&
            new URL(request.url()).origin !== origin
          )
            problems.push('External request: ' + request.url());
        });
      };
      observe(page);
      context.on('page', observe);
      await use();
      expect(
        problems,
        'Browser warnings, errors and outbound requests',
      ).toEqual([]);
    },
    { auto: true },
  ],
});

const title = (page: Page) => page.getByRole('textbox', { name: 'Note title' });
const body = (page: Page) => page.getByRole('textbox', { name: 'Note body' });
const saved = (page: Page) => page.getByText('Saved', { exact: true });
const rows = (page: Page) => page.getByRole('list', { name: 'Notes results' });

async function startNotes(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'New note' })).toBeVisible();
}

async function createNote(page: Page, name: string, text = '') {
  await page.getByRole('button', { name: 'New note' }).click();
  await expect(title(page)).toBeFocused();
  await title(page).fill(name);
  if (text) await body(page).fill(text);
  await expect(saved(page)).toBeVisible();
}

async function action(page: Page, name: string) {
  await page.getByRole('button', { name: 'Note actions' }).click();
  await page.getByRole('menuitem', { name, exact: true }).click();
}

test('writes a note, reloads the stable link, and recovers a rapid edit before its database write', async ({
  page,
}) => {
  await startNotes(page);
  await createNote(page, 'Synthetic reading', 'An example passage');
  const link = page.url();
  await page.reload();
  await expect(title(page)).toHaveValue('Synthetic reading');
  await expect(body(page)).toHaveText('An example passage');

  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        void navigator.locks.request('infinite-workspace', () => {
          resolve();
          return new Promise<void>(() => {});
        });
      }),
  );
  await title(page).fill('Just edited');
  await body(page).fill('A line typed immediately before reload');
  await expect(page.getByText('Saving…', { exact: true })).toBeVisible();
  page.once('dialog', (dialog) => void dialog.accept());
  await page.reload();
  await expect(page).toHaveURL(link);
  await expect(title(page)).toHaveValue('Just edited');
  await expect(body(page)).toHaveText('A line typed immediately before reload');
  await expect(saved(page)).toBeVisible();
  await page.reload();
  await expect(body(page)).toHaveText('A line typed immediately before reload');
});

test('creates, assigns, filters and deletes folders and tags while preserving the note', async ({
  page,
}) => {
  await startNotes(page);
  const rail = page.getByRole('navigation', { name: 'Note filters' });
  await rail.getByRole('button', { name: 'Add folder' }).click();
  await page.getByRole('textbox', { name: 'Folder name' }).fill('Reading');
  await page.getByRole('button', { name: 'Create folder' }).click();
  await rail.getByRole('button', { name: 'Add tag' }).click();
  await page.getByRole('textbox', { name: 'Tag name' }).fill('Methods');
  await page
    .getByRole('combobox', { name: 'Tag color' })
    .selectOption('neutral');
  await page.getByRole('button', { name: 'Create tag' }).click();
  await createNote(
    page,
    'Methods memo',
    'Placeholder research for a synthetic fixture.',
  );
  await page
    .getByRole('combobox', { name: 'Note folder' })
    .selectOption({ label: 'Reading' });
  await expect(page.getByRole('combobox', { name: 'Note folder' })).toHaveValue(
    /.+/,
  );
  await page
    .getByRole('article', { name: 'Note', exact: true })
    .locator('summary')
    .click();
  await page.getByRole('checkbox', { name: 'Methods' }).click();
  await expect(page.getByRole('checkbox', { name: 'Methods' })).toBeChecked();

  await rail.getByRole('button', { name: 'Reading', exact: true }).click();
  await expect(
    rows(page).getByRole('link', { name: /Methods memo/ }),
  ).toBeVisible();
  await rail.getByRole('button', { name: 'Methods', exact: true }).click();
  await expect(
    rows(page).getByRole('link', { name: /Methods memo/ }),
  ).toBeVisible();
  await rail.getByRole('button', { name: 'Edit tag Methods' }).click();
  await page.getByRole('textbox', { name: 'Tag name' }).fill('Research');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(
    rail.getByRole('button', { name: 'Research', exact: true }),
  ).toBeVisible();

  await rail.getByRole('button', { name: 'Reading', exact: true }).click();
  await rail.getByRole('button', { name: 'Edit folder Reading' }).click();
  await page
    .getByRole('button', { name: 'Delete folder', exact: true })
    .click();
  const confirmation = page.getByRole('dialog', { name: 'Delete folder?' });
  await expect(confirmation.getByText(/move to Unfiled/)).toBeVisible();
  await confirmation
    .getByRole('button', { name: 'Delete folder', exact: true })
    .click();
  await expect(title(page)).toHaveValue('Methods memo');
  await expect(
    rows(page).getByRole('link', { name: /Methods memo/ }),
  ).toBeVisible();
});

test('pins and archives notes, restores Trash, and permanently deletes only after confirmation', async ({
  page,
}) => {
  await startNotes(page);
  await createNote(page, 'Save for later');
  const rail = page.getByRole('navigation', { name: 'Note filters' });
  await action(page, 'Pin note');
  await rail.getByRole('button', { name: 'Pinned', exact: true }).click();
  await expect(
    rows(page).getByRole('link', { name: /Save for later.*Pinned/ }),
  ).toBeVisible();

  await action(page, 'Archive note');
  await expect(
    page.getByRole('heading', { name: 'No pinned notes' }),
  ).toBeVisible();
  await rail.getByRole('button', { name: 'Archived', exact: true }).click();
  await expect(
    rows(page).getByRole('link', { name: /Save for later/ }),
  ).toBeVisible();
  await action(page, 'Unarchive note');
  await action(page, 'Move to Trash');
  const move = page.getByRole('dialog', { name: 'Move note to Trash?' });
  await expect(move.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await move.getByRole('button', { name: 'Move to Trash' }).click();
  await rail.getByRole('button', { name: 'Trash', exact: true }).click();
  const trashed = rows(page).getByRole('link', { name: /Save for later/ });
  await trashed.click();
  await page.getByRole('button', { name: 'Restore note' }).click();
  await expect(title(page)).toHaveValue('Save for later');
  const url = page.url();
  await action(page, 'Move to Trash');
  await page
    .getByRole('dialog', { name: 'Move note to Trash?' })
    .getByRole('button', { name: 'Move to Trash' })
    .click();
  await trashed.click();

  await page.getByRole('button', { name: 'Delete permanently' }).click();
  const deleteDialog = page.getByRole('dialog', {
    name: 'Permanently delete note?',
  });
  await deleteDialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(
    page.getByRole('button', { name: 'Restore note' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Delete permanently' }).click();
  await deleteDialog
    .getByRole('button', { name: 'Delete permanently' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Trash is empty' }),
  ).toBeVisible();
  await page.goto(url);
  await expect(
    page.getByRole('heading', { name: 'Note not found' }),
  ).toBeVisible();
});

test('searches note bodies, opens a title from the global palette, and exports a duplicate', async ({
  page,
}) => {
  await startNotes(page);
  await createNote(
    page,
    'Study methods',
    'A synthetic reference about deliberate practice.',
  );
  await createNote(page, 'Weekly outline', 'An unrelated synthetic sample.');
  const localSearch = page.getByRole('searchbox', { name: 'Search notes' });
  await localSearch.fill('DELIBERATE');
  await expect(rows(page).getByRole('link')).toHaveCount(1);
  await expect(rows(page).locator('mark')).toHaveText('deliberate');
  await localSearch.fill('no matching phrase');
  await expect(
    page.getByRole('heading', { name: 'No matching notes' }),
  ).toBeVisible();

  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Command palette' });
  await dialog.getByRole('combobox').fill('study methods');
  await dialog
    .getByRole('option', { name: 'Study methods', exact: true })
    .click();
  await expect(title(page)).toHaveValue('Study methods');
  await action(page, 'Duplicate note');
  await expect(title(page)).toHaveValue('Study methods (copy)');
  await expect(body(page)).toHaveText(/deliberate practice/);
  const downloading = page.waitForEvent('download');
  await action(page, 'Download Markdown');
  expect((await downloading).suggestedFilename()).toBe(
    'Study methods (copy).md',
  );
});

test('opens, formats, and navigates notes with the keyboard and strips pasted resources', async ({
  page,
}) => {
  await startNotes(page);
  await page.keyboard.press('Control+n');
  await expect(title(page)).toBeFocused();
  await page.keyboard.type('Keyboard notes');
  await body(page).focus();
  await page.keyboard.press('/');
  const inserts = page.getByRole('dialog', { name: 'Insert a block' });
  await expect(
    inserts.getByRole('button', { name: 'Text', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(body(page)).toBeFocused();
  await page.keyboard.type('A synthetic heading');
  await expect(body(page).locator('h1')).toHaveText('A synthetic heading');
  await page.keyboard.press('Enter');
  await body(page).evaluate((element) => {
    const transfer = new DataTransfer();
    transfer.setData('text/plain', 'Synthetic plain text');
    transfer.setData(
      'text/html',
      '<img src="https://example.invalid/pixel"><a href="https://example.invalid/">Synthetic plain text</a>',
    );
    element.dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData: transfer,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await expect(body(page)).toContainText('Synthetic plain text');
  await expect(body(page).locator('img,a')).toHaveCount(0);
  await expect(saved(page)).toBeVisible();

  await page.keyboard.press('Control+k');
  await page
    .getByRole('dialog', { name: 'Command palette' })
    .getByRole('combobox')
    .fill('New note');
  await page.keyboard.press('Enter');
  await expect(title(page)).toBeFocused();
  await title(page).fill('A second note');
  await expect(saved(page)).toBeVisible();
  const list = rows(page).getByRole('link');
  await list.first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(list.nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveValue('Keyboard notes');
});

test('opens the editor on mobile and saves offline', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await startNotes(page);
  await createNote(page, 'Mobile reading', 'An offline synthetic entry.');
  await expect(
    page.getByRole('button', { name: 'Back to notes' }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state))
    .toBe('activated');
  await context.setOffline(true);
  await body(page).fill('Saved while offline');
  await expect(saved(page)).toBeVisible();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(body(page)).toHaveText('Saved while offline');
  await page.getByRole('button', { name: 'Back to notes' }).click();
  await expect(
    rows(page).getByRole('link', { name: /Mobile reading/ }),
  ).toBeVisible();
});

test('updates a clean editor when another tab saves the same note', async ({
  page,
  context,
}) => {
  await startNotes(page);
  await createNote(page, 'Tab one');
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(title(second)).toHaveValue('Tab one');
  await title(page).fill('Updated in the first tab');
  await expect(saved(page)).toBeVisible();
  await expect(title(second)).toHaveValue('Updated in the first tab');
  await expect(
    second.getByRole('status').filter({ hasText: 'Updated from another tab' }),
  ).toBeVisible();
});

for (const theme of ['light', 'dark'] as const) {
  test(
    'has zero axe violations in the Notes editor, organizer, and mobile list in ' +
      theme,
    async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await startNotes(page);
      await createNote(page, 'Accessible notes', 'A synthetic paragraph.');
      expect(
        (await new AxeBuilder({ page }).analyze()).violations,
        'editor',
      ).toEqual([]);
      await page.getByRole('button', { name: 'Add folder' }).click();
      expect(
        (await new AxeBuilder({ page }).analyze()).violations,
        'folder dialog',
      ).toEqual([]);
      await page.keyboard.press('Escape');
      await page.setViewportSize({ width: 320, height: 780 });
      await page.getByRole('button', { name: 'Back to notes' }).click();
      await expect(rows(page)).toBeVisible();
      expect(
        (await new AxeBuilder({ page }).analyze()).violations,
        'mobile list',
      ).toEqual([]);
    },
  );
}

async function seedNotes(page: Page, count: number) {
  await page.evaluate(
    (size) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('infinite-workspace');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const database = open.result;
          const transaction = database.transaction(
            ['deviceMeta', 'notes'],
            'readwrite',
          );
          const active = transaction.objectStore('deviceMeta').get('device');
          active.onsuccess = () => {
            const workspaceId = active.result.activeWorkspaceId;
            const notes = transaction.objectStore('notes');
            for (let index = 0; index < size; index += 1) {
              const id = String(index).padStart(4, '0');
              const plainText =
                'Synthetic example ' + id + ' for the Notes performance check.';
              notes.add({
                workspaceId,
                noteId: 'fixture-' + id,
                title: 'Synthetic memo ' + id,
                plainText,
                bodyJson: {
                  type: 'doc',
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: plainText }],
                    },
                  ],
                },
                createdAt: '2026-11-29T00:00:00Z',
                updatedAt: '2026-11-29T00:00:00Z',
                createdOn: '2026-11-29',
                revision: 0,
                folderId: null,
                tagIds: [],
                pinned: false,
                archived: false,
                trashedAt: null,
              });
            }
          };
          transaction.oncomplete = () => {
            database.close();
            resolve();
          };
          transaction.onerror = () => {
            database.close();
            reject(transaction.error);
          };
        };
      }),
    count,
  );
}

test('searches 1,050 synthetic notes within the warm search budget', async ({
  page,
}, testInfo) => {
  await startNotes(page);
  await seedNotes(page, 1050);
  await page.reload();
  await expect(rows(page).getByRole('link')).toHaveCount(60);
  const elapsed: number[] = [];
  for (let index = 1000; index < 1020; index += 1) {
    const target = 'Synthetic memo ' + index;
    elapsed.push(
      await page.evaluate(
        (text) =>
          new Promise<number>((resolve) => {
            const input =
              document.querySelector<HTMLInputElement>('input[type=search]')!;
            const start = performance.now();
            const observer = new MutationObserver(() => {
              const result = document.querySelectorAll(
                'ul[aria-label="Notes results"] > li',
              );
              if (
                result.length !== 1 ||
                !result[0].textContent?.startsWith(text)
              )
                return;
              observer.disconnect();
              resolve(performance.now() - start);
            });
            observer.observe(document.querySelector('main')!, {
              subtree: true,
              childList: true,
              characterData: true,
            });
            Object.getOwnPropertyDescriptor(
              HTMLInputElement.prototype,
              'value',
            )!.set!.call(input, text);
            input.dispatchEvent(new Event('input', { bubbles: true }));
          }),
        target,
      ),
    );
  }
  elapsed.sort((left, right) => left - right);
  const p95 = elapsed[18];
  await testInfo.attach('search-performance', {
    body: JSON.stringify({ count: 1050, p95, elapsed }),
    contentType: 'application/json',
  });
  console.log(
    'Notes search p95 for 1,050 synthetic notes: ' + p95.toFixed(1) + ' ms',
  );
  expect(p95).toBeLessThan(150);
});
