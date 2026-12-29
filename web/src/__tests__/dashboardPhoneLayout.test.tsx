import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GuestsPage from '@/app/dashboard/guests/page';
import RsvpsPage from '@/app/dashboard/rsvps/page';
import { adminApi } from '@/lib/adminApi';

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }), usePathname: () => '/dashboard' }));
jest.mock('@/components/dashboard/InviteEmailEditor', () => ({ __esModule: true, default: () => null }));
jest.mock('@/lib/adminApi', () => {
  const fns: Record<string, jest.Mock> = {};
  return {
    adminApi: new Proxy(fns, {
      get: (t, k: string) => (k.startsWith('export') ? () => '/admin/export.csv' : (t[k] ??= jest.fn().mockResolvedValue([]))),
    }),
  };
});
const admin = adminApi as unknown as Record<string, jest.Mock>;

// jsdom doesn't apply CSS, so these check that the phone-only details are there and that the
// columns they stand in for are marked to hide on phones (Tailwind's `hidden md:table-cell`).
const hiddenOnPhones = (el: HTMLElement) => el.className.includes('hidden md:table-cell');

beforeEach(() => {
  jest.clearAllMocks();
  admin.getSettings.mockResolvedValue({ allowMaybe: false });
});

describe('Guest list on phones', () => {
  it("shows each guest's RSVP, group, code, party size and seat under their name, in place of the hidden columns", async () => {
    admin.getGuests.mockResolvedValue([{
      id: 'g1', primaryName: 'Marco Reyes', group: 'Family', invitationCode: 'P3WD8RHN', allowedPartySize: 2,
      email: null, plusOneAllowed: false, requiresMealSelection: false, rsvp: { status: 'ATTENDING' },
    }]);
    render(<GuestsPage />);
    const row = (await screen.findByRole('link', { name: 'Marco Reyes' })).closest('tr')!;
    const [nameCell, ...others] = within(row).getAllByRole('cell');

    const phoneLine = within(nameCell).getByText('P3WD8RHN').parentElement!;
    expect(phoneLine.className).toContain('md:hidden');
    expect(phoneLine).toHaveTextContent('ATTENDING');
    expect(phoneLine).toHaveTextContent('Family');
    expect(phoneLine).toHaveTextContent('Party of 2');
    expect(phoneLine).toHaveTextContent('No seat yet');

    // Group, Code, Party, RSVP and Seat hide on phones; the actions stay.
    expect(others.map(hiddenOnPhones)).toEqual([true, true, true, true, true, false]);
    expect(screen.getAllByRole('columnheader').map(hiddenOnPhones)).toEqual([false, true, true, true, true, true, false]);
  });
});

describe('RSVPs list on phones', () => {
  it('hides Meal and Submitted from the table, and shows them when a row is opened', async () => {
    admin.getRsvps.mockResolvedValue([{
      id: 'r1', status: 'ATTENDING', attendeeCount: 1, email: 'ella@example.com', phone: null, plusOneName: null,
      mealPreference: 'Fish', dietaryRestrictions: 'Vegetarian', message: null, songRequest: null,
      submittedAt: '2026-11-20T10:00:00Z', guest: { id: 'g1', primaryName: 'Ella Reyes' },
    }]);
    render(<RsvpsPage />);
    const row = (await screen.findByText('Ella Reyes')).closest('tr')!;
    const headers = screen.getAllByRole('columnheader');
    expect(headers.filter(hiddenOnPhones).map(h => h.textContent)).toEqual(['Meal', 'Submitted']);

    await userEvent.click(row);
    const details = row.nextElementSibling as HTMLElement;
    const meal = within(details).getByText('Meal').parentElement!;
    expect(meal).toHaveTextContent('Fish');
    expect(meal.className).toContain('md:hidden');
    expect(within(details).getByText('Submitted').parentElement!.className).toContain('md:hidden');
    expect(details).toHaveTextContent('Vegetarian');
  });
});
