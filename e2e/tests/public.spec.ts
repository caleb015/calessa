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

  test("the homepage photo row doesn't crash when someone comes back (photos already in the browser's cache)", async ({ page, admin }) => {
    for (const [i, imageUrl] of ['/images/hero.png', '/images/fuji-b2b.jpg', '/images/rsvp-bg.jpg', '/images/link-preview.jpg'].entries()) {
      await admin.call('POST', '/admin/gallery', { imageUrl, title: `Photo ${i + 1}`, isPublished: true, showOnHomepage: true, displayOrder: i });
    }
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    for (let visit = 1; visit <= 3; visit++) {
      await page.goto('/');
      await expect(page.getByAltText('Photo 1').first()).toBeAttached();
      await page.waitForTimeout(1000);
      await expect(page.getByText('Application error')).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });
});

