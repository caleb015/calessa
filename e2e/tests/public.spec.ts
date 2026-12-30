import { test, expect } from '../support/fixtures';

test.describe('Public pages', () => {
  test("the footer's Privacy link opens the privacy page", async ({ page, admin }) => {
    void admin;
    await page.goto('/');
    await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy' }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Google Drive' })).toBeVisible();
  });

  test('the RSVP page, which fits one screen, has no footer', async ({ page, admin }) => {
    void admin;
    await page.goto('/rsvp');
    await expect(page.getByLabel('Invitation code')).toBeVisible();
    await expect(page.getByRole('contentinfo')).toHaveCount(0);
  });
});
