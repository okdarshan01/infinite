import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { build } from 'vite';
import { appBasePath } from '../../app.config';

const contentTypes: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.wasm': 'application/wasm',
  '.css': 'text/css',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

test('prompts for a second production build and keeps saved settings after reload', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const next = await mkdtemp(join(tmpdir(), 'liminal-update-'));
  let version = resolve('dist');
  const diagnostics: string[] = [];
  page.on('console', (message) => {
    if (['warning', 'error'].includes(message.type()))
      diagnostics.push(message.text());
  });
  page.on('pageerror', (error) => diagnostics.push(error.message));

  const server = createServer(async (request, response) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;
    try {
      const file = resolve(
        version,
        path.slice(appBasePath.length) || 'index.html',
      );
      if (!path.startsWith(appBasePath) || !file.startsWith(version + '/')) {
        response.writeHead(404).end();
        return;
      }
      const body = await readFile(file);
      response
        .writeHead(200, {
          'Content-Type':
            contentTypes[extname(file)] ?? 'application/octet-stream',
        })
        .end(body);
    } catch {
      response.writeHead(404).end();
    }
  });

  try {
    await build({
      logLevel: 'error',
      build: { outDir: next, emptyOutDir: true },
      plugins: [
        {
          name: 'test-pwa-update-marker',
          transformIndexHtml: (html) =>
            html.replace(
              '</head>',
              '<meta name="test-build" content="second"></head>',
            ),
        },
      ],
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address() as AddressInfo;
    await page.goto('http://127.0.0.1:' + address.port + appBasePath);
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Notes', level: 1 }),
    ).toBeVisible();
    // The reader adds support assets to the offline install. Wait for activation before asserting control.
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect
      .poll(() =>
        page.evaluate(() => navigator.serviceWorker.controller?.state),
      )
      .toBe('activated');

    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('radio', { name: 'Dark' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    version = next;
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      await registration.update();
    });

    const update = page.getByRole('button', { name: 'Update and reload' });
    await expect(update).toBeVisible();
    await expect(page.locator('meta[name="test-build"]')).toHaveCount(0);
    await update.click();
    await expect(page.locator('meta[name="test-build"]')).toHaveAttribute(
      'content',
      'second',
    );
    await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
    expect(diagnostics).toEqual([]);
  } finally {
    server.close();
    server.closeAllConnections();
    await rm(next, { force: true, recursive: true });
  }
});
