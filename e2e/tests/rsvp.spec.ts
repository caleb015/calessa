import { test, expect } from '../support/fixtures';
import { query } from '../support/db';
import { openInvitation } from '../support/guest';

test.describe('A guest replying', () => {
  test('finds their invitation with their code, boops Odie, and accepts', async ({ page, admin }) => {
    const ana = await admin.guest({ primaryName: 'Ana Cruz', email: 'ana@example.com' });

    await page.goto('/rsvp');
    await page.getByLabel('Invitation code').fill(ana.invitationCode.toLowerCase());
    await page.getByRole('button', { name: "Boop Odie's nose to open your invitation" }).click();

    await expect(page.getByRole('heading', { name: 'Hello, Ana Cruz!' })).toBeVisible();
    await expect(page.getByText(/^Please reply by /)).toBeVisible();
    await page.getByRole('button', { name: 'Joyfully Accept' }).click();
    await expect(page.getByPlaceholder('your@email.com')).toHaveValue('ana@example.com');
    await page.getByRole('button', { name: 'Submit RSVP' }).click();

    await expect(page.getByRole('heading', { name: 'See you there!' })).toBeVisible();
    const [rsvp] = await query<{ status: string }>('select status from "Rsvp" r join "Guest" g on g.id = r."guestId" where g."primaryName" = $1', ['Ana Cruz']);
    expect(rsvp.status).toBe('ATTENDING');
  });

  test('names a plus one, who joins the guest list and can be seated', async ({ page, admin, signIn }) => {
    const nico = await admin.guest({ primaryName: 'Nico Reyes', email: 'nico@example.com', plusOneAllowed: true, group: 'Friends' });

    await openInvitation(page, nico.invitationCode, 'Hello, Nico Reyes!');
    await page.getByLabel('Plus-one name').fill('Ben Lim');
    await page.getByRole('button', { name: 'Submit RSVP' }).click();
    await expect(page.getByRole('heading', { name: 'See you there!' })).toBeVisible();

    await signIn();
    await page.goto('/dashboard/guests');
    const benRow = page.getByRole('row').filter({ has: page.getByRole('link', { name: 'Ben Lim' }) });
    await expect(benRow).toHaveAttribute('data-plus-one', 'true'); // listed under Nico
    await expect(benRow).toContainText('Friends');
    await expect(benRow).toContainText('ATTENDING');
    await expect(page.getByRole('row').filter({ has: page.getByRole('link', { name: 'Nico Reyes' }) })).toContainText('+1 plus one');

    await page.goto('/dashboard/seating');
    await expect(page.getByRole('heading', { name: /Unassigned Guests/ })).toBeVisible();
    await expect(page.getByText('Ben Lim', { exact: true })).toBeVisible();
  });
});

test.describe('A guest replying, in less common situations', () => {
  test('declines without an email when nobody on the invitation is coming', async ({ page, admin }) => {
    const sam = await admin.guest({ primaryName: 'Sam Uy' }); // no email on file
    await openInvitation(page, sam.invitationCode, 'Hello, Sam Uy!');
    await page.getByRole('button', { name: 'Regretfully Decline' }).click();
    await expect(page.getByPlaceholder('your@email.com')).toBeHidden();
    await page.getByRole('button', { name: 'Submit RSVP' }).click();
    await expect(page.getByRole('heading', { name: "We'll miss you!" })).toBeVisible();
    const [rsvp] = await query<{ status: string }>('select r.status from "Rsvp" r join "Guest" g on g.id = r."guestId" where g."primaryName" = $1', ['Sam Uy']);
    expect(rsvp.status).toBe('DECLINED');
  });

  test('answers for everyone on their invitation, dietary needs included', async ({ page, admin }) => {
    const marco = await admin.guest({ primaryName: 'Marco Reyes', email: 'marco@example.com' });
    await admin.guest({ primaryName: 'Ella Reyes', plusOneOfId: marco.id });
    await openInvitation(page, marco.invitationCode, 'Hello, Marco Reyes & Ella Reyes!');
    await page.getByRole('group', { name: "Ella Reyes's answer" }).getByRole('button', { name: 'Attending', exact: true }).click();
    await page.getByLabel("Ella Reyes's dietary restrictions").fill('Vegetarian');
    await page.getByRole('button', { name: 'Submit RSVP' }).click();
    await expect(page.getByRole('heading', { name: 'See you there!' })).toBeVisible();
    const [ella] = await query<{ status: string; dietaryRestrictions: string }>('select r.status, r."dietaryRestrictions" from "Rsvp" r join "Guest" g on g.id = r."guestId" where g."primaryName" = $1', ['Ella Reyes']);
    expect(ella).toEqual({ status: 'ATTENDING', dietaryRestrictions: 'Vegetarian' });
  });

  test('declining also declines the plus one they added, whose answer is locked', async ({ page, admin }) => {
    const nico = await admin.guest({ primaryName: 'Nico Reyes', email: 'nico@example.com', plusOneAllowed: true });
    await admin.rsvp(nico.invitationCode, { status: 'ATTENDING', attendeeCount: 1, email: 'nico@example.com', plusOneName: 'Ben Lim' });
    await openInvitation(page, nico.invitationCode, 'Hello, Nico Reyes & Ben Lim!');
    await expect(page.getByText('Ben Lim is on your invitation.')).toBeVisible(); // one plus one per guest from the form

    await page.getByRole('button', { name: 'Regretfully Decline' }).click();
    const ben = page.getByRole('group', { name: "Ben Lim's answer" });
    await expect(ben.getByRole('button', { name: 'Not attending' })).toHaveAttribute('aria-pressed', 'true');
    await expect(ben.getByRole('button', { name: 'Attending', exact: true })).toBeDisabled();
    await expect(page.getByText('Ben Lim was added by you, so they follow your answer.')).toBeVisible();
    await page.getByRole('button', { name: 'Update RSVP' }).click();
    await expect(page.getByRole('heading', { name: "We'll miss you!" })).toBeVisible();
    const [row] = await query<{ status: string }>('select r.status from "Rsvp" r join "Guest" g on g.id = r."guestId" where g."primaryName" = $1', ['Ben Lim']);
    expect(row.status).toBe('DECLINED');
  });

  test('is asked to choose again after Maybe is switched off, and can still save', async ({ page, admin }) => {
    await admin.settings({ allowMaybe: true });
    const ana = await admin.guest({ primaryName: 'Ana Cruz', email: 'ana@example.com' });
    await admin.rsvp(ana.invitationCode, { status: 'MAYBE', attendeeCount: 1, email: 'ana@example.com' });
    await admin.settings({ allowMaybe: false });

    await openInvitation(page, ana.invitationCode, 'Hello, Ana Cruz!');
    await expect(page.getByText('You answered Maybe before, which is no longer an option.', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Update RSVP' }).click();
    await expect(page.getByText('Please choose whether you will attend.')).toBeVisible();
    await page.getByRole('button', { name: 'Joyfully Accept' }).click();
    await page.getByRole('button', { name: 'Update RSVP' }).click();
    await expect(page.getByRole('heading', { name: 'See you there!' })).toBeVisible();
  });

  test('sees "RSVPs Are Closed" once the deadline has passed, instead of the form', async ({ page, admin }) => {
    const ana = await admin.guest({ primaryName: 'Ana Cruz' });
    await admin.settings({ rsvpDeadline: new Date(Date.now() - 60_000).toISOString() });
    await openInvitation(page, ana.invitationCode, 'RSVPs Are Closed');
    await expect(page.getByText(/^The deadline to reply was /)).toBeVisible();
    await expect(page.getByRole('link', { name: 'please contact us' })).toHaveAttribute('href', '/contact');
    await expect(page.getByRole('button', { name: 'Submit RSVP' })).toBeHidden();
  });

  test('opens their invitation from a link typed in lower case', async ({ page, admin }) => {
    const ana = await admin.guest({ primaryName: 'Ana Cruz' });
    await openInvitation(page, ana.invitationCode.toLowerCase(), 'Hello, Ana Cruz!');
  });
});
