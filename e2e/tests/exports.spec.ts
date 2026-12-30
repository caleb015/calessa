import { readFileSync } from 'node:fs';
import { test, expect } from '../support/fixtures';

test.describe('Downloading spreadsheets', () => {
  test.beforeEach(async ({ admin, signIn }) => {
    const ana = await admin.guest({ primaryName: 'Ana Cruz', group: 'Family', phone: '+63 917 123 4567' });
    // A guest types something a spreadsheet would run as a formula.
    await admin.rsvp(ana.invitationCode, { status: 'ATTENDING', attendeeCount: 1, email: 'ana@example.com', message: '=HYPERLINK("https://evil.example","Click")' });
    await signIn();
  });

  test('the RSVPs page downloads the replies, with guest text kept as plain text', async ({ page }) => {
    await page.goto('/dashboard/rsvps');
    const download = page.waitForEvent('download');
    await page.getByText('Export CSV').click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('rsvps.csv');
    const csv = readFileSync((await file.path())!, 'utf8');
    expect(csv).toContain('"Ana Cruz"');
    expect(csv).toContain(`"'=HYPERLINK(""https://evil.example"",""Click"")"`);
  });

  test('the Guests page downloads the guest list', async ({ page }) => {
    await page.goto('/dashboard/guests');
    const download = page.waitForEvent('download');
    await page.getByText('Export guests.csv').click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('guests.csv');
    const csv = readFileSync((await file.path())!, 'utf8');
    expect(csv).toContain('"Ana Cruz"');
    expect(csv).toContain(`"'+63 917 123 4567"`);
  });
});
