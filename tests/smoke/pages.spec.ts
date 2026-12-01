import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { appBasePath } from '../../app.config';

function diagnostics(page: Page, context: BrowserContext, baseURL: string) {
  const errors: string[] = [];
  const origin = new URL(baseURL).origin;
  const expectedAliasResponses = new Set<string>();

  page.on('console', (message) => {
    if (message.type() !== 'warning' && message.type() !== 'error') return;
    // Pages serves its fallback with HTTP 404 before the app adopts the hash URL.
    if (
      expectedAliasResponses.has(message.location().url) &&
      /^Failed to load resource:.*(?:status of |\b)404\b/.test(message.text())
    )
      return;
    errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  context.on('request', (request) => {
    const url = new URL(request.url());
    if (/^https?:$/.test(url.protocol) && url.origin !== origin)
      errors.push('Off-origin request: ' + url.href);
  });

  return {
    allowAliasResponse(path: string) {
      expectedAliasResponses.add(new URL(path, baseURL).href);
    },
    clean() {
      expect(
        errors,
        'Browser errors, warnings, and off-origin requests',
      ).toEqual([]);
    },
  };
}

async function waitForPrecache(page: Page) {
  await expect
    .poll(
      () => page.evaluate(() => navigator.serviceWorker.controller?.state),
      {
        timeout: 35_000,
      },
    )
    .toBe('activated');
}

test('published app is installable, saves a note, and opens it offline', async ({
  page,
  baseURL,
  context,
  request,
}) => {
  const browser = diagnostics(page, context, baseURL!);
  const legacyCaches = ['/infinite/', '/Infinite/'].map(
    (path) => 'infinite-precache-v2-' + new URL(path, baseURL).href,
  );
  const otherCache =
    'infinite-precache-v2-' + new URL('/other-app/', baseURL).href;
  const seedUrl = new URL('smoke-cache-fixture', baseURL).href;
  await page.route(seedUrl, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Cache fixture</title><link rel="icon" href="data:,">',
    }),
  );
  await page.goto(seedUrl);
  await page.evaluate(
    (names) => Promise.all(names.map((name) => caches.open(name))),
    [...legacyCaches, otherCache],
  );
  await page.unroute(seedUrl);

  expect((await page.goto('./'))?.ok()).toBe(true);
  await expect(page).toHaveTitle('Welcome · Liminal');
  await expect(page.locator('header svg')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Welcome to Liminal.' }),
  ).toBeVisible();
  await expect(
    page.locator(
      'meta[name="theme-color"][media="(prefers-color-scheme: light)"]',
    ),
  ).toHaveAttribute('content', '#f8f5ee');
  await expect(
    page.locator(
      'meta[name="theme-color"][media="(prefers-color-scheme: dark)"]',
    ),
  ).toHaveAttribute('content', '#151922');

  const policy = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute('content');
  expect(policy?.split(';').map((part) => part.trim())).toEqual(
    expect.arrayContaining([
      "default-src 'none'",
      "script-src 'self' 'wasm-unsafe-eval'",
      "connect-src 'self'",
      "worker-src 'self'",
    ]),
  );
  expect(policy).not.toMatch(/'unsafe-(?:inline|eval)'/);

  const manifestLink = page.locator('link[rel="manifest"]');
  await expect(manifestLink).toHaveAttribute(
    'href',
    appBasePath + 'manifest.webmanifest',
  );
  const manifest = await request.get('manifest.webmanifest');
  expect(manifest.ok()).toBe(true);
  expect(await manifest.json()).toMatchObject({
    id: appBasePath,
    scope: appBasePath,
    start_url: appBasePath,
    name: 'Liminal',
    short_name: 'Liminal',
    display: 'standalone',
    theme_color: '#F8F5EE',
    icons: [
      { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
      {
        src: 'icon-maskable.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  });
  for (const asset of [
    'liminal.svg',
    'icon-192.png',
    'icon-512.png',
    'icon-maskable.png',
    'apple-touch-icon.png',
    'prune-legacy-precache.js',
  ]) {
    const response = await request.get(asset);
    expect(response.ok(), asset).toBe(true);
    expect(response.url(), asset).toBe(new URL(asset, baseURL).href);
  }
  const worker = await request.get('sw.js');
  expect(worker.ok()).toBe(true);
  expect(worker.headers()['content-type']).toMatch(/javascript/);

  await waitForPrecache(page);
  expect(
    await page.evaluate(
      async () => (await navigator.serviceWorker.ready).scope,
    ),
  ).toBe(baseURL);
  const cacheNames = await page.evaluate(() => caches.keys());
  expect(cacheNames).toContain('liminal-precache-v2-' + baseURL);
  expect(cacheNames).toContain(otherCache);
  for (const obsolete of legacyCaches)
    expect(cacheNames).not.toContain(obsolete);

  const cdp = await context.newCDPSession(page);
  const { installabilityErrors } = await cdp.send(
    'Page.getInstallabilityErrors',
  );
  // Playwright's isolated browser profile is incognito. Check the site's criteria.
  expect(
    installabilityErrors.filter(({ errorId }) => errorId !== 'in-incognito'),
  ).toEqual([]);
  await cdp.detach();

  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(page).toHaveTitle('Notes · Liminal');
  const wordmark = page.getByRole('link', { name: 'Liminal', exact: true });
  await expect(wordmark).toContainText('Liminal');
  await expect(wordmark.locator('svg').first()).toBeVisible();

  await page.getByRole('button', { name: 'New note' }).click();
  const noteTitle = page.getByRole('textbox', { name: 'Note title' });
  const noteBody = page.getByRole('textbox', { name: 'Note body' });
  await noteTitle.fill('Pages smoke note');
  await noteBody.fill('Synthetic text stored only in this test browser.');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  const noteUrl = page.url();
  expect(noteUrl).toContain(appBasePath + '#/notes/');

  await page.reload();
  await expect(noteTitle).toHaveValue('Pages smoke note');
  await expect(noteBody).toHaveText(
    'Synthetic text stored only in this test browser.',
  );
  await page.goto('about:blank');
  expect((await page.goto('./#/settings/backup'))?.ok()).toBe(true);
  await expect(page).toHaveTitle('Backup · Liminal');
  await expect(
    page.getByRole('heading', { name: 'Restore from backup' }),
  ).toBeVisible();

  await page.goto('about:blank');
  await context.setOffline(true);
  expect((await page.goto(noteUrl))?.fromServiceWorker()).toBe(true);
  await expect(noteTitle).toHaveValue('Pages smoke note');
  await page.reload();
  await expect(noteBody).toHaveText(
    'Synthetic text stored only in this test browser.',
  );
  browser.clean();
});

test('Pages path aliases and unknown URLs reach the expected hash routes', async ({
  page,
  baseURL,
  context,
  request,
}) => {
  const browser = diagnostics(page, context, baseURL!);
  const aliases = [
    'missing-smoke-page',
    'notes',
    'library/synthetic-reader?page=2',
    'settings',
    'habits',
    'sheets/all',
    'sheets/synthetic-missing',
  ];
  for (const alias of aliases) {
    browser.allowAliasResponse(alias);
    const fallback = await request.get(alias);
    expect(fallback.status(), alias).toBe(404);
    expect(await fallback.text(), alias).toContain('<div id="root"></div>');
  }

  await page.goto('missing-smoke-page');
  await expect(page).toHaveURL(baseURL! + '#/missing-smoke-page');
  await expect(page).toHaveTitle('Page not found · Liminal');
  await expect(
    page.getByRole('heading', { name: 'We couldn’t find that page' }),
  ).toBeVisible();

  await page.goto('notes');
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(page).toHaveURL(baseURL! + '#/notes');
  await expect(page).toHaveTitle('Notes · Liminal');

  await page.goto('library/synthetic-reader?page=2');
  await expect(page).toHaveURL(baseURL! + '#/library/synthetic-reader?page=2');
  await expect(page).toHaveTitle('PDF · Liminal');
  await page.reload();
  await expect(page).toHaveTitle('PDF · Liminal');

  await page.goto('habits');
  await expect(page).toHaveURL(baseURL! + '#/habits');
  await expect(page).toHaveTitle('Habits · Liminal');

  await page.goto('sheets/synthetic-missing');
  await expect(page).toHaveURL(baseURL! + '#/sheets/synthetic-missing');
  await expect(
    page.getByRole('heading', { name: 'This sheet is unavailable' }),
  ).toBeVisible();

  await page.goto('sheets/all');
  await page.getByRole('button', { name: 'New sheet' }).click();
  await page.getByRole('button', { name: 'Study planner' }).click();
  const grid = page.getByRole('grid', { name: 'Study planner spreadsheet' });
  await expect(grid).toBeVisible();
  const sheetPath = new URL(page.url()).hash.slice(2);
  browser.allowAliasResponse(sheetPath);
  expect((await request.get(sheetPath)).status()).toBe(404);
  await page.goto(sheetPath);
  await expect(page).toHaveURL(baseURL! + '#/' + sheetPath);
  await expect(
    grid.getByRole('gridcell', { name: 'A1, Sample: Fractions' }),
  ).toBeVisible();
  await page.reload();
  await expect(grid).toBeVisible();

  await page.goto('settings');
  await expect(page).toHaveURL(baseURL! + '#/settings');
  await expect(page).toHaveTitle('Settings · Liminal');
  await waitForPrecache(page);
  await context.setOffline(true);
  expect((await page.goto('settings'))?.fromServiceWorker()).toBe(true);
  await expect(page).toHaveURL(baseURL! + '#/settings');
  await expect(
    page.getByRole('heading', { name: 'Settings', level: 1 }),
  ).toBeVisible();
  browser.clean();
});
