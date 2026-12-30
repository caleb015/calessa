import { test, expect } from '../support/fixtures';
import { ADMIN } from '../support/api';
import { query } from '../support/db';

test.describe('The couple', () => {
  test('log in from the login page and land on the dashboard', async ({ page, admin }) => {
    void admin; // creates the account
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
    await page.getByPlaceholder('your@email.com').fill(ADMIN.email);
    await page.getByPlaceholder('••••••••').fill(ADMIN.password);
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  });
});

test.describe('The couple, managing guests', () => {
  test('are sent back to the page they were on after their login expires', async ({ page, context, admin }) => {
    void admin;
    await context.addCookies([{ name: 'logged_in', value: 'true', url: 'http://localhost:3200' }]);
    await context.addInitScript(() => window.localStorage.setItem('access_token', 'expired.token.value'));
    await page.goto('/dashboard/guests');
    await expect(page).toHaveURL(/\/login\?expired=1&next=%2Fdashboard%2Fguests/);
    await page.getByPlaceholder('your@email.com').fill(ADMIN.email);
    await page.getByPlaceholder('••••••••').fill(ADMIN.password);
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/dashboard\/guests$/);
    await expect(page.getByRole('heading', { name: 'Guests' })).toBeVisible();
  });

  test('add a guest, who gets an invitation code straight away', async ({ page, signIn }) => {
    await signIn();
    await page.goto('/dashboard/guests');
    await page.getByRole('button', { name: 'Add Guest' }).click();
    const form = page.locator('form').filter({ hasText: 'New Guest' });
    await form.getByPlaceholder('Full name *').fill('Lola Nena');
    await form.getByPlaceholder('Email').fill('lola@example.com');
    await form.getByRole('button', { name: 'Add Guest' }).click();
    const row = page.getByRole('row').filter({ has: page.getByRole('link', { name: 'Lola Nena' }) });
    await expect(row).toContainText(/[A-HJ-NP-Z2-9]{8}/);
    await expect(row).toContainText('PENDING');
  });

  test('bulk import a family, with the plus one listed under their guest', async ({ page, signIn }) => {
    await signIn();
    await page.goto('/dashboard/guests');
    await page.getByRole('button', { name: 'Bulk Import' }).click();
    await page.getByLabel('Guest rows').fill('Marco Reyes, marco@example.com, Family, , , The Reyes Family\nElla Reyes, , Family, , Marco Reyes');
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await expect(page.getByText('✓ 2 added')).toBeVisible();
    const ella = page.getByRole('row').filter({ has: page.getByRole('link', { name: 'Ella Reyes' }) });
    await expect(ella).toHaveAttribute('data-plus-one', 'true');
    await expect(page.getByRole('row').filter({ has: page.getByRole('link', { name: 'Marco Reyes' }) })).toContainText('The Reyes Family');
  });

  test("edit a guest's party name and see how their RSVP page will greet them", async ({ page, admin, signIn }) => {
    const marco = await admin.guest({ primaryName: 'Marco Reyes' });
    await admin.guest({ primaryName: 'Ella Reyes', plusOneOfId: marco.id });
    await signIn();
    await page.goto(`/dashboard/guests/${marco.id}`);
    await expect(page.getByText('Their RSVP page says “Hello, Marco Reyes & Ella Reyes!”', { exact: false })).toBeVisible();
    await page.getByLabel('Party name').fill('The Reyes Family');
    await expect(page.getByText('Their RSVP page says “Hello, The Reyes Family!”', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Save Profile' }).click();
    await expect.poll(async () => (await query<{ partyName: string }>('select "partyName" from "Guest" where id = $1', [marco.id]))[0].partyName).toBe('The Reyes Family');
  });
});

test.describe('The couple, seating and planning', () => {
  test('see a declined guest flagged on their table, count people, and seat someone', async ({ page, admin, signIn }) => {
    const table = await admin.table({ tableNumber: 1, name: 'Family', capacity: 8 });
    const ana = await admin.guest({ primaryName: 'Ana Cruz', email: 'ana@example.com' });
    const ben = await admin.guest({ primaryName: 'Ben Lim' });
    await admin.rsvp(ana.invitationCode, { status: 'ATTENDING', attendeeCount: 1, email: 'ana@example.com' });
    await admin.rsvp(ben.invitationCode, { status: 'DECLINED', attendeeCount: 0 });
    await admin.seat(ben.id, table.id);

    await signIn();
    await page.goto('/dashboard/seating');
    await expect(page.getByText('Ben Lim', { exact: true }).locator('..')).toContainText('Declined, still seated');
    await expect(page.getByText('0/8 seated')).toBeVisible(); // a decline takes no seat
    await expect(page.getByText(/^0 seated · 1 unassigned/)).toBeVisible();

    await page.getByRole('button', { name: /Assign guest/ }).click();
    await page.getByText('Select guest…').click();
    await page.getByRole('listitem').filter({ hasText: 'Ana Cruz' }).click();
    await page.getByRole('button', { name: 'Assign', exact: true }).click();
    await expect(page.getByText('1/8 seated')).toBeVisible();
  });

  test('open the Dietary page from the Overview, with coming guests first', async ({ page, admin, signIn }) => {
    const ana = await admin.guest({ primaryName: 'Ana Cruz', email: 'ana@example.com' });
    const ben = await admin.guest({ primaryName: 'Ben Lim', email: 'ben@example.com' });
    await admin.rsvp(ana.invitationCode, { status: 'ATTENDING', attendeeCount: 1, email: 'ana@example.com', dietaryRestrictions: 'Nut allergy' });
    await admin.rsvp(ben.invitationCode, { status: 'ATTENDING', attendeeCount: 1, email: 'ben@example.com', dietaryRestrictions: 'Gluten-free' });
    await admin.rsvp(ben.invitationCode, { status: 'DECLINED', attendeeCount: 0, dietaryRestrictions: 'Gluten-free' });

    await signIn();
    await page.goto('/dashboard');
    const tile = page.getByText('Dietary Notes').locator('..');
    await expect(tile.getByRole('link')).toHaveText('1'); // only guests who are coming
    await tile.getByRole('link').click();
    await expect(page).toHaveURL(/\/dashboard\/dietary$/);
    await expect(page.getByRole('region', { name: 'Coming', exact: true })).toContainText('Ana Cruz');
    await expect(page.getByRole('region', { name: 'Coming', exact: true })).toContainText('Nut allergy');
    await expect(page.getByRole('region', { name: 'Not coming' })).toContainText('Ben Lim');
  });

  test('save Settings without moving an event on another day', async ({ page, admin, signIn }) => {
    const dinner = await admin.event({ title: 'Rehearsal Dinner', startTime: '2027-02-11T11:00:00.000Z', endTime: '2027-02-11T14:00:00.000Z' });
    await signIn();
    await page.goto('/dashboard/settings');
    await page.locator('#siteTitle').fill('Caleb & Raissa');
    await page.getByRole('button', { name: 'Save Settings' }).first().click();
    await expect(page.getByText('Settings saved.')).toBeVisible();
    const [row] = await query<{ startTime: Date }>('select "startTime" from "WeddingEvent" where id = $1', [dinner.id]);
    expect(row.startTime.toISOString()).toBe('2027-02-11T11:00:00.000Z');
  });

  test('see a warning on an event whose times look wrong', async ({ page, admin, signIn }) => {
    await admin.event({ title: 'Ceremony & Reception', venueName: 'The Emerald Events Place', startTime: '2027-02-12T08:00:00.000Z', endTime: '2027-02-17T13:00:00.000Z' });
    await signIn();
    await page.goto('/dashboard/content');
    await expect(page.getByText('The Emerald Events Place')).toBeVisible();
    await expect(page.getByRole('alert').filter({ hasText: 'Ends 5 days' })).toHaveText('⚠ Ends 5 days after it starts. Check the end time.');
  });
});

test.describe('The hidden site', () => {
  test('visitors see Under Maintenance, and the couple can still preview the real site', async ({ page, admin, signIn }) => {
    await admin.settings({ isPublic: false });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Under Maintenance' })).toBeVisible();

    await signIn();
    await page.goto('/dashboard/preview');
    await expect(page.getByRole('heading', { name: 'Preview' })).toBeVisible();
    await expect.poll(async () => (await page.context().cookies()).some(c => c.name === 'preview_token')).toBe(true);
    await page.goto('/');
    await expect(page.getByText(/Preview: the site is not public/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Under Maintenance' })).toBeHidden();
  });
});

test.describe('Copying photos to Google Drive', () => {
  test('the Gallery tab opens from its link and explains the Google Drive copies', async ({ page, signIn }) => {
    await signIn();
    await page.goto('/dashboard/content?tab=gallery&drive=cancelled');
    const card = page.getByRole('region', { name: 'Google Drive' });
    await expect(card).toContainText('Before the Wedding');
    await expect(card).toContainText('Wedding Day & After');
    await expect(card.getByRole('status')).toHaveText('Connecting was cancelled. Nothing was changed.');
    // The browser tests' server has no Google Cloud settings.
    await expect(card).toContainText("isn't set up on the server yet");
  });
});

