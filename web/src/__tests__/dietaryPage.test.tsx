import React from 'react';
import { render, screen, within } from '@testing-library/react';
import DietaryPage from '@/app/dashboard/dietary/page';
import DashboardOverview from '@/app/dashboard/page';
import DashboardLayout from '@/app/dashboard/layout';
import { adminApi } from '@/lib/adminApi';

jest.mock('next/navigation', () => ({ usePathname: () => '/dashboard/dietary' }));
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { email: 'us@example.com' }, loading: false, logout: jest.fn() }) }));
jest.mock('@/lib/adminApi', () => ({ adminApi: { getRsvps: jest.fn(), getSummary: jest.fn(), getSettings: jest.fn() } }));

const rsvp = (id: string, primaryName: string, status: string, dietaryRestrictions: string | null, extra: object = {}) => ({
  id: `r-${id}`, status, dietaryRestrictions, mealPreference: null, guest: { id, primaryName, plusOneOf: null }, ...extra,
});

const section = (name: string) => screen.getByRole('region', { name });
const namesIn = (name: string) => within(section(name)).getAllByRole('link').map(a => a.textContent);

beforeEach(() => jest.clearAllMocks());

describe('Dietary page', () => {
  it("lists everyone's dietary restrictions, coming guests first, each linking to their page", async () => {
    (adminApi.getRsvps as jest.Mock).mockResolvedValue([
      rsvp('zoe', 'Zoe Uy', 'ATTENDING', 'Nut allergy', { mealPreference: 'Fish' }),
      rsvp('ana', 'Ana Cruz', 'MAYBE', 'Vegetarian', { guest: { id: 'ana', primaryName: 'Ana Cruz', plusOneOf: { primaryName: 'Ben Lim' } } }),
      rsvp('ben', 'Ben Lim', 'ATTENDING', null),
      rsvp('cy', 'Cy Go', 'ATTENDING', '   '),
      rsvp('dee', 'Dee Sy', 'DECLINED', 'Gluten-free'),
      rsvp('eli', 'Eli Ong', 'PENDING', 'Halal'),
    ]);
    render(<DietaryPage />);
    expect(await screen.findByRole('region', { name: 'Coming' })).toHaveTextContent('Coming 2');
    // Sorted by name; guests with nothing written (or only spaces) are left out.
    expect(namesIn('Coming')).toEqual(['Ana Cruz', 'Zoe Uy']);
    expect(namesIn('Not coming')).toEqual(['Dee Sy', 'Eli Ong']);
    expect(screen.getByRole('link', { name: 'Zoe Uy' })).toHaveAttribute('href', '/dashboard/guests/zoe');

    const zoe = screen.getByRole('link', { name: 'Zoe Uy' }).closest('li')!;
    expect(zoe).toHaveTextContent('Nut allergy');
    expect(zoe).toHaveTextContent('Meal: Fish');
    expect(zoe).toHaveTextContent('Attending');
    const ana = screen.getByRole('link', { name: 'Ana Cruz' }).closest('li')!;
    expect(ana).toHaveTextContent('Plus one of Ben Lim');
    expect(ana).toHaveTextContent('Maybe');
    expect(ana).not.toHaveTextContent('Meal:');
  });

  it('hides the "Not coming" list when everyone with a restriction is coming', async () => {
    (adminApi.getRsvps as jest.Mock).mockResolvedValue([rsvp('zoe', 'Zoe Uy', 'ATTENDING', 'Nut allergy')]);
    render(<DietaryPage />);
    await screen.findByRole('region', { name: 'Coming' });
    expect(screen.queryByRole('region', { name: 'Not coming' })).not.toBeInTheDocument();
  });

  it("says so when nobody who's coming has a restriction", async () => {
    (adminApi.getRsvps as jest.Mock).mockResolvedValue([rsvp('dee', 'Dee Sy', 'DECLINED', 'Gluten-free')]);
    render(<DietaryPage />);
    expect(await screen.findByText("Nobody who's coming has a dietary restriction.")).toBeInTheDocument();
    expect(namesIn('Not coming')).toEqual(['Dee Sy']);
  });

  it('says when there are none yet', async () => {
    (adminApi.getRsvps as jest.Mock).mockResolvedValue([rsvp('ben', 'Ben Lim', 'ATTENDING', null)]);
    render(<DietaryPage />);
    expect(await screen.findByText('No dietary restrictions yet.')).toBeInTheDocument();
  });

  it('keeps a long note with line breaks readable', async () => {
    (adminApi.getRsvps as jest.Mock).mockResolvedValue([rsvp('zoe', 'Zoe Uy', 'ATTENDING', 'Nut allergy\nNo shellfish')]);
    render(<DietaryPage />);
    const note = await screen.findByText(/Nut allergy/);
    expect(note.className).toContain('whitespace-pre-line');
  });

  it('explains what went wrong if the list cannot load', async () => {
    (adminApi.getRsvps as jest.Mock).mockRejectedValue(new Error('offline'));
    render(<DietaryPage />);
    expect(await screen.findByText('Could not load dietary restrictions. Please refresh the page.')).toBeInTheDocument();
  });
});

describe('Finding the Dietary page', () => {
  it('is in the dashboard menu', () => {
    render(<DashboardLayout><p>Page</p></DashboardLayout>);
    expect(within(screen.getByRole('complementary')).getByRole('link', { name: 'Dietary' })).toHaveAttribute('href', '/dashboard/dietary');
  });

  it("opens from the Overview's Dietary Notes number", async () => {
    (adminApi.getSummary as jest.Mock).mockResolvedValue({
      totalGuests: 3, confirmed: 2, declined: 1, maybe: 0, pending: 0, totalHeadcount: 2, plusOneCount: 0, allergyCount: 2, mealCounts: {}, recentRsvps: [],
    });
    (adminApi.getSettings as jest.Mock).mockResolvedValue({ allowMaybe: false });
    render(<DashboardOverview />);
    const tile = (await screen.findByText('Dietary Notes')).parentElement!;
    expect(within(tile).getByRole('link', { name: '2' })).toHaveAttribute('href', '/dashboard/dietary');
  });
});
