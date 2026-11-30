import { defineConfig } from '@playwright/test';

const browserPath = process.env.INFINITE_BROWSER_EXECUTABLE;

export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    browserName: 'chromium',
    launchOptions: browserPath ? { executablePath: browserPath } : {},
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'production',
      testIgnore: '**/coach-mock.spec.ts',
      use: { baseURL: 'http://127.0.0.1:4173/infinite/' },
    },
    {
      name: 'coach-mock',
      testMatch: '**/coach-mock.spec.ts',
      use: { baseURL: 'http://127.0.0.1:4174/infinite/' },
    },
  ],
  webServer: [
    {
      command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
      url: 'http://127.0.0.1:4173/infinite/',
      reuseExistingServer: false,
    },
    {
      command:
        'vite build --mode coach-test --outDir node_modules/.cache/infinite-coach-test && npm run preview -- --mode coach-test --outDir node_modules/.cache/infinite-coach-test --host 127.0.0.1 --port 4174 --strictPort',
      url: 'http://127.0.0.1:4174/infinite/',
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
