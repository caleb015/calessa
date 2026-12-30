import { test, expect } from '../support/fixtures';

// Run on a phone-sized screen (the "phone" project in playwright.config.ts).
test.describe('On a phone', () => {
  test("the RSVP page fits: Odie's nose and the code box are on screen without scrolling", async ({ page, admin }) => {
    void admin;
    await page.goto('/rsvp');
    await expect(page.getByRole('button', { name: "Boop Odie's nose to open your invitation" })).toBeInViewport();
    await expect(page.getByLabel('Invitation code')).toBeInViewport();
  });

  test('a guest can reply', async ({ page, admin }) => {
    const ana = await admin.guest({ primaryName: 'Ana Cruz', email: 'ana@example.com' });
    await page.goto(`/rsvp/${ana.invitationCode}`);
    await page.getByRole('button', { name: "Boop Odie's nose to open your invitation" }).click();
    await expect(page.getByRole('heading', { name: 'Hello, Ana Cruz!' })).toBeVisible();
    await page.getByRole('button', { name: 'Submit RSVP' }).click();
    await expect(page.getByRole('heading', { name: 'See you there!' })).toBeVisible();
  });

  test('the dashboard menu opens, and closes once a page is chosen', async ({ page, signIn }) => {
    await signIn();
    await page.goto('/dashboard');
    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('complementary').getByRole('link', { name: 'Guests' }).click();
    await expect(page.getByRole('heading', { name: 'Guests' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open menu' })).toBeVisible();
  });
});
