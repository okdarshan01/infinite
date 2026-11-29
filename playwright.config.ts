import { defineConfig } from '@playwright/test';

const browserPath = process.env.INFINITE_BROWSER_EXECUTABLE;

export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    browserName: 'chromium',
    launchOptions: browserPath ? { executablePath: browserPath } : {},
    baseURL: 'http://127.0.0.1:4173/Infinite/',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173/Infinite/',
    reuseExistingServer: false,
  },
});
