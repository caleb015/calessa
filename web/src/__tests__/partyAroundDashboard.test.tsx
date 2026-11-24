import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GuestsPage from '@/app/dashboard/guests/page';
import GuestDetailPage from '@/app/dashboard/guests/[id]/page';
import RsvpsPage from '@/app/dashboard/rsvps/page';
import SeatingPage from '@/app/dashboard/seating/page';
import InviteEmailEditor from '@/components/dashboard/InviteEmailEditor';
import { partyLabel, partyNamesOf } from '@/lib/plusOnes';
import { adminApi } from '@/lib/adminApi';

jest.mock('next/navigation', () => ({ useParams: () => ({ id: 'marco' }), useRouter: () => ({ push: jest.fn() }), usePathname: () => '/dashboard' }));
jest.mock('@/lib/adminApi', () => {
  const fns: Record<string, jest.Mock> = {};
  return {
    adminApi: new Proxy(fns, {
      get: (t, k: string) => (k.startsWith('export') ? () => '/admin/export.csv' : (t[k] ??= jest.fn().mockResolvedValue([]))),
    }),
  };
});
const admin = adminApi as unknown as Record<string, jest.Mock>;

// The Reyes party: Marco (party name "The Reyes Family"), his plus one Ella, and her plus one Theo.
const marco = { id: 'marco', primaryName: 'Marco Reyes', partyName: 'The Reyes Family', plusOneOfId: null, plusOneOf: null };
const ella = { id: 'ella', primaryName: 'Ella Reyes', partyName: null, plusOneOfId: 'marco', plusOneOf: { id: 'marco', primaryName: 'Marco Reyes' } };
const theo = { id: 'theo', primaryName: 'Theo Reyes', partyName: null, plusOneOfId: 'ella', plusOneOf: { id: 'ella', primaryName: 'Ella Reyes' } };
const ana = { id: 'ana', primaryName: 'Ana Lim', partyName: null, plusOneOfId: null, plusOneOf: null };
const listed = (g: object) => ({ group: 'Family', email: null, allowedPartySize: 1, plusOneAllowed: false, requiresMealSelection: false, invitationCode: 'CODE', rsvp: null, ...g });

beforeEach(() => {
  jest.clearAllMocks();
  admin.getSettings.mockResolvedValue({ allowMaybe: false });
});

describe('Party helpers', () => {
  it("labels a guest by their party name, or else whose plus one they are", () => {
    expect(partyLabel(marco)).toBe('The Reyes Family');
    expect(partyLabel(ella)).toBe('Plus one of Marco Reyes');
    expect(partyLabel({ ...ella, partyName: 'Ella & Co' })).toBe('Ella & Co');
    expect(partyLabel(ana)).toBe('');
  });

  it("finds the party names that apply to a guest, up through whoever they're a plus one of", () => {
    const all = [marco, ella, theo, ana];
    expect(partyNamesOf(all, 'theo')).toEqual(['The Reyes Family']);
    expect(partyNamesOf(all, 'marco')).toEqual(['The Reyes Family']);
    expect(partyNamesOf(all, 'ana')).toEqual([]);
  });
});

describe('Guest list', () => {
  beforeEach(() => admin.getGuests.mockResolvedValue([marco, ella, theo, ana].map(listed)));

  it("shows the party name under the guest it belongs to", async () => {
    render(<GuestsPage />);
    const row = (await screen.findByRole('link', { name: 'Marco Reyes' })).closest('tr')!;
    expect(within(row).getByText('The Reyes Family')).toBeInTheDocument();
  });

  it('finds the whole party when searching by its party name', async () => {
    render(<GuestsPage />);
    await screen.findByText('Ana Lim');
    await userEvent.type(screen.getByPlaceholderText('Search name, party or code…'), 'reyes family');
    const names = screen.getAllByRole('row').slice(1).map(r => within(r).getAllByRole('link')[0].textContent);
    expect(names).toEqual(['Marco Reyes', 'Ella Reyes', 'Theo Reyes']);
  });

  it('can set a party name when adding a guest', async () => {
    admin.createGuest.mockResolvedValue({});
    render(<GuestsPage />);
    await screen.findByText('Ana Lim');
    await userEvent.click(screen.getByRole('button', { name: /Add Guest/ }));
    await userEvent.type(screen.getByPlaceholderText('Full name *'), 'Paolo Tan');
    await userEvent.type(screen.getByLabelText('Party name'), 'The Tans');
    await userEvent.click(screen.getAllByRole('button', { name: 'Add Guest' }).at(-1)!);
    await waitFor(() => expect(admin.createGuest).toHaveBeenCalledWith(expect.objectContaining({ primaryName: 'Paolo Tan', partyName: 'The Tans' })));
  });
});

describe('Guest page', () => {
  it('shows the party name in the header', async () => {
    admin.getGuest.mockResolvedValue({ ...listed(marco), notes: null, phone: null, seatingAssignment: null, plusOnes: [] });
    admin.getGuests.mockResolvedValue([marco]);
    render(<GuestDetailPage />);
    const heading = await screen.findByRole('heading', { level: 1, name: 'Marco Reyes' });
    expect(heading.parentElement).toHaveTextContent('· The Reyes Family');
  });
});

describe('RSVPs page', () => {
  it("shows each guest's party under their name", async () => {
    const rsvp = (id: string, guest: object) => ({
      id, status: 'ATTENDING', attendeeCount: 1, email: null, phone: null, plusOneName: null, mealPreference: null,
      dietaryRestrictions: null, message: null, songRequest: null, submittedAt: '2026-11-20T10:00:00Z', guest,
    });
    admin.getRsvps.mockResolvedValue([rsvp('r1', marco), rsvp('r2', ella), rsvp('r3', ana)]);
    render(<RsvpsPage />);
    const cell = async (name: string) => (await screen.findByText(name)).closest('td')!;
    expect(await cell('Marco Reyes')).toHaveTextContent('The Reyes Family');
    expect(await cell('Ella Reyes')).toHaveTextContent('Plus one of Marco Reyes');
    expect((await cell('Ana Lim')).textContent).toBe('Ana Lim');
  });
});

describe('Seating page', () => {
  it('shows parties on unassigned and seated guests, so they can be seated together', async () => {
    admin.getSeatingTables.mockResolvedValue([{ id: 't1', tableNumber: 1, name: 'Family', capacity: 8, notes: null, assignments: [
      { id: 'a1', guestId: 'ella', seatLabel: null, guest: ella },
    ] }]);
    admin.getUnassignedGuests.mockResolvedValue([listed(marco), listed(ana)]);
    render(<SeatingPage />);
    expect((await screen.findByText('Marco Reyes')).parentElement).toHaveTextContent('The Reyes Family');
    expect(screen.getByText('Ella Reyes').parentElement).toHaveTextContent('Plus one of Marco Reyes');
  });
});

describe('Invitation email editor', () => {
  it('explains that the guest name greets the whole party', async () => {
    admin.getInviteEmail.mockResolvedValue({ template: {}, defaults: {}, placeholders: ['{guestName}'] });
    admin.previewInviteEmail.mockResolvedValue({ subject: '', html: '' });
    render(<InviteEmailEditor />);
    expect(await screen.findByText(/greets their whole party/)).toHaveTextContent('their party name if one is set');
  });
});
