import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RsvpForm from '@/components/public/RsvpForm';
import DashboardOverview from '@/app/dashboard/page';
import GuestsPage from '@/app/dashboard/guests/page';
import RsvpsPage from '@/app/dashboard/rsvps/page';
import GuestDetailPage from '@/app/dashboard/guests/[id]/page';
import { publicApi } from '@/lib/api';
import { adminApi } from '@/lib/adminApi';
import type { RsvpRecord } from '@/types/api';

jest.mock('next/navigation', () => ({ useParams: () => ({ id: 'ana' }), useRouter: () => ({ push: jest.fn() }), usePathname: () => '/dashboard' }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), publicApi: { submitRsvp: jest.fn() } }));
jest.mock('@/lib/adminApi', () => {
  const fns: Record<string, jest.Mock> = {};
  return {
    adminApi: new Proxy(fns, {
      get: (t, k: string) => (k.startsWith('export') ? () => '/admin/export.csv' : (t[k] ??= jest.fn().mockResolvedValue([]))),
    }),
  };
});
const admin = adminApi as unknown as Record<string, jest.Mock>;
const submitted = () => (publicApi.submitRsvp as jest.Mock).mock.calls[0][1];

// Maybe is switched off now, but some answers were given while it was on.
const maybeOff = { allowMaybe: false, enableMealPreference: false, enableSongRequest: false };
const rsvp = (status: RsvpRecord['status']): RsvpRecord => ({
  id: 'r-ana', status, attendeeCount: 1, email: 'ana@example.com', phone: null, plusOneName: null,
  mealPreference: null, dietaryRestrictions: null, message: null, songRequest: null,
});
const ana = {
  id: 'ana', primaryName: 'Ana Cruz', email: 'ana@example.com', phone: null, allowedPartySize: 1,
  plusOneAllowed: false, requiresMealSelection: false, rsvp: null as RsvpRecord | null,
  household: [] as { id: string; primaryName: string; rsvp: { status: RsvpRecord['status']; dietaryRestrictions: string | null } | null }[],
};

beforeEach(() => {
  (publicApi.submitRsvp as jest.Mock).mockReset().mockResolvedValue({ id: 'r1', status: 'ATTENDING' });
});

describe('RSVP form after Maybe is switched off', () => {
  it('asks a guest who answered Maybe to choose again, and only sends an allowed answer', async () => {
    render(<RsvpForm code="ANA" guest={{ ...ana, rsvp: rsvp('MAYBE') }} settings={maybeOff} />);
    expect(screen.queryByRole('button', { name: 'Maybe' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Joyfully Accept/i }).className).not.toContain('bg-[var(--accent)]');
    expect(screen.getByText('You answered Maybe before, which is no longer an option. Please choose Joyfully Accept or Regretfully Decline.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Update RSVP/i }));
    expect(publicApi.submitRsvp).not.toHaveBeenCalled();
    expect(screen.getByText('Please choose whether you will attend.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Regretfully Decline/i }));
    expect(screen.queryByText(/no longer an option/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Update RSVP/i }));
    expect(submitted()).toMatchObject({ status: 'DECLINED' });
  });

  it("leaves someone's earlier Maybe untouched unless the guest answers for them, so the form still saves", async () => {
    const household = [{ id: 'ben', primaryName: 'Ben Lim', rsvp: { status: 'MAYBE' as const, dietaryRestrictions: null } }];
    render(<RsvpForm code="ANA" guest={{ ...ana, household }} settings={maybeOff} />);
    const answers = screen.getByRole('group', { name: "Ben Lim's answer" });
    expect(within(answers).queryByRole('button', { name: 'Maybe' })).not.toBeInTheDocument();
    expect(within(answers).getAllByRole('button').every(b => b.getAttribute('aria-pressed') === 'false')).toBe(true);
    expect(screen.getByText(/Ben Lim answered Maybe before, which is no longer an option\./)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Submit RSVP/i }));
    expect(submitted().household).toEqual([]); // nothing invalid is sent; Ben's answer stays as it was

    (publicApi.submitRsvp as jest.Mock).mockClear();
    await userEvent.click(within(answers).getByRole('button', { name: 'Attending' }));
    expect(screen.queryByText(/Ben Lim answered Maybe before/)).not.toBeInTheDocument();
  });

  it('keeps offering and sending Maybe while it is allowed', async () => {
    render(<RsvpForm code="ANA" guest={{ ...ana, rsvp: rsvp('MAYBE') }} settings={{ ...maybeOff, allowMaybe: true }} />);
    expect(screen.getByRole('button', { name: 'Maybe' }).className).toContain('bg-[var(--accent)]');
    expect(screen.queryByText(/no longer an option/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Update RSVP/i }));
    expect(submitted()).toMatchObject({ status: 'MAYBE' });
  });

  it('asks again when an answer was set back to Pending from the dashboard', async () => {
    render(<RsvpForm code="ANA" guest={{ ...ana, rsvp: rsvp('PENDING') }} settings={maybeOff} />);
    await userEvent.click(screen.getByRole('button', { name: /Update RSVP/i }));
    expect(publicApi.submitRsvp).not.toHaveBeenCalled();
    expect(screen.getByText('Please choose whether you will attend.')).toBeInTheDocument();
  });

  it('starts on Joyfully Accept for a first reply, as before', async () => {
    render(<RsvpForm code="ANA" guest={ana} settings={maybeOff} />);
    await userEvent.click(screen.getByRole('button', { name: /Submit RSVP/i }));
    expect(submitted()).toMatchObject({ status: 'ATTENDING' });
  });
});

describe('Dashboard after Maybe is switched off', () => {
  const summary = (maybe: number) => ({
    totalGuests: 4, confirmed: 2, declined: 1, maybe, pending: 1 - maybe, totalHeadcount: 2, plusOneCount: 0, allergyCount: 0, mealCounts: {}, recentRsvps: [],
  });
  beforeEach(() => admin.getSettings.mockResolvedValue({ allowMaybe: false }));

  it('still shows the Maybe number on the Overview when there are Maybe answers', async () => {
    admin.getSummary.mockResolvedValue(summary(1));
    render(<DashboardOverview />);
    expect(await screen.findByText('Maybe')).toBeInTheDocument();
  });

  it('hides it when Maybe is off and nobody answered Maybe', async () => {
    admin.getSummary.mockResolvedValue(summary(0));
    render(<DashboardOverview />);
    await screen.findByText('Total Guests');
    expect(screen.queryByText('Maybe')).not.toBeInTheDocument();
  });

  it('keeps Maybe in the Guests status filter while someone has that answer', async () => {
    const guest = (id: string, status: string | null) => ({
      id, primaryName: id, email: null, group: null, allowedPartySize: 1, plusOneAllowed: false, requiresMealSelection: false,
      invitationCode: id.toUpperCase(), rsvp: status ? { status } : null, plusOnes: [], seatingAssignment: null,
    });
    admin.getGuests.mockResolvedValue([guest('ana', 'MAYBE'), guest('ben', 'ATTENDING')]);
    const { unmount } = render(<GuestsPage />);
    expect(await screen.findByRole('option', { name: 'MAYBE' })).toBeInTheDocument();
    unmount();

    admin.getGuests.mockResolvedValue([guest('ben', 'ATTENDING')]);
    render(<GuestsPage />);
    await screen.findByRole('option', { name: 'ATTENDING' });
    expect(screen.queryByRole('option', { name: 'MAYBE' })).not.toBeInTheDocument();
  });

  it('keeps a Maybe filter on the RSVPs page while someone has that answer', async () => {
    admin.getRsvps.mockResolvedValue([{
      id: 'r1', status: 'MAYBE', attendeeCount: 1, email: null, phone: null, plusOneName: null, mealPreference: null,
      dietaryRestrictions: null, message: null, songRequest: null, submittedAt: '2026-12-20T10:00:00Z', guest: { id: 'ana', primaryName: 'Ana Cruz' },
    }]);
    render(<RsvpsPage />);
    expect(await screen.findByRole('button', { name: /^MAYBE/ })).toBeInTheDocument();
  });

  it("keeps Maybe in a guest's status list when that's their answer, so it isn't shown wrongly", async () => {
    const detail = (status: string) => ({
      id: 'ana', primaryName: 'Ana Cruz', email: null, phone: null, group: null, allowedPartySize: 1, plusOneAllowed: false,
      requiresMealSelection: false, invitationCode: 'ANA', notes: null, partyName: null, plusOneOfId: null, plusOneOf: null,
      plusOnes: [], seatingAssignment: null, addedBy: null,
      rsvp: { ...rsvp(status as RsvpRecord['status']), submittedAt: '2026-12-20T10:00:00Z', updatedAt: '2026-12-20T10:00:00Z' },
    });
    admin.getGuests.mockResolvedValue([]);
    admin.getSeatingTables.mockResolvedValue([]);
    admin.getGuest.mockResolvedValue(detail('MAYBE'));
    const { unmount } = render(<GuestDetailPage />);
    expect(await screen.findByDisplayValue('MAYBE')).toBeInTheDocument();
    unmount();

    admin.getGuest.mockResolvedValue(detail('ATTENDING'));
    render(<GuestDetailPage />);
    await screen.findByDisplayValue('ATTENDING');
    expect(screen.queryByRole('option', { name: 'MAYBE' })).not.toBeInTheDocument();
  });
});
