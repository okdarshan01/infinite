import AxeBuilder from '@axe-core/playwright';
import { expect, test as base } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const test = base.extend<{ diagnostics: void }>({
  diagnostics: [
    async ({ context, page, baseURL }, use) => {
      const problems: string[] = [];
      const origin = new URL(baseURL!).origin;
      function record(tab: Page) {
        tab.on('console', (message) => {
          if (['warning', 'error'].includes(message.type()))
            problems.push(message.text());
        });
        tab.on('pageerror', (error) => problems.push(error.message));
        tab.on('request', (request) => {
          const url = new URL(request.url());
          if (/^https?:$/.test(url.protocol) && url.origin !== origin)
            problems.push('Off-origin request: ' + url.href);
        });
      }
      record(page);
      context.on('page', record);
      await use();
      expect(
        problems,
        'Browser warnings, errors, and off-origin requests',
      ).toEqual([]);
    },
    { auto: true },
  ],
});

test.use({ locale: 'en-US', timezoneId: 'UTC' });

async function start(page: Page, clock = true) {
  if (clock)
    await page.clock.install({ time: new Date('2026-11-29T13:00:00Z') });
  await page.goto('./#/habits');
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Habits', exact: true }),
  ).toBeVisible();
}

async function addHabit(page: Page, title: string) {
  await page.getByRole('button', { name: 'New habit', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'New habit' });
  await form.getByLabel('Habit title').fill(title);
  await form.getByLabel('Start date').fill('2026-11-20');
  await form.getByRole('button', { name: 'Create habit' }).click();
  await expect(
    page.getByRole('heading', { name: title, exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Back to Habits', exact: true }).click();
}

const name = 'Weekly habit check-ins';
const grid = (page: Page) => page.getByRole('grid', { name });
const cell = (page: Page, title: string, date: string) =>
  grid(page).getByRole('gridcell', {
    name: new RegExp(title + ' · ' + date + ' · '),
  });

async function clipboard(
  page: Page,
  command: 'copy' | 'cut' | 'paste',
  source = '',
) {
  return grid(page).evaluate(
    (element, { command, source }) => {
      const data = new DataTransfer();
      if (command === 'paste') {
        data.setData('text/plain', source);
        data.setData('text/html', '<b>Ignored HTML</b>');
      }
      element.dispatchEvent(
        new ClipboardEvent(command, {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
        }),
      );
      return data.getData('text/plain');
    },
    { command, source },
  );
}

test('edits a historical range with the keyboard, copies and pastes, and reverses overlapping changes', async ({
  page,
}) => {
  await start(page);
  await addHabit(page, 'Alpha reading');
  await addHabit(page, 'Beta practice');
  await page.getByRole('link', { name: 'Open check-in table' }).click();
  const first = cell(page, 'Alpha reading', 'Monday, November 23');
  const second = cell(page, 'Alpha reading', 'Tuesday, November 24');
  await first.click();
  await grid(page).press('Shift+ArrowRight');
  await expect(first).toHaveAttribute('aria-selected', 'true');
  await expect(second).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Mark complete' }).click();
  await expect(second).toContainText('Completed');
  expect(await clipboard(page, 'copy')).toBe('Completed\tCompleted');

  await first.click();
  await clipboard(page, 'paste', 'Skipped');
  await expect(first).toContainText('Skipped');
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await undo.click();
  await expect(first).toContainText('Completed');
  await undo.click();
  await expect(first).toContainText('Open');
  await expect(second).toContainText('Open');
  const redo = page.getByRole('button', { name: 'Redo', exact: true });
  await redo.click();
  await expect(second).toContainText('Completed');
  await redo.click();
  await expect(first).toContainText('Skipped');

  const beta = cell(page, 'Beta practice', 'Monday, November 23');
  const betaSecond = cell(page, 'Beta practice', 'Tuesday, November 24');
  await beta.click();
  await clipboard(page, 'paste', 'Completed\t=example');
  await expect(page.getByRole('alert')).toContainText('Paste check-ins');
  await expect(beta).toContainText('Open');
  await clipboard(page, 'paste', 'Completed\tSkipped');
  await expect(betaSecond).toContainText('Skipped');
  expect(await grid(page).getByText('Ignored HTML').count()).toBe(0);
  await betaSecond.click();
  expect(await clipboard(page, 'cut')).toBe('Skipped');
  await expect(betaSecond).toContainText('Open');
  await undo.click();
  await expect(betaSecond).toContainText('Skipped');
  await beta.click();
  await grid(page).press('F2');
  const note = page.getByRole('dialog', { name: 'Log a check-in' });
  await note.getByLabel('Check-in note').fill('Reviewed the next chapter.');
  await note.getByRole('button', { name: 'Save check-in' }).click();
  await expect(note).toHaveCount(0);
  await beta.click();
  await grid(page).press('F2');
  await expect(note.getByLabel('Check-in note')).toHaveValue(
    'Reviewed the next chapter.',
  );
  await note.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.reload();
  await expect(first).toContainText('Skipped');
  await expect(betaSecond).toContainText('Skipped');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('keeps the list route, filters and exports the table, and syncs a check-in offline', async ({
  page,
  context,
}) => {
  await start(page);
  await addHabit(page, 'Beta practice');
  await addHabit(page, 'Alpha reading');
  await page.getByRole('link', { name: 'Open check-in table' }).click();
  await page.getByLabel('Sort by').selectOption('ascending');
  await expect(grid(page).getByRole('rowheader').first()).toContainText(
    'Alpha reading',
  );
  await grid(page).press('Control+f');
  await expect(
    page.getByRole('searchbox', { name: 'Find habits' }),
  ).toBeFocused();
  await page.getByRole('searchbox', { name: 'Find habits' }).fill('Alpha');
  await expect(grid(page).getByRole('rowheader')).toHaveCount(1);
  await page.getByRole('button', { name: 'Export week' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export check-in table' });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await dialog
    .getByRole('checkbox', { name: 'Include a UTF-8 BOM for Excel' })
    .check();
  const downloading = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download CSV' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('habit-check-ins-2026-11-23.csv');
  const csv = await readFile(await download.path(), 'utf8');
  expect(csv.startsWith('\uFEFF')).toBe(true);
  expect(csv).toContain('Alpha reading');
  expect(csv).not.toContain('Beta practice');
  const freeze = page.getByRole('checkbox', { name: 'Freeze header' });
  await freeze.click();
  await expect(freeze).not.toBeChecked();

  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);
  const other = await context.newPage();
  await other.clock.install({ time: new Date('2026-11-29T13:00:00Z') });
  await other.goto(page.url());
  await expect(grid(other)).toBeVisible();
  await context.setOffline(true);
  const alpha = cell(page, 'Alpha reading', 'Monday, November 23');
  await alpha.getByRole('checkbox').click();
  await expect(
    cell(other, 'Alpha reading', 'Monday, November 23'),
  ).toContainText('Completed');
  await page.reload();
  await expect(alpha).toContainText('Completed');
  await expect(freeze).not.toBeChecked();
  await page.getByRole('link', { name: 'Back to Habits list' }).click();
  await expect(
    page.getByRole('heading', { name: 'Habits', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Alpha reading', exact: true }),
  ).toBeVisible();
});

test('reflows on a narrow dark viewport and opens the table from workspace search', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await start(page);
  await page.getByRole('link', { name: 'Open check-in table' }).click();
  await expect(
    page.getByRole('heading', { name: 'Start a first habit' }),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('link', { name: 'Back to Habits list' }).click();
  await addHabit(page, 'Practice an outline');
  await page.goto('#/search');
  await page
    .getByRole('searchbox', { name: 'Search workspace' })
    .fill('check-in table');
  await page
    .getByRole('region', { name: 'Habits search results' })
    .getByRole('link', { name: 'Habits check-in table' })
    .click();
  await expect(grid(page)).toBeVisible();
  await grid(page).press('Home');
  await grid(page).press('Space');
  await expect(
    cell(page, 'Practice an outline', 'Monday, November 23'),
  ).toContainText('Completed');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

if (process.env.liminal_sheets_perf === '1') {
  test('@performance scrolls 5,000 habits with a bounded seven-day grid', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await start(page, false);
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('infinite-workspace');
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            const transaction = db.transaction(
              ['deviceMeta', 'sheets', 'habitLogs'],
              'readwrite',
            );
            const request = transaction.objectStore('deviceMeta').get('device');
            request.onsuccess = () => {
              const workspaceId = request.result.activeWorkspaceId;
              const sheetId = 'synthetic';
              const date = new Date().toISOString();
              const day = date.slice(0, 10);
              const habits = Array.from({ length: 5_000 }, (_, index) => ({
                habitId: 'habit-' + index,
                title:
                  'Synthetic practice ' + String(index + 1).padStart(4, '0'),
                startOn: '2026-01-01',
                createdOn: '2026-01-01',
                status: 'active',
                revision: 0,
                links: [],
                schedules: [
                  { effectiveOn: '2026-01-01', rule: { kind: 'daily' } },
                ],
              }));
              transaction.objectStore('sheets').put({
                workspaceId,
                sheetId,
                title: 'Habits',
                kind: 'habits',
                habits,
                frozenHeader: true,
                revision: 0,
                createdAt: date,
                updatedAt: date,
              });
              const logs = transaction.objectStore('habitLogs');
              for (const { habitId } of habits.slice(0, 2500))
                logs.put({
                  workspaceId,
                  sheetId,
                  habitId,
                  localDate: day,
                  checkedAt: date,
                  state: 'completed',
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
    await page.goto('#/habits?view=table');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(grid(page)).toHaveAttribute('aria-rowcount', '5001');
    await expect(
      grid(page).getByRole('rowheader', { name: 'Synthetic practice 0001' }),
    ).toBeVisible();
    const initial = await page.evaluate(() => Math.round(performance.now()));
    let visible = await grid(page).getByRole('row').count();
    const moves = [];
    for (const fraction of [0.2, 0.45, 0.8, 1]) {
      const before = await grid(page)
        .getByRole('rowheader')
        .first()
        .textContent();
      await grid(page).evaluate((element, amount) => {
        performance.mark('sheet-scroll');
        element.scrollTop =
          (element.scrollHeight - element.clientHeight) * amount;
      }, fraction);
      await expect(grid(page).getByRole('rowheader').first()).not.toHaveText(
        before!,
      );
      moves.push(
        await page.evaluate(() =>
          Math.round(
            performance.measure('sheet-move', 'sheet-scroll').duration,
          ),
        ),
      );
      visible = Math.max(visible, await grid(page).getByRole('row').count());
    }
    await expect(
      grid(page).getByRole('rowheader', { name: 'Synthetic practice 5000' }),
    ).toBeVisible();
    expect(visible).toBeLessThanOrEqual(25);
    console.log(
      'Habit table, 5000 rows, first view: ' +
        initial +
        ' ms, scroll: ' +
        moves.join(', ') +
        ' ms, max mounted rows: ' +
        visible,
    );
  });
}

test('redirects old habit list, table and detail URLs with their parameters', async ({
  page,
}) => {
  await start(page);
  await addHabit(page, 'Legacy reading');
  await page.getByRole('link', { name: 'Legacy reading', exact: true }).click();
  await expect(page).toHaveURL(/#\/habits\/[^/]+$/);
  const detail = page.url();
  await page.goto(detail.replace('#/habits/', '#/sheets/'));
  await expect(page).toHaveURL(detail);
  await page.goto('#/sheets?view=table&week=2026-11-23');
  await expect(page).toHaveURL(/#\/habits\?view=table&week=2026-11-23$/);
  await expect(grid(page)).toBeVisible();
  await page.goto('#/sheets');
  await expect(page).toHaveURL(/#\/habits$/);
});
