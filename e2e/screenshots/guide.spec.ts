import path from 'node:path';
import { devices, type Locator, type Page } from '@playwright/test';
import { test, expect } from '../support/fixtures';
import { WEB_URL } from '../config.mjs';
import { seedExampleWedding } from './seed';

/**
 * Screenshots for the couple's guide (docs/guide/images/), with a made-up example wedding.
 * Run with `npm run screenshots` from e2e/, then check the images before committing.
 */
const OUT = path.resolve(__dirname, '../../docs/guide/images');

async function shot(page: Page, name: string, opts: { highlight?: Locator; fullPage?: boolean; clip?: Locator } = {}) {
  if (opts.highlight) {
    await opts.highlight.scrollIntoViewIfNeeded();
    await opts.highlight.evaluate(el => { el.style.outline = '3px solid #e11d48'; el.style.outlineOffset = '4px'; el.style.borderRadius = '6px'; });
  }
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(400); // fonts and images settle
  const file = path.join(OUT, `${name}.jpg`);
  if (opts.clip) await opts.clip.screenshot({ path: file, type: 'jpeg', quality: 78 });
  else await page.screenshot({ path: file, type: 'jpeg', quality: 78, fullPage: opts.fullPage ?? false });
  if (opts.highlight) await opts.highlight.evaluate(el => { el.style.outline = ''; el.style.outlineOffset = ''; });
}

test('guide screenshots', async ({ page, admin, signIn, browser }) => {
  const { marco, ana } = await seedExampleWedding(admin);

  // Logging in (before signing in).
  await page.goto('/login');
  await shot(page, 'login');

  await signIn();

  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await shot(page, 'dashboard-overview');

  await page.goto('/dashboard/guests');
  await expect(page.getByRole('link', { name: 'Marco Reyes' })).toBeVisible();
  await shot(page, 'guests-list', { highlight: page.getByRole('combobox', { name: 'Filter by seat' }) });
  await page.getByRole('button', { name: 'Add Guest' }).click();
  await shot(page, 'guests-add', { clip: page.locator('form').filter({ hasText: 'New Guest' }) });
  await page.reload();
  await page.getByRole('button', { name: 'Bulk Import' }).click();
  await page.getByLabel('Guest rows').fill('Carlo Lim, carlo@example.com, Friends\nJoy Lim, , Friends, , Carlo Lim');
  await shot(page, 'bulk-import', { clip: page.locator('div').filter({ has: page.getByRole('heading', { name: 'Bulk Import' }) }).last() });

  await page.goto(`/dashboard/guests/${marco.id}`);
  await expect(page.getByRole('heading', { name: 'Marco Reyes' })).toBeVisible();
  await shot(page, 'guest-profile');
  await shot(page, 'plus-ones', { clip: page.locator('div').filter({ has: page.getByRole('heading', { name: 'Plus ones' }) }).last() });

  await page.goto('/dashboard/rsvps');
  await expect(page.getByText('Mia Santos').first()).toBeVisible();
  await shot(page, 'rsvps', { highlight: page.getByRole('button', { name: 'Export CSV' }) });
  await page.getByRole('button', { name: 'Invitation Email' }).click();
  await page.waitForTimeout(800);
  await shot(page, 'invitation-email');

  await page.goto('/dashboard/dietary');
  await expect(page.getByRole('region', { name: 'Coming', exact: true })).toBeVisible();
  await shot(page, 'dietary');

  await page.goto('/dashboard/seating');
  await expect(page.getByText('Declined, still seated')).toBeVisible();
  await shot(page, 'seating', { highlight: page.getByText('Declined, still seated') });

  await page.goto('/dashboard/content');
  await expect(page.getByText('The Emerald Events Place')).toBeVisible();
  await shot(page, 'content-events');
  await page.goto('/dashboard/content?tab=gallery');
  await expect(page.getByRole('region', { name: 'Google Drive' })).toContainText('Connected');
  await shot(page, 'gallery-drive', { clip: page.getByRole('region', { name: 'Google Drive' }) });
  await shot(page, 'gallery-dashboard', { fullPage: true });

  await page.goto('/dashboard/settings');
  await expect(page.getByRole('button', { name: 'Save Settings' }).first()).toBeVisible();
  await shot(page, 'settings');

  await page.goto('/dashboard/messages');
  await expect(page.getByText('Counting the days!', { exact: false })).toBeVisible();
  await shot(page, 'messages');

  await page.goto('/dashboard/preview');
  await expect(page.getByRole('heading', { name: 'Preview' })).toBeVisible();
  await page.waitForTimeout(1500);
  await shot(page, 'preview');

  // What guests see.
  await page.goto('/');
  await shot(page, 'site-homepage');
  await page.goto('/gallery');
  await shot(page, 'site-gallery');
  await page.goto('/privacy');
  await shot(page, 'site-privacy');

  const guest = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const g = await guest.newPage();
  await g.goto(`${WEB_URL}/rsvp`);
  await g.getByLabel('Invitation code').fill(ana.invitationCode);
  await shot(g, 'rsvp-odie', { highlight: g.getByRole('button', { name: "Boop Odie's nose to open your invitation" }) });
  await g.getByRole('button', { name: "Boop Odie's nose to open your invitation" }).click();
  await expect(g.getByRole('heading', { name: /^Hello, / })).toBeVisible();
  await g.waitForTimeout(1500); // the flower curtain
  await g.setViewportSize({ width: 1280, height: 1750 }); // tall enough for the whole form, background included
  await shot(g, 'rsvp-form');
  await g.setViewportSize({ width: 1280, height: 800 });
  await g.getByRole('button', { name: 'Update RSVP' }).click();
  await expect(g.getByRole('heading', { name: 'See you there!' })).toBeVisible();
  await shot(g, 'rsvp-thanks');
  await guest.close();

  // On a phone.
  const phone = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1.5 });
  const p = await phone.newPage();
  await p.goto(`${WEB_URL}/rsvp`);
  await shot(p, 'phone-rsvp');
  await phone.addCookies([{ name: 'logged_in', value: 'true', url: WEB_URL }]);
  await phone.addInitScript(token => window.localStorage.setItem('access_token', token), admin.token);
  await p.goto(`${WEB_URL}/dashboard`);
  await p.getByRole('button', { name: 'Open menu' }).click();
  await shot(p, 'phone-dashboard-menu');
  await phone.close();
});
