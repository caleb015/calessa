import { test as base, expect } from '@playwright/test';
import { WEB_URL } from '../config.mjs';
import { AdminApi, BASE_SETTINGS } from './api';
import { resetDatabase } from './db';

/**
 * `admin`: a fresh, empty wedding (database emptied, couple's account created, base settings saved),
 * for setting up the example data a test needs.
 * `signIn()`: logs the browser in as the couple, skipping the login form (one test covers the form itself).
 */
export const test = base.extend<{ admin: AdminApi; signIn: () => Promise<void> }>({
  admin: async ({}, use) => {
    await resetDatabase();
    const admin = await AdminApi.create();
    await admin.settings(BASE_SETTINGS);
    await use(admin);
  },
  signIn: async ({ context, admin }, use) => {
    await use(async () => {
      await context.addCookies([{ name: 'logged_in', value: 'true', url: WEB_URL }]);
      await context.addInitScript(token => window.localStorage.setItem('access_token', token), admin.token);
    });
  },
});

export { expect };
