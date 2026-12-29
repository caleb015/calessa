import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GuestsPage from '@/app/dashboard/guests/page';
import { adminApi } from '@/lib/adminApi';

jest.mock('@/lib/adminApi', () => ({
  adminApi: {
    getGuests: jest.fn(),
    getSettings: jest.fn(),
    exportGuestsCsv: () => '/admin/export/guests.csv',
  },
}));

const guest = (id: string, primaryName: string, extra: object = {}) => ({
  id, primaryName, email: null, group: null, allowedPartySize: 1, plusOneAllowed: false, requiresMealSelection: false,
  invitationCode: id.toUpperCase(), rsvp: null, plusOneOfId: null, plusOneOf: null, plusOnes: [], seatingAssignment: null, ...extra,
});
const guests = [
  guest('ana', 'Ana Cruz', { seatingAssignment: { seatLabel: 'Seat 2', table: { id: 't1', tableNumber: 3, name: 'Family' } } }),
  guest('ben', 'Ben Lim', { rsvp: { status: 'ATTENDING' } }),
  guest('cara', 'Cara Tan', { rsvp: { status: 'ATTENDING' }, seatingAssignment: { seatLabel: null, table: { id: 't2', tableNumber: null, name: 'Sweetheart' } } }),
];

const rows = () => screen.getAllByRole('row').slice(1); // without the header
const names = () => rows().map(r => within(r).getByRole('link').textContent);
const seatCell = (name: string) => within(screen.getByRole('link', { name }).closest('tr')!).getByTestId('seat');

beforeEach(() => {
  (adminApi.getGuests as jest.Mock).mockResolvedValue(guests);
  (adminApi.getSettings as jest.Mock).mockResolvedValue({ allowMaybe: false });
});

describe('Seat column on the guest list', () => {
  it("shows each guest's table and seat, or that they aren't assigned yet", async () => {
    render(<GuestsPage />);
    expect(await screen.findByRole('columnheader', { name: 'Seat' })).toBeInTheDocument();
    expect(seatCell('Ana Cruz')).toHaveTextContent('Table 3 — Family · Seat 2');
    expect(seatCell('Cara Tan')).toHaveTextContent('Sweetheart');
    expect(seatCell('Ben Lim')).toHaveTextContent('Not assigned yet');
  });

  it('hides the column on phones and shows the seat under the name instead', async () => {
    render(<GuestsPage />);
    await screen.findByRole('columnheader', { name: 'Seat' });
    expect(screen.getByRole('columnheader', { name: 'Seat' }).className).toContain('hidden md:table-cell');
    expect(seatCell('Ana Cruz').className).toContain('hidden md:table-cell');
    const mobile = (name: string) => within(screen.getByRole('link', { name }).closest('tr')!).getByTestId('seat-mobile');
    expect(mobile('Ana Cruz')).toHaveTextContent('Table 3 — Family · Seat 2');
    expect(mobile('Ben Lim')).toHaveTextContent('No seat yet');
  });

  it('copes with a guest list from before seats were included', async () => {
    (adminApi.getGuests as jest.Mock).mockResolvedValue([{ ...guest('dan', 'Dan Reyes'), seatingAssignment: undefined }]);
    render(<GuestsPage />);
    await screen.findByRole('link', { name: 'Dan Reyes' });
    expect(seatCell('Dan Reyes')).toHaveTextContent('Not assigned yet');
  });
});

describe('Filtering by seat', () => {
  const seatFilter = () => screen.getByRole('combobox', { name: 'Filter by seat' });

  it('shows only seated guests, or only guests without a seat, with the count', async () => {
    render(<GuestsPage />);
    await screen.findByRole('columnheader', { name: 'Seat' });
    expect(names()).toEqual(['Ana Cruz', 'Ben Lim', 'Cara Tan']);

    await userEvent.selectOptions(seatFilter(), 'Assigned a seat');
    expect(names()).toEqual(['Ana Cruz', 'Cara Tan']);
    expect(screen.getByText('2 of 3')).toBeInTheDocument();

    await userEvent.selectOptions(seatFilter(), 'Not assigned yet');
    expect(names()).toEqual(['Ben Lim']);
    expect(screen.getByText('1 of 3')).toBeInTheDocument();

    await userEvent.selectOptions(seatFilter(), 'All seats');
    expect(names()).toHaveLength(3);
  });

  it('works together with the RSVP status filter', async () => {
    render(<GuestsPage />);
    await screen.findByRole('columnheader', { name: 'Seat' });
    await userEvent.selectOptions(screen.getByDisplayValue('All statuses'), 'ATTENDING');
    await userEvent.selectOptions(seatFilter(), 'Not assigned yet');
    expect(names()).toEqual(['Ben Lim']);
  });

  it('says so when nobody matches', async () => {
    (adminApi.getGuests as jest.Mock).mockResolvedValue([guests[1]]);
    render(<GuestsPage />);
    await screen.findByRole('columnheader', { name: 'Seat' });
    await userEvent.selectOptions(seatFilter(), 'Assigned a seat');
    expect(screen.getByText('No guests found.')).toBeInTheDocument();
  });
});
