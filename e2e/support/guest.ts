import { expect, type Page } from '@playwright/test';

/**
 * Opens a guest's invitation the way they do from the link in their email. The first time, /rsvp/<code>
 * shows Odie with the code filled in, and booping his nose opens it; once they've replied, the link
 * goes straight to their invitation.
 */
export async function openInvitation(page: Page, code: string, greeting: string | RegExp = /^Hello, /): Promise<void> {
  await page.goto(`/rsvp/${code}`);
  const nose = page.getByRole('button', { name: "Boop Odie's nose to open your invitation" });
  const heading = page.getByRole('heading', { name: greeting });
  await expect(nose.or(heading)).toBeVisible();
  if (await nose.isVisible()) await nose.click();
  await expect(heading).toBeVisible();
}
