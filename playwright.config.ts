import { defineConfig } from '@playwright/test';
import { appBasePath } from './app.config';

const browserPath = process.env.liminal_browser_executable;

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
      use: { baseURL: 'http://127.0.0.1:4173' + appBasePath },
    },
    {
      name: 'coach-mock',
      testMatch: '**/coach-mock.spec.ts',
      use: { baseURL: 'http://127.0.0.1:4174' + appBasePath },
    },
  ],
  webServer: [
    {
      command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
      url: 'http://127.0.0.1:4173' + appBasePath,
      reuseExistingServer: false,
    },
    {
      command:
        'vite build --mode coach-test --outDir node_modules/.cache/liminal-coach-test && npm run preview -- --mode coach-test --outDir node_modules/.cache/liminal-coach-test --host 127.0.0.1 --port 4174 --strictPort',
      url: 'http://127.0.0.1:4174' + appBasePath,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
