import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('public Growth Coach is offline-first and makes no provider or external requests', async ({
  page,
  context,
  baseURL,
}) => {
  const requests: string[] = [];
  const errors: string[] = [];
  page.on('request', (request) => {
    if (
      request.method() !== 'GET' ||
      !request.url().startsWith(new URL(baseURL!).origin + '/')
    )
      requests.push(request.url());
  });
  page.on('console', (entry) => {
    if (['error', 'warning'].includes(entry.type())) errors.push(entry.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./#/coach');
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(page.getByText(/Live chat is unavailable/)).toBeVisible();
  await expect(
    page.locator('meta[http-equiv="Content-Security-Policy"]'),
  ).toHaveAttribute('content', /connect-src 'self';/);
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.getByRole('button', { name: 'Reflect on my week' }).click();
  await page.getByRole('button', { name: 'Review reflection' }).click();
  await expect(page.getByText(/Reflection stays in this tab/)).toBeVisible();
  await page.getByRole('link', { name: 'Coach settings' }).click();
  await expect(
    page.getByText(/Live provider setup is unavailable/),
  ).toBeVisible();
  await expect(page.getByLabel('Session key')).toHaveCount(0);
  const goals = page.getByRole('checkbox', { name: 'Goals and progress' });
  await goals.click();
  await expect(goals).toBeChecked();
  await page.emulateMedia({ colorScheme: 'dark' });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('link', { name: 'Back to Growth Coach' }).click();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Need support now?' }).click();
  await expect(
    page.getByRole('link', { name: /Find a Helpline/ }),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await context.setOffline(false);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});
