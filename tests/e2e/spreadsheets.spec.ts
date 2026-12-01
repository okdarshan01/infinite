import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, test as base } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const test = base.extend<{ diagnostics: void }>({
  diagnostics: [
    async ({ context, page, baseURL }, use) => {
      const issues: string[] = [];
      const origin = new URL(baseURL!).origin;
      function watch(tab: Page) {
        tab.on('pageerror', (reason) => issues.push(reason.message));
        tab.on('console', (entry) => {
          if (entry.type() === 'warning' || entry.type() === 'error')
            issues.push(entry.text());
        });
      }
      watch(page);
      context.on('page', watch);
      context.on('request', (request) => {
        const url = new URL(request.url());
        if (/^https?:$/.test(url.protocol) && url.origin !== origin)
          issues.push(url.href);
      });
      await use();
      expect(
        issues,
        'Browser warnings, errors and off-origin requests',
      ).toEqual([]);
    },
    { auto: true },
  ],
});

async function start(page: Page) {
  await page.goto('./#/sheets/all');
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Sheets', exact: true }),
  ).toBeVisible();
}

async function create(page: Page, name = 'Study planner') {
  await page.getByRole('button', { name: 'New sheet', exact: true }).click();
  await page.getByRole('button', { name, exact: true }).click();
  const grid = page.getByRole('grid');
  await expect(grid).toBeVisible();
  return grid;
}

function cell(grid: Locator, address: string) {
  return grid.getByRole('gridcell', {
    name: new RegExp('^' + address + '(?:,|$)'),
  });
}

async function clipboard(
  grid: Locator,
  command: 'copy' | 'cut' | 'paste',
  source = '',
) {
  return grid.evaluate(
    (element, { command, source }) => {
      const data = new DataTransfer();
      if (command === 'paste') {
        data.setData('text/plain', source);
        data.setData('text/html', '<p>Ignored HTML</p>');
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

test('edits or pastes cells and navigates and undoes structural changes with the keyboard', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await start(page);
  const grid = await create(page);
  await grid.focus();
  await grid.press('F2');
  await page
    .getByRole('textbox', { name: 'Edit cell A1' })
    .fill('Rapid study draft');
  await page.reload();
  await expect(cell(grid, 'A1')).toHaveText('Rapid study draft');
  await grid.focus();
  await grid.press('Control+Home');
  await grid.press('Shift+ArrowRight');
  expect(await clipboard(grid, 'copy')).toBe('Rapid study draft\t2026-12-07');
  await grid.press('Control+c');
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe('Rapid study draft\t2026-12-07');
  await grid.press('ArrowDown');
  await grid.press('Home');
  await clipboard(
    grid,
    'paste',
    'Synthetic topic\t2026-12-09\nMore study\t2026-12-10',
  );
  await expect(cell(grid, 'A2')).toHaveText('Synthetic topic');
  await grid.press('Control+z');
  await expect(cell(grid, 'A2')).toHaveText('Sample: Scientific notation');
  await grid.press('Control+Shift+z');
  await expect(cell(grid, 'A3')).toHaveText('More study');

  await grid.press('Control+f');
  await page
    .getByRole('searchbox', { name: 'Find cell text' })
    .fill('More study');
  await page.getByRole('button', { name: 'Next match' }).click();
  await expect(page.getByText('1 match · A3')).toBeVisible();
  await page.getByRole('button', { name: 'Close find' }).click();
  await expect(grid).toBeFocused();
  await page.getByRole('button', { name: 'Rows', exact: true }).click();
  await page.getByRole('button', { name: 'Insert row below' }).click();
  await expect(grid).toHaveAttribute('aria-rowcount', '32');
  await page.getByRole('button', { name: 'Delete row', exact: true }).click();
  await expect(grid).toHaveAttribute('aria-rowcount', '31');
  await page.getByRole('button', { name: 'Columns', exact: true }).click();
  await page.getByRole('button', { name: 'Insert column after' }).click();
  await expect(grid).toHaveAttribute('aria-colcount', '6');
  await page
    .getByRole('button', { name: 'Delete column', exact: true })
    .click();
  await expect(grid).toHaveAttribute('aria-colcount', '5');
  await page
    .getByRole('spinbutton', { name: 'Column width in pixels' })
    .fill('195');
  await page.getByRole('button', { name: 'Apply column details' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(
    page.getByText('All changes saved on this device.'),
  ).toBeVisible();
});

test('parses a CSV, safely exports it, filters, and excludes cell values from workspace search', async ({
  page,
}) => {
  await start(page);
  await page.getByRole('button', { name: 'Import CSV' }).click();
  await page.getByLabel('CSV file', { exact: true }).setInputFiles({
    name: 'Synthetic table.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'Topic;Amount\r\nHidden cell sentinel;5\r\n=2+2;15\r\nAnother sample;7\r\n',
    ),
  });
  await expect(
    page.getByText('3 data rows · 2 columns · Semicolon delimiter'),
  ).toBeVisible();
  await expect(
    page.getByRole('combobox', { name: 'Type for column B' }),
  ).toHaveValue('number');
  await page.getByRole('button', { name: 'Import sheet' }).click();
  const grid = page.getByRole('grid');
  await expect(cell(grid, 'A1')).toHaveText('Hidden cell sentinel');
  await page.getByRole('button', { name: 'Sort and filter' }).click();
  await page
    .getByRole('combobox', { name: 'Column', exact: true })
    .selectOption('1');
  await page.getByLabel('Sort direction').selectOption('desc');
  await page.getByRole('button', { name: 'Sort rows' }).click();
  await expect(cell(grid.getByRole('row').nth(1), 'A2')).toHaveText('=2+2');
  await page.getByLabel('Filter rule').selectOption('greater');
  await page.getByLabel('Filter value').fill('10');
  await page.getByRole('button', { name: 'Apply filter' }).click();
  await expect(grid.getByRole('row')).toHaveCount(2);
  await page.getByRole('button', { name: 'Show all rows' }).click();
  await expect(cell(grid, 'A1')).toHaveText('Hidden cell sentinel');

  await page.getByRole('button', { name: 'Export sheet' }).click();
  await page.getByLabel('Add a UTF-8 marker for Excel').check();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download CSV' }).click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toBe('Synthetic table.csv');
  expect(await readFile((await file.path())!, 'utf8')).toContain(
    "\uFEFFTopic,Amount\r\nHidden cell sentinel,5\r\n'=2+2,15",
  );

  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog');
  await palette.getByRole('combobox').fill('Hidden cell sentinel');
  await expect(
    palette.getByText('Synthetic table', { exact: true }),
  ).toHaveCount(0);
  await palette.getByRole('combobox').fill('Synthetic table');
  await expect(
    palette.getByText('Synthetic table', { exact: true }),
  ).toBeVisible();
});

test('synchronizes saved cells and protects overlapping drafts in a second tab', async ({
  page,
  context,
}) => {
  await start(page);
  const grid = await create(page, 'Blank sheet');
  const second = await context.newPage();
  await second.goto(page.url());
  const otherGrid = second.getByRole('grid');
  await expect(otherGrid).toBeVisible();

  await cell(grid, 'A1').dblclick();
  await page.getByRole('textbox', { name: 'Edit cell A1' }).fill('Synced text');
  await page.getByRole('textbox', { name: 'Edit cell A1' }).press('Enter');
  await expect(cell(otherGrid, 'A1')).toHaveText('Synced text');

  await cell(otherGrid, 'A1').dblclick();
  await second
    .getByRole('textbox', { name: 'Edit cell A1' })
    .fill('Parallel draft');
  await cell(grid, 'A1').dblclick();
  await page
    .getByRole('textbox', { name: 'Edit cell A1' })
    .fill('Saved in first tab');
  await page.getByRole('textbox', { name: 'Edit cell A1' }).press('Enter');
  await expect(
    second.getByText('This sheet changed in another tab.', { exact: false }),
  ).toBeVisible();
  await second.getByRole('button', { name: 'Save edits as copy' }).click();
  await expect(cell(otherGrid, 'A1')).toHaveText('Parallel draft');
  await expect(cell(grid, 'A1')).toHaveText('Saved in first tab');
});

for (const theme of ['light', 'dark'] as const) {
  test(
    'keeps the catalog and editor accessible in ' + theme,
    async ({ page, context }) => {
      await page.emulateMedia({ colorScheme: theme });
      if (theme === 'dark')
        await page.setViewportSize({ width: 390, height: 800 });
      await start(page);
      const axe = () =>
        new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze();
      expect((await axe()).violations).toEqual([]);
      const grid = await create(page, 'Reading log');
      await expect(cell(grid, 'A1')).toHaveText(
        'Sample: A Field Guide to Clouds',
      );
      expect((await axe()).violations).toEqual([]);
      await page.getByRole('button', { name: 'Formula help' }).click();
      await page
        .getByRole('searchbox', { name: 'Search functions' })
        .fill('SUM');
      await expect(
        page.getByText('SUM(number, …)', { exact: true }),
      ).toBeVisible();
      expect((await axe()).violations).toEqual([]);
      await page.keyboard.press('Escape');
      await expect
        .poll(() =>
          page.evaluate(() => navigator.serviceWorker.controller?.state),
        )
        .toBe('activated');
      await context.setOffline(true);
      await page.reload();
      await expect(cell(grid, 'A1')).toHaveText(
        'Sample: A Field Guide to Clouds',
      );
      await grid.focus();
      await grid.press('Control+Home');
      await grid.press('F2');
      const input = page.getByRole('textbox', { name: 'Edit cell A1' });
      await input.fill('="Saved offline"');
      await input.press('Enter');
      await expect(
        page.getByText('All changes saved on this device.'),
      ).toBeVisible();
      await page.reload();
      await expect(cell(grid, 'A1')).toHaveText('Saved offline');
    },
  );
}

test('keeps a linked sheet label after moving it to Trash and deleting it', async ({
  page,
}) => {
  await start(page);
  await create(page, 'Study planner');
  await page.getByRole('link', { name: 'Goals', exact: true }).click();
  await page.getByRole('button', { name: 'New goal', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'New goal' });
  await form.getByLabel('Goal title').fill('Synthetic study goal');
  await form.getByLabel('Target date').fill('2030-01-01');
  await form
    .getByRole('button', { name: 'Link a note, PDF, or sheet' })
    .click();
  await form
    .getByRole('searchbox', { name: 'Find a note, PDF, or sheet' })
    .fill('Study planner');
  await form.getByRole('button', { name: 'Sheet · Study planner' }).click();
  await form.getByRole('button', { name: 'Create goal' }).click();
  await expect(
    page.getByRole('link', { name: 'Sheet · Study planner' }),
  ).toBeVisible();
  const goalUrl = page.url();

  await page.getByRole('link', { name: 'Sheets', exact: true }).click();
  await page
    .getByRole('button', { name: 'Trash Study planner', exact: true })
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Move to Trash' })
    .click();
  await page.getByRole('combobox', { name: 'Location' }).selectOption('trash');
  await page.getByRole('button', { name: 'Delete Study planner' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Delete permanently' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Your trash is empty' }),
  ).toBeVisible();
  await page.goto(goalUrl);
  await expect(
    page.getByText('Sheet · Study planner · No longer available'),
  ).toBeVisible();
});

if (process.env.liminal_sheet_perf === '1') {
  test('measures CSV import, scroll, open, and save on a 5,000 × 50 sheet @performance', async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    await start(page);
    const cdp = await context.newCDPSession(page);
    const heap = async () =>
      (await cdp.send('Runtime.getHeapUsage')).usedSize / 1024 ** 2;
    await cdp.send('HeapProfiler.collectGarbage');
    const baseline = await heap();
    const fields = Array.from({ length: 50 }, (_, column) => 'Field ' + column);
    const records = Array.from({ length: 5000 }, (_, row) =>
      fields.map((_, column) => String(row * 50 + column)).join(','),
    );
    await page.getByRole('button', { name: 'Import CSV' }).click();
    const parseStart = performance.now();
    await page.getByLabel('CSV file', { exact: true }).setInputFiles({
      name: 'Synthetic 5000 by 50.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from([fields.join(','), ...records].join('\n')),
    });
    await expect(
      page.getByText('5,000 data rows · 50 columns · Comma delimiter'),
    ).toBeVisible();
    const parseMs = performance.now() - parseStart;
    const importStart = performance.now();
    await page.getByRole('button', { name: 'Import sheet' }).click();
    const grid = page.getByRole('grid', {
      name: 'Synthetic 5000 by 50 spreadsheet',
    });
    await expect(cell(grid, 'A1')).toBeVisible();
    const importMs = performance.now() - importStart;
    const opening = performance.now();
    await page.reload();
    await expect(cell(grid, 'A1')).toBeVisible();
    const openMs = performance.now() - opening;
    const scroll = await grid.evaluate(async (element) => {
      const times: number[] = [];
      let mountedCells = 0;
      for (let step = 0; step < 65; step++) {
        const start = performance.now();
        element.scrollTop =
          ((element.scrollHeight - element.clientHeight) * step) / 64;
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        times.push(performance.now() - start);
        mountedCells = Math.max(
          mountedCells,
          element.querySelectorAll('[role=gridcell]').length,
        );
      }
      return { p95TwoFramesMs: times.sort((a, b) => a - b)[61], mountedCells };
    });
    const save = performance.now();
    await grid.press('Control+End');
    await grid.press('F2');
    const last = page.getByRole('textbox', { name: 'Edit cell AX5000' });
    await last.fill('Final synthetic value');
    await last.press('Enter');
    await expect(
      page.getByText('All changes saved on this device.'),
    ).toBeVisible();
    const saveMs = performance.now() - save;
    await cdp.send('HeapProfiler.collectGarbage');
    const loaded = await heap();
    console.log(
      JSON.stringify({
        baselineHeapMiB: baseline,
        loadedHeapMiB: loaded,
        parseMs,
        importMs,
        openMs,
        saveMs,
        ...scroll,
      }),
    );
    expect(scroll.mountedCells).toBeLessThan(2000);
    await page.reload();
    await grid.press('Control+End');
    await expect(cell(grid, 'AX5000')).toHaveText('Final synthetic value');
    await cdp.detach();
  });
}

async function setCell(
  page: Page,
  grid: Locator,
  address: string,
  raw: string,
) {
  await cell(grid, address).dblclick();
  const input = page.getByRole('textbox', { name: 'Edit cell ' + address });
  await input.fill(raw);
  await input.press('Enter');
}

test('calculates template totals, edits with autocomplete and references, and rewrites structural edits', async ({
  page,
}) => {
  await start(page);
  const grid = await create(page, 'Budget tracker');
  await expect(cell(grid, 'B3')).toHaveText('50');
  await expect(cell(grid, 'C3')).toHaveText('43');
  await expect(cell(grid, 'D3')).toHaveText('7');
  await setCell(page, grid, 'B1', '80');
  await expect(cell(grid, 'B3')).toHaveText('90');

  await cell(grid, 'D4').click();
  const bar = page.getByRole('textbox', { name: 'Formula bar' });
  await bar.fill('=SU');
  await expect(page.getByRole('option', { name: /^SUM\(/ })).toBeVisible();
  await bar.press('Enter');
  await expect(bar).toHaveValue('=SUM(');
  await cell(grid, 'B1').click();
  await cell(grid, 'B2').click({ modifiers: ['Shift'] });
  await expect(bar).toHaveValue('=SUM(B1:B2');
  await expect(cell(grid, 'B1')).toHaveAttribute('data-referenced', 'true');
  await expect(cell(grid, 'B2')).toHaveAttribute('data-referenced', 'true');
  await bar.press('End');
  await page.keyboard.insertText(')');
  await expect(page.getByText('Matching parentheses')).toBeVisible();
  await bar.press('Enter');
  await expect(cell(grid, 'D4')).toHaveText('90');

  await cell(grid, 'B1').click();
  await page.getByRole('button', { name: 'Rows', exact: true }).click();
  await page.getByRole('button', { name: 'Insert row below' }).click();
  await expect(cell(grid, 'D5')).toHaveText('90');
  await cell(grid, 'D5').click();
  await expect(bar).toHaveValue('=SUM(B1:B3)');
  await cell(grid, 'B2').click();
  await page.getByRole('button', { name: 'Delete row', exact: true }).click();
  await expect(cell(grid, 'D4')).toHaveText('90');

  await cell(grid, 'B1').click();
  await page.getByRole('button', { name: 'Columns', exact: true }).click();
  await page.getByRole('button', { name: 'Insert column after' }).click();
  await expect(cell(grid, 'E4')).toHaveText('90');
  await page
    .getByRole('button', { name: 'Delete column', exact: true })
    .click();
  await expect(cell(grid, 'D4')).toHaveText('#REF!');
  await cell(grid, 'D4').click();
  await expect(
    page.getByText(
      'This reference points outside the sheet or to a deleted cell.',
      { exact: false },
    ),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(cell(grid, 'E4')).toHaveText('90');
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(cell(grid, 'D4')).toHaveText('#REF!');

  await setCell(page, grid, 'A1', '=A1');
  await expect(cell(grid, 'A1')).toHaveText('#CIRC!');
  await setCell(page, grid, 'A1', '=SUM(');
  await expect(cell(grid, 'A1')).toHaveText('#ERROR!');
  await page.reload();
  await expect(cell(grid, 'A1')).toHaveText('#ERROR!');
});

async function cellClipboard(
  grid: Locator,
  command: 'copy' | 'cut' | 'paste',
  payload: Record<string, string> = {},
) {
  return grid.evaluate(
    (element, { command, payload }) => {
      const clipboardData = new DataTransfer();
      for (const [name, text] of Object.entries(payload))
        clipboardData.setData(name, text);
      element.dispatchEvent(
        new ClipboardEvent(command, {
          clipboardData,
          bubbles: true,
          cancelable: true,
        }),
      );
      return Object.fromEntries(
        clipboardData.types.map((name) => [name, clipboardData.getData(name)]),
      );
    },
    { command, payload },
  );
}

test('copies, cuts, fills and recovers formula drafts by keyboard and across tabs', async ({
  page,
  context,
}) => {
  await start(page);
  const grid = await create(page, 'Blank sheet');
  await grid.focus();
  await clipboard(grid, 'paste', '3\t=A1+$A$1\n4\n5');
  await expect(cell(grid, 'B1')).toHaveText('6');
  await grid.press('ArrowRight');
  await grid.press('Shift+ArrowDown');
  await grid.press('Shift+ArrowDown');
  await grid.press('Control+d');
  await expect(cell(grid, 'B3')).toHaveText('8');
  await grid.press('Control+z');
  await expect(cell(grid, 'B3')).toBeEmpty();
  await grid.press('Control+y');
  await expect(cell(grid, 'B3')).toHaveText('8');
  await grid.press('Control+Home');
  await grid.press('ArrowRight');
  const copied = await cellClipboard(grid, 'copy');
  await grid.press('ArrowDown');
  await grid.press('ArrowRight');
  await cellClipboard(grid, 'paste', copied);
  await expect(cell(grid, 'C2')).toHaveText('10');
  const cut = await cellClipboard(grid, 'cut');
  await grid.press('ArrowDown');
  await cellClipboard(grid, 'paste', cut);
  await expect(cell(grid, 'C3')).toHaveText('10');
  await expect(cell(grid, 'C2')).toBeEmpty();

  await grid.press('Control+Home');
  await grid.press('ArrowRight');
  await grid.press('Shift+ArrowRight');
  await grid.press('Control+r');
  await expect(cell(grid, 'C1')).toHaveText('9');
  await grid.press('Control+z');
  await expect(cell(grid, 'C1')).toBeEmpty();
  await grid.press('Control+y');
  await expect(cell(grid, 'C1')).toHaveText('9');

  await grid.press('Control+Home');
  await grid.press('F2');
  await page.getByRole('textbox', { name: 'Edit cell A1' }).fill('=11');
  await page.reload();
  await expect(cell(grid, 'B1')).toHaveText('22');
  const second = await context.newPage();
  await second.goto(page.url());
  const secondGrid = second.getByRole('grid');
  await expect(cell(secondGrid, 'B1')).toHaveText('22');
  await setCell(page, grid, 'A1', '6');
  await expect(cell(secondGrid, 'B1')).toHaveText('12');
});

test('imports formulas only by choice and exports calculated values or protected raw formulas', async ({
  page,
}) => {
  await start(page);
  await page.getByRole('button', { name: 'Import CSV' }).click();
  await page.getByLabel('CSV file', { exact: true }).setInputFiles({
    name: 'Synthetic formulas.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Sample,Result,Text\r\n3,=A1*2,\r\n5,=A2*2,\r\n'),
  });
  const option = page.getByLabel('Treat cells starting with = as formulas');
  await expect(option).not.toBeChecked();
  await option.check();
  await page.getByRole('button', { name: 'Import sheet' }).click();
  const grid = page.getByRole('grid');
  await expect(cell(grid, 'B1')).toHaveText('6');

  await setCell(
    page,
    grid,
    'C1',
    '="<img src=https://example.invalid/formula>"',
  );
  await expect(cell(grid, 'C1')).toHaveText(
    '<img src=https://example.invalid/formula>',
  );
  expect(await grid.locator('img').count()).toBe(0);
  await setCell(page, grid, 'C2', "'=leave as text");
  await expect(cell(grid, 'C2')).toHaveText('=leave as text');

  for (const mode of ['values', 'formulas']) {
    await page.getByRole('button', { name: 'Export sheet' }).click();
    await page
      .getByRole('combobox', { name: 'Formula cells' })
      .selectOption(mode);
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download CSV' }).click();
    const file = await waiting;
    const csv = await readFile((await file.path())!, 'utf8');
    expect(csv).toContain(mode === 'values' ? '\r\n3,6,' : "\r\n3,'=A1*2,");
    expect(csv).toContain("'=leave as text");
  }
});

if (process.env.liminal_formula_perf === '1') {
  test('measures opening and editing a dense 5,000-formula chain @formula-performance', async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    await start(page);
    await page.evaluate(async () => {
      const open = indexedDB.open('infinite-workspace');
      await new Promise<void>((resolve, reject) => {
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(
            ['deviceMeta', 'spreadsheets', 'spreadsheetRows'],
            'readwrite',
          );
          const request = tx.objectStore('deviceMeta').get('device');
          request.onsuccess = () => {
            const workspaceId = request.result.activeWorkspaceId as string;
            const stamp = new Date().toISOString();
            const sheetId = 'formula-benchmark';
            tx.objectStore('spreadsheets').add({
              workspaceId,
              sheetId,
              title: 'Synthetic formula benchmark',
              description: '',
              tagIds: [],
              columns: [
                { id: 'a', header: 'Input', width: 144, kind: 'number' },
                { id: 'b', header: 'Result', width: 144, kind: 'number' },
              ],
              rowCount: 5000,
              frozen: false,
              archived: false,
              trashedAt: null,
              createdAt: stamp,
              updatedAt: stamp,
              revision: 0,
            });
            for (let row = 0; row < 5000; row++)
              tx.objectStore('spreadsheetRows').add({
                workspaceId,
                sheetId,
                row,
                cells: row
                  ? { b: { raw: '=B' + row + '+$A$1' } }
                  : { a: { raw: '1' }, b: { raw: '=A1' } },
              });
          };
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      });
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send('HeapProfiler.collectGarbage');
    const baselineMiB =
      (await cdp.send('Runtime.getHeapUsage')).usedSize / 1024 ** 2;
    const opened = performance.now();
    await page.goto('./#/sheets/formula-benchmark');
    const grid = page.getByRole('grid');
    await expect(cell(grid, 'B1')).toHaveText('1');
    const openMs = performance.now() - opened;
    await grid.press('Control+End');
    await expect(cell(grid, 'B5000')).toHaveAccessibleName(
      /^B5000, 5,000, formula/,
    );
    await grid.press('Control+Home');
    await grid.press('F2');
    const input = page.getByRole('textbox', { name: 'Edit cell A1' });
    const entered = performance.now();
    await input.fill('2');
    const typeMs = performance.now() - entered;
    const recalc = performance.now();
    await input.press('Enter');
    await grid.press('Control+End');
    await expect(cell(grid, 'B5000')).toHaveAccessibleName(
      /^B5000, 10,000, formula/,
    );
    const recalcMs = performance.now() - recalc;
    const scroll = await grid.evaluate(async (element) => {
      const frames: number[] = [];
      for (let index = 0; index < 65; index++) {
        const before = performance.now();
        element.scrollTop =
          ((element.scrollHeight - element.clientHeight) * index) / 64;
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        frames.push(performance.now() - before);
      }
      return frames.sort((a, b) => a - b)[61];
    });
    await cdp.send('HeapProfiler.collectGarbage');
    const loadedMiB =
      (await cdp.send('Runtime.getHeapUsage')).usedSize / 1024 ** 2;
    console.log(
      JSON.stringify({
        openMs,
        recalcMs,
        typeMs,
        scrollP95Ms: scroll,
        baselineMiB,
        loadedMiB,
      }),
    );
    await cdp.detach();
  });
}
