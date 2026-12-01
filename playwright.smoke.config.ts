import { defineConfig } from '@playwright/test';
import { appBasePath } from './app.config';

const live = process.env.liminal_smoke_url;
const browserPath = process.env.liminal_browser_executable;
const baseURL = live
  ? new URL(live)
  : new URL(appBasePath, 'http://127.0.0.1:4175');

if (
  live &&
  (baseURL.protocol !== 'https:' ||
    baseURL.username ||
    baseURL.password ||
    baseURL.search ||
    baseURL.hash)
)
  throw new Error('Supply the published HTTPS site address.');
if (
  baseURL.pathname + (baseURL.pathname.endsWith('/') ? '' : '/') !==
  appBasePath
)
  throw new Error('The smoke address must match the app base path.');
baseURL.pathname = appBasePath;

export default defineConfig({
  testDir: './tests/smoke',
  forbidOnly: !!process.env.CI,
  timeout: 75_000,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report/smoke' }],
  ],
  outputDir: 'test-results/smoke',
  use: {
    browserName: 'chromium',
    baseURL: baseURL.href,
    launchOptions: browserPath ? { executablePath: browserPath } : {},
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: live
    ? undefined
    : {
        command: 'node tests/fixtures/pages-preview.ts',
        url: baseURL.href,
        reuseExistingServer: false,
      },
});
