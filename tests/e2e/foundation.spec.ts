import { appBasePath } from '../../app.config';
import AxeBuilder from '@axe-core/playwright';
import { expect, test as base } from '@playwright/test';
import type { Page } from '@playwright/test';

const test = base.extend<{ browserDiagnostics: void }>({
  browserDiagnostics: [
    async ({ page, baseURL }, use) => {
      const messages: string[] = [];
      const externalRequests: string[] = [];
      const origin = new URL(baseURL!).origin;
      page.on('console', (message) => {
        if (['error', 'warning'].includes(message.type()))
          messages.push(message.text());
      });
      page.on('pageerror', (error) => messages.push(error.message));
      page.on('request', (request) => {
        const url = new URL(request.url());
        if (['http:', 'https:'].includes(url.protocol) && url.origin !== origin)
          externalRequests.push(url.href);
      });
      await use();
      expect(messages, 'Browser warnings and errors').toEqual([]);
      expect(externalRequests, 'Requests outside the app origin').toEqual([]);
    },
    { auto: true },
  ],
});

const workspaceRoutes = [
  ['/notes', 'Notes'],
  ['/notes/sample', 'Note'],
  ['/sheets', 'Sheets'],
  ['/library', 'Library'],
  ['/library/sample?page=2', 'PDF'],
  ['/goals', 'Goals'],
  ['/goals/sample', 'Goal'],
  ['/calendar?week=2026-11-23', 'Calendar'],
  ['/review', 'Weekly Review'],
  ['/review/2026-11-23', 'Weekly Review'],
  ['/coach', 'Growth Coach'],
  ['/search', 'Search'],
  ['/settings', 'Settings'],
  ['/settings/backup', 'Backup'],
  ['/settings/coach', 'Coach settings'],
  ['/missing', 'Page not found'],
] as const;

async function skipWelcome(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Notes', level: 1 }),
  ).toBeVisible();
}

async function inspectRoute(page: Page, path: string, title: string) {
  await page.goto('#' + path);
  await expect(page).toHaveTitle(title + ' · Liminal');
  await expect(
    page.getByRole('heading', { name: title, level: 1, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('main')).toBeVisible();
}

test('opens the welcome, saves the optional name locally, and skips it on reload', async ({
  page,
}) => {
  await page.goto('./');
  await expect(page).toHaveTitle('Welcome · Liminal');
  await expect(
    page.getByText(
      "A calm place between who you are and who you're becoming.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Welcome to Liminal.' }),
  ).toBeVisible();
  await expect(
    page.getByText('Your data stays in this browser.', { exact: false }),
  ).toBeVisible();
  await page.getByRole('textbox', { name: 'Display name' }).fill('River');
  await page.getByRole('button', { name: 'Start writing' }).click();
  await expect(page.getByRole('textbox', { name: 'Note title' })).toBeFocused();

  const settings = await page.evaluate(
    () =>
      new Promise<unknown>((resolve, reject) => {
        const open = indexedDB.open('infinite-workspace');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const request = db
            .transaction('workspaceSettings')
            .objectStore('workspaceSettings')
            .getAll();
          request.onerror = () => {
            db.close();
            reject(request.error);
          };
          request.onsuccess = () => {
            db.close();
            resolve(request.result[0]);
          };
        };
      }),
  );
  expect(settings).toMatchObject({ displayName: 'River', onboarded: true });
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Note title' })).toBeVisible();
  await page.goto('./');
  await expect(page).toHaveURL(/#\/notes$/);
});

test('preserves a first-visit deep link through the backup preview and welcome skip', async ({
  page,
  baseURL,
}) => {
  await page.goto('./#/library');
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  await page.getByRole('link', { name: 'Restore a backup' }).click();
  await expect(
    page.getByRole('heading', { name: 'Backup and restore are coming' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Back to welcome' }).click();
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Library', level: 1 }),
  ).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(baseURL! + '#/library');
});

test('renders all planned routes and provides recovery for missing paths', async ({
  page,
}) => {
  await skipWelcome(page);
  for (const [path, title] of workspaceRoutes) {
    await test.step(path, () => inspectRoute(page, path, title));
  }
  await page.getByRole('link', { name: 'Go to Notes' }).click();
  await expect(
    page.getByRole('link', { name: 'Notes', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('link', { name: 'About backup and restore' }).click();
  await expect(
    page.getByRole('heading', { name: 'Backup and restore are coming' }),
  ).toBeVisible();
});

test('persists manual theme across reload and follows the OS in System mode', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await skipWelcome(page);
  const root = page.locator('html');
  await expect(root).toHaveCSS('background-color', 'rgb(21, 25, 34)');
  await page.getByRole('button', { name: 'Theme' }).click();
  await page.getByRole('menuitemradio', { name: 'Light' }).click();
  await expect(root).toHaveAttribute('data-theme', 'light');
  await expect(root).toHaveCSS('background-color', 'rgb(248, 245, 238)');
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector('header h1')) return;
      document.documentElement.dataset.firstScreenTheme =
        document.documentElement.dataset.theme ?? 'system';
      observer.disconnect();
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Notes', level: 1 }),
  ).toBeVisible();
  await expect(root).toHaveAttribute('data-theme', 'light');
  await expect(root).toHaveAttribute('data-first-screen-theme', 'light');
  await inspectRoute(page, '/settings', 'Settings');
  await expect(page.getByRole('radio', { name: 'Light' })).toBeChecked();
  await page.getByRole('radio', { name: 'System' }).click();
  await expect(page.getByRole('radio', { name: 'System' })).toBeChecked();
  await expect(root).not.toHaveAttribute('data-theme');
  await expect(root).toHaveCSS('background-color', 'rgb(21, 25, 34)');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(root).toHaveCSS('background-color', 'rgb(248, 245, 238)');
});

test('opens the palette, wraps dialog focus, selects a section, and restores focus on Escape', async ({
  page,
}) => {
  await skipWelcome(page);
  const trigger = page.getByRole('button', { name: 'Search and commands' });
  await trigger.focus();
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Command palette' });
  const field = dialog.getByRole('combobox', { name: 'Find a section' });
  await expect(field).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(
    dialog.getByRole('button', { name: 'Close dialog' }),
  ).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(field).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await page.keyboard.press('Meta+k');
  await expect(field).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(
    dialog.getByRole('option', { name: 'Sheets', selected: true }),
  ).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Sheets', level: 1 }),
  ).toBeFocused();

  await trigger.click();
  await field.fill('no such section');
  await expect(dialog.getByRole('status')).toHaveText(/No sections match/);
  await field.fill('review');
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Weekly Review', level: 1 }),
  ).toBeVisible();
});

test('supports keyboard-only onboarding, the skip link, and route navigation', async ({
  page,
}) => {
  await page.goto('./');
  await expect(
    page.getByRole('heading', { name: 'Welcome to Liminal.' }),
  ).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('textbox', { name: 'Display name' }),
  ).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('button', { name: 'Skip', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Notes', level: 1 }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Notes', level: 1 }),
  ).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('link', { name: 'Skip to content' }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('settings');
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Settings', level: 1 }),
  ).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('button', { name: 'Search and commands' }),
  ).toBeFocused();
});

test('collapses at tablet width and uses a labeled mobile drawer at 320 pixels', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 768 });
  await skipWelcome(page);
  const toggle = page.getByRole('button', { name: 'Collapse sidebar' });
  await toggle.click();
  await expect(
    page.getByRole('button', { name: 'Expand sidebar' }),
  ).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('link', { name: 'Weekly Review' })).toBeVisible();

  await page.setViewportSize({ width: 320, height: 780 });
  const launcher = page.getByRole('button', { name: 'Open navigation' });
  await launcher.focus();
  await page.keyboard.press('Enter');
  const drawer = page.getByRole('dialog', { name: 'Workspace navigation' });
  await expect(drawer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(launcher).toBeFocused();
  await page.keyboard.press('Enter');
  await drawer.getByRole('link', { name: 'Weekly Review' }).click();
  await expect(
    page.getByRole('heading', { name: 'Weekly Review', level: 1 }),
  ).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(
    await page
      .locator('html')
      .evaluate((root) =>
        getComputedStyle(root).getPropertyValue('--motion-overlay').trim(),
      ),
  ).toBe('0ms');
});

test('reports blocked local storage and can retry', async ({ page }) => {
  await page.addInitScript(() => {
    const open = indexedDB.open;
    let blocked = true;
    indexedDB.open = (...args: Parameters<IDBFactory['open']>) => {
      if (blocked && args[0] === 'infinite-workspace') {
        blocked = false;
        throw new DOMException('Synthetic storage failure', 'SecurityError');
      }
      return open.apply(indexedDB, args);
    };
  });
  await page.goto('./');
  await expect(
    page.getByRole('heading', { name: 'Your workspace couldn’t open' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(
    page.getByRole('heading', { name: 'Welcome to Liminal.' }),
  ).toBeVisible();
});

async function freezeNextDialogEntrance(page: Page) {
  await page.evaluate(() => {
    const observer = new MutationObserver((records) => {
      for (const { target } of records) {
        if (!(target instanceof HTMLDialogElement) || !target.open) continue;
        for (const animation of target.getAnimations()) {
          animation.pause();
          animation.currentTime = 50;
        }
        observer.disconnect();
        break;
      }
    });
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['open'],
      subtree: true,
    });
  });
}

async function inspectDialogContrast(page: Page, name: string) {
  const dialog = page.getByRole('dialog', { name });
  await expect(dialog).toBeVisible();
  expect(
    await dialog.evaluate((element) =>
      element
        .getAnimations()
        .some(
          (animation) =>
            animation.playState === 'paused' && animation.currentTime === 50,
        ),
    ),
    name + ' should be held at its opening frame',
  ).toBe(true);
  await expect(dialog).toHaveCSS('opacity', '1');
  expect((await new AxeBuilder({ page }).analyze()).violations, name).toEqual(
    [],
  );
}

for (const theme of ['light', 'dark'] as const) {
  test(
    'has zero axe violations on every route in ' + theme,
    async ({ page }) => {
      test.setTimeout(60_000);
      await page.emulateMedia({
        colorScheme: theme,
        reducedMotion: 'no-preference',
      });
      await page.goto('./');
      await expect(
        page.getByRole('heading', { name: 'Welcome to Liminal.' }),
      ).toBeVisible();
      expect(
        (await new AxeBuilder({ page }).analyze()).violations,
        '/onboarding',
      ).toEqual([]);
      await page.getByRole('button', { name: 'Skip', exact: true }).click();
      await expect(
        page.getByRole('heading', { name: 'Notes', level: 1 }),
      ).toBeVisible();
      for (const [path, title] of workspaceRoutes) {
        await test.step(path, async () => {
          await inspectRoute(page, path, title);
          expect(
            (await new AxeBuilder({ page }).analyze()).violations,
            path,
          ).toEqual([]);
        });
      }
      await freezeNextDialogEntrance(page);
      await page.getByRole('button', { name: 'Search and commands' }).click();
      await inspectDialogContrast(page, 'Command palette');
      await page.keyboard.press('Escape');
      await page.setViewportSize({ width: 320, height: 780 });
      await freezeNextDialogEntrance(page);
      await page.getByRole('button', { name: 'Open navigation' }).click();
      await inspectDialogContrast(page, 'Workspace navigation');
    },
  );
}

test('reloads a deep link offline with a scoped manifest and same-origin assets', async ({
  page,
  context,
  request,
  baseURL,
}) => {
  await skipWelcome(page);
  await inspectRoute(page, '/library/sample?page=2', 'PDF');
  const manifest = await request.get('manifest.webmanifest');
  expect(manifest.ok()).toBe(true);
  expect(await manifest.json()).toMatchObject({
    id: appBasePath,
    name: 'Liminal',
    short_name: 'Liminal',
    theme_color: '#F8F5EE',
    start_url: appBasePath,
    scope: appBasePath,
    display: 'standalone',
    icons: expect.arrayContaining([
      expect.objectContaining({ sizes: '192x192' }),
      expect.objectContaining({ sizes: '512x512' }),
      expect.objectContaining({ sizes: '512x512', purpose: 'maskable' }),
    ]),
  });
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute(
    'href',
    appBasePath + 'liminal.svg',
  );
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    'href',
    appBasePath + 'apple-touch-icon.png',
  );
  await expect(page.locator('meta[name="theme-color"]')).toHaveCount(2);
  for (const [file, size] of [
    ['liminal.svg', 64],
    ['icon-192.png', 192],
    ['icon-512.png', 512],
    ['icon-maskable.png', 512],
    ['apple-touch-icon.png', 180],
  ] as const) {
    const dimensions = await page.evaluate(async (file) => {
      const image = new Image();
      image.src = file;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }, file);
    expect(dimensions, file).toEqual([size, size]);
  }
  const scope = await page.evaluate(
    async () => (await navigator.serviceWorker.ready).scope,
  );
  expect(scope).toBe(baseURL);
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state))
    .toBe('activated');
  const devtools = await context.newCDPSession(page);
  expect((await devtools.send('Page.getAppManifest')).errors).toEqual([]);
  expect(
    (
      await devtools.send('Page.getInstallabilityErrors')
    ).installabilityErrors.filter(({ errorId }) => errorId !== 'in-incognito'),
  ).toEqual([]);
  await devtools.detach();

  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(
    page.getByRole('heading', { name: 'PDF', level: 1 }),
  ).toBeVisible();
  await expect(page).toHaveURL(baseURL! + '#/library/sample?page=2');
  await page.getByRole('link', { name: 'Back to Library' }).click();
  await expect(
    page.getByRole('heading', { name: 'Library', level: 1 }),
  ).toBeVisible();
});
