import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SeatingPage from '@/app/dashboard/seating/page';
import { needsSeat, seatsTaken } from '@/lib/seating';
import { adminApi } from '@/lib/adminApi';

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }), usePathname: () => '/dashboard/seating' }));
jest.mock('@/lib/adminApi', () => {
  const fns: Record<string, jest.Mock> = {};
  return { adminApi: new Proxy(fns, { get: (t, k: string) => (t[k] ??= jest.fn().mockResolvedValue([])) }) };
});
const admin = adminApi as unknown as Record<string, jest.Mock>;

const answer = (status: string, attendeeCount = 1) => ({ status, attendeeCount });

describe('seatsTaken and needsSeat', () => {
  it('counts the people each guest brings', () => {
    expect(seatsTaken(answer('ATTENDING', 3))).toBe(3);
    expect(seatsTaken(answer('ATTENDING', 0))).toBe(1);
    expect(seatsTaken(answer('MAYBE', 2))).toBe(2);
    expect(seatsTaken(null)).toBe(1); // not replied yet: a seat is kept
    expect(seatsTaken(answer('PENDING', 0))).toBe(1);
    expect(seatsTaken(answer('DECLINED', 0))).toBe(0);
  });
  it('says everyone needs a seat except guests who declined', () => {
    expect(needsSeat(answer('ATTENDING'))).toBe(true);
    expect(needsSeat(answer('MAYBE'))).toBe(true);
    expect(needsSeat(null)).toBe(true);
    expect(needsSeat(answer('DECLINED', 0))).toBe(false);
  });
});

describe('Seating page', () => {
  const guest = (id: string, rsvp: { status: string; attendeeCount: number } | null) =>
    ({ id, primaryName: id, invitationCode: id.toUpperCase(), partyName: null, plusOneOf: null, rsvp });
  const seated = (id: string, rsvp: { status: string; attendeeCount: number } | null) =>
    ({ id: `a-${id}`, guestId: id, seatLabel: null, guest: guest(id, rsvp) });

  beforeEach(() => {
    admin.getSettings.mockResolvedValue({ requireUniqueTableNumbers: false, requireUniqueTableNames: false });
    admin.getSeatingTables.mockResolvedValue([{
      id: 't1', tableNumber: 1, name: 'Family', capacity: 8, notes: null,
      assignments: [seated('Ana', answer('ATTENDING', 3)), seated('Ben', answer('DECLINED', 0)), seated('Cy', null), seated('Dee', answer('MAYBE'))],
    }]);
    admin.getUnassignedGuests.mockResolvedValue([guest('Eli', answer('ATTENDING')), guest('Fay', answer('MAYBE')), guest('Gus', null), guest('Hal', answer('DECLINED', 0))]);
  });

  it("flags a seated guest who declined, and shows everyone's answer", async () => {
    render(<SeatingPage />);
    const row = async (name: string) => (await screen.findByText(name, { selector: 'span' })).parentElement!;
    expect(await row('Ben')).toHaveTextContent('Declined, still seated');
    expect(await row('Cy')).toHaveTextContent('Not replied');
    expect(await row('Dee')).toHaveTextContent('Maybe');
    expect(await row('Ana')).toHaveTextContent('3 people');
  });

  it('counts people at each table and overall, not guests', async () => {
    render(<SeatingPage />);
    // Ana brings 3, Cy keeps 1, Dee (maybe) 1, Ben declined 0.
    expect(await screen.findByText('5/8 seated')).toBeInTheDocument();
    expect(screen.getByText(/^5 seated · 3 unassigned/)).toBeInTheDocument();
  });

  it("doesn't count or list guests who declined as unassigned, and says so", async () => {
    render(<SeatingPage />);
    expect(await screen.findByRole('heading', { name: 'Unassigned Guests (3)' })).toBeInTheDocument();
    expect(screen.getByText("1 guest who declined isn't listed, as they don't need a seat.")).toBeInTheDocument();
    expect(screen.queryByText('Hal')).not.toBeInTheDocument();
  });

  it('offers Maybe and not-replied guests in the "Assign guest" picker, but not declined ones', async () => {
    render(<SeatingPage />);
    await userEvent.click(await screen.findByRole('button', { name: /Assign guest/ }));
    await userEvent.click(screen.getByText('Select guest…'));
    const options = screen.getAllByRole('listitem').map(o => o.textContent);
    expect(options.some(o => o?.includes('Eli') && o.includes('1 attending'))).toBe(true);
    expect(options.some(o => o?.includes('Fay') && o.includes('Maybe'))).toBe(true);
    expect(options.some(o => o?.includes('Gus') && o.includes('Not replied yet'))).toBe(true);
    expect(options.some(o => o?.includes('Hal'))).toBe(false);
  });
});
