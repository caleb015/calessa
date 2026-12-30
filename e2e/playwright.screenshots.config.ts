import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

/**
 * Takes the screenshots for the couple's guide (docs/guide/images/), with made-up example data.
 * Run with `npm run screenshots`. Not part of the tests or the GitHub workflow.
 */
export default defineConfig({
  ...base,
  testDir: './screenshots',
  timeout: 240_000,
  retries: 0,
  reporter: [['list']],
  projects: [{ name: 'screenshots', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 } }],
  webServer: (Array.isArray(base.webServer) ? base.webServer : []).map(server => ({
    ...server,
    env: { ...process.env, E2E_SCREENSHOTS: '1' } as Record<string, string>,
  })),
});
