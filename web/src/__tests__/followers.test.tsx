import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { alsoUpdatedMessage } from '@/lib/followers';
import RsvpsPage from '@/app/dashboard/rsvps/page';
import GuestDetailPage from '@/app/dashboard/guests/[id]/page';
import { adminApi } from '@/lib/adminApi';

jest.mock('next/navigation', () => ({ useParams: () => ({ id: 'ben' }), useRouter: () => ({ push: jest.fn() }), usePathname: () => '/dashboard' }));
jest.mock('@/lib/adminApi', () => {
  const fns: Record<string, jest.Mock> = {};
  return {
    adminApi: new Proxy(fns, {
      get: (t, k: string) => (k.startsWith('export') ? () => '/admin/export.csv' : (t[k] ??= jest.fn().mockResolvedValue([]))),
    }),
  };
});
const admin = adminApi as unknown as Record<string, jest.Mock>;

describe('alsoUpdatedMessage', () => {
  const change = (primaryName: string, status = 'DECLINED') => ({ id: primaryName, primaryName, status });
  it('names who else changed, and why', () => {
    expect(alsoUpdatedMessage({ alsoUpdated: [change('Ben Lim')] })).toBe("Ben Lim was also set to Declined, because they were added on this guest's RSVP.");
    expect(alsoUpdatedMessage({ alsoUpdated: [change('Ben Lim', 'ATTENDING'), change('Cy Go', 'ATTENDING')] }))
      .toBe("Ben Lim and Cy Go were also set to Attending, because they were added on this guest's RSVP.");
    expect(alsoUpdatedMessage({ alsoUpdated: [change('A'), change('B'), change('C')] })).toMatch(/^A, B and C were also set to Declined/);
  });
  it('says nothing when nobody else changed, or the reply has no list', () => {
    expect(alsoUpdatedMessage({ alsoUpdated: [] })).toBeNull();
    expect(alsoUpdatedMessage({})).toBeNull();
    expect(alsoUpdatedMessage(null)).toBeNull();
  });
});

describe('Changing an answer on the RSVPs page', () => {
  beforeEach(() => {
    admin.getSettings.mockResolvedValue({ allowMaybe: false });
    admin.getRsvps.mockResolvedValue([{
      id: 'r-nico', status: 'ATTENDING', attendeeCount: 1, email: null, phone: null, plusOneName: 'Ben Lim', mealPreference: null,
      dietaryRestrictions: null, message: null, songRequest: null, submittedAt: '2026-12-20T10:00:00Z', guest: { id: 'nico', primaryName: 'Nico Reyes' },
    }]);
  });

  it('says when guests they added were changed too, until dismissed', async () => {
    admin.updateRsvp.mockResolvedValue({ id: 'r-nico', status: 'DECLINED', alsoUpdated: [{ id: 'ben', primaryName: 'Ben Lim', status: 'DECLINED' }] });
    render(<RsvpsPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit RSVP' }));
    await userEvent.selectOptions(screen.getByDisplayValue('ATTENDING'), 'DECLINED');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(admin.updateRsvp).toHaveBeenCalledWith('r-nico', expect.objectContaining({ status: 'DECLINED' }));
    const notice = await screen.findByRole('status');
    expect(notice).toHaveTextContent("Ben Lim was also set to Declined, because they were added on this guest's RSVP.");
    await userEvent.click(within(notice).getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows no message when nobody else changed', async () => {
    admin.updateRsvp.mockResolvedValue({ id: 'r-nico', status: 'DECLINED', alsoUpdated: [] });
    render(<RsvpsPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit RSVP' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe("A guest's page", () => {
  const ben = {
    id: 'ben', primaryName: 'Ben Lim', email: null, phone: null, group: null, allowedPartySize: 1, plusOneAllowed: false,
    requiresMealSelection: false, invitationCode: 'P4WX8TRN', notes: null, partyName: null, plusOneOfId: 'nico',
    plusOneOf: { id: 'nico', primaryName: 'Nico Reyes' }, plusOnes: [], seatingAssignment: null,
    rsvp: { id: 'r-ben', status: 'ATTENDING', attendeeCount: 1, email: null, phone: null, plusOneName: null, mealPreference: null,
      dietaryRestrictions: null, message: null, songRequest: null, submittedAt: '2026-12-20T10:00:00Z', updatedAt: '2026-12-20T10:00:00Z' },
  };
  beforeEach(() => {
    admin.getSettings.mockResolvedValue({ allowMaybe: false });
    admin.getGuests.mockResolvedValue([]);
    admin.getSeatingTables.mockResolvedValue([]);
  });

  it('says who added them on their RSVP, and what that means', async () => {
    admin.getGuest.mockResolvedValue({ ...ben, addedBy: { id: 'nico', primaryName: 'Nico Reyes' } });
    render(<GuestDetailPage />);
    const line = (await screen.findByText(/on their RSVP\. If Nico Reyes declines, Ben Lim is set to Declined too\./));
    expect(within(line).getByRole('link', { name: 'Nico Reyes' })).toHaveAttribute('href', '/dashboard/guests/nico');
  });

  it('says nothing about it for guests added from the dashboard', async () => {
    admin.getGuest.mockResolvedValue({ ...ben, addedBy: null });
    render(<GuestDetailPage />);
    await screen.findByRole('heading', { name: 'Ben Lim' });
    expect(screen.queryByText(/on their RSVP\./)).not.toBeInTheDocument();
  });

  it("says when saving this guest's RSVP changed the guests they added", async () => {
    admin.getGuest.mockResolvedValue({ ...ben, addedBy: null });
    admin.updateRsvp.mockResolvedValue({ id: 'r-ben', alsoUpdated: [{ id: 'cy', primaryName: 'Cy Go', status: 'DECLINED' }] });
    render(<GuestDetailPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Save RSVP' }));
    expect(await screen.findByRole('status')).toHaveTextContent("Cy Go was also set to Declined, because they were added on this guest's RSVP.");
  });
});
