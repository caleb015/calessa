import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RsvpForm from '@/components/public/RsvpForm';
import { publicApi } from '@/lib/api';

jest.mock('@/lib/api', () => ({
  ...jest.requireActual('@/lib/api'),
  publicApi: { submitRsvp: jest.fn() },
}));

const guest = (requiresMealSelection: boolean) => ({
  id: 'g1', primaryName: 'Ana Lim', email: 'ana@example.com', phone: null,
  allowedPartySize: 1, plusOneAllowed: false, requiresMealSelection, rsvp: null,
});
const settings = (enableMealPreference: boolean) => ({ allowMaybe: false, enableMealPreference, enableSongRequest: false });
const meal = () => screen.queryByLabelText('Meal preference');

beforeEach(() => {
  (publicApi.submitRsvp as jest.Mock).mockReset().mockResolvedValue({ id: 'r1', status: 'ATTENDING' });
});

describe('Meal preference on the RSVP form', () => {
  it('asks guests who must choose a meal, and sends their choice', async () => {
    render(<RsvpForm code="ANA" guest={guest(true)} settings={settings(true)} />);
    expect(meal()).toBeRequired();
    await userEvent.type(meal()!, 'Fish');
    await userEvent.click(screen.getByRole('button', { name: /Submit RSVP/i }));
    expect((publicApi.submitRsvp as jest.Mock).mock.calls[0][1]).toMatchObject({ mealPreference: 'Fish' });
  });

  it("won't submit without a meal choice", async () => {
    render(<RsvpForm code="ANA" guest={guest(true)} settings={settings(true)} />);
    await userEvent.click(screen.getByRole('button', { name: /Submit RSVP/i }));
    expect(publicApi.submitRsvp).not.toHaveBeenCalled();
  });

  it.each([
    ['the guest needs no meal choice', guest(false), settings(true)],
    ['meal choices are turned off in Settings', guest(true), settings(false)],
  ])("doesn't ask when %s", (_, g, s) => {
    render(<RsvpForm code="ANA" guest={g} settings={s} />);
    expect(meal()).not.toBeInTheDocument();
  });

  it("doesn't ask guests who decline", async () => {
    render(<RsvpForm code="ANA" guest={guest(true)} settings={settings(true)} />);
    await userEvent.click(screen.getByRole('button', { name: /Regretfully Decline/i }));
    expect(meal()).not.toBeInTheDocument();
  });
});
