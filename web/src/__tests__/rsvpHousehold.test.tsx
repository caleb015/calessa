import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RsvpForm from '@/components/public/RsvpForm';
import { publicApi } from '@/lib/api';

jest.mock('@/lib/api', () => ({
  ...jest.requireActual('@/lib/api'),
  publicApi: { submitRsvp: jest.fn() },
}));

// Marco's plus ones are Ella and (Ella's own plus one) Theo, who already answered himself.
const marco = {
  id: 'marco', primaryName: 'Marco Reyes', email: 'marco@example.com', phone: null,
  allowedPartySize: 1, plusOneAllowed: false, requiresMealSelection: false, rsvp: null,
  household: [
    { id: 'ella', primaryName: 'Ella Reyes', rsvp: null },
    { id: 'theo', primaryName: 'Theo Santos', rsvp: { status: 'DECLINED' as const, dietaryRestrictions: null } },
  ],
};
const settings = { allowMaybe: false, enableMealPreference: false, enableSongRequest: false };
const submitted = () => (publicApi.submitRsvp as jest.Mock).mock.calls[0][1];
const answers = (name: string) => screen.getByRole('group', { name: `${name}'s answer` });

beforeEach(() => {
  (publicApi.submitRsvp as jest.Mock).mockReset().mockResolvedValue({ id: 'r1', status: 'ATTENDING' });
});

describe('Answering for the whole party', () => {
  it("lists everyone on the guest's invitation, with any answer they already gave", () => {
    render(<RsvpForm code="MARCO" guest={marco} settings={settings} />);
    const party = screen.getByRole('list', { name: 'Your party' });
    expect(within(party).getAllByRole('listitem').map(li => li.querySelector('span')!.textContent)).toEqual(['Ella Reyes', 'Theo Santos']);
    expect(within(answers('Ella Reyes')).getAllByRole('button').some(b => b.getAttribute('aria-pressed') === 'true')).toBe(false);
    expect(within(answers('Theo Santos')).getByRole('button', { name: 'Not attending' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('sends an answer for each person chosen, with their dietary restrictions', async () => {
    render(<RsvpForm code="MARCO" guest={marco} settings={settings} />);
    await userEvent.click(within(answers('Ella Reyes')).getByRole('button', { name: 'Attending' }));
    await userEvent.type(screen.getByLabelText("Ella Reyes's dietary restrictions"), 'Vegetarian');
    await userEvent.click(within(answers('Theo Santos')).getByRole('button', { name: 'Attending' }));
    await userEvent.click(screen.getByRole('button', { name: /Submit RSVP/i }));
    expect(submitted()).toMatchObject({
      status: 'ATTENDING',
      household: [
        { guestId: 'ella', status: 'ATTENDING', dietaryRestrictions: 'Vegetarian' },
        { guestId: 'theo', status: 'ATTENDING' },
      ],
    });
  });

  it('leaves out anyone left blank, so they can answer with their own link', async () => {
    render(<RsvpForm code="MARCO" guest={marco} settings={settings} />);
    await userEvent.click(within(answers('Theo Santos')).getByRole('button', { name: 'Not attending' })); // tap again to clear
    await userEvent.click(screen.getByRole('button', { name: /Submit RSVP/i }));
    expect(submitted().household).toEqual([]);
  });

  it('asks for contact details when the guest declines but someone in their party is coming', async () => {
    render(<RsvpForm code="MARCO" guest={marco} settings={settings} />);
    await userEvent.click(screen.getByRole('button', { name: /Regretfully Decline/i }));
    expect(screen.queryByPlaceholderText('your@email.com')).not.toBeInTheDocument();
    await userEvent.click(within(answers('Ella Reyes')).getByRole('button', { name: 'Attending' }));
    expect(screen.getByPlaceholderText('your@email.com')).toHaveValue('marco@example.com');
  });

  it('offers Maybe only when it is turned on', () => {
    const { rerender } = render(<RsvpForm code="MARCO" guest={marco} settings={settings} />);
    expect(within(answers('Ella Reyes')).queryByRole('button', { name: 'Maybe' })).not.toBeInTheDocument();
    rerender(<RsvpForm code="MARCO" guest={marco} settings={{ ...settings, allowMaybe: true }} />);
    expect(within(answers('Ella Reyes')).getByRole('button', { name: 'Maybe' })).toBeInTheDocument();
  });

  it('looks as before for a guest without plus ones', async () => {
    render(<RsvpForm code="ANA" guest={{ ...marco, household: [] }} settings={settings} />);
    expect(screen.queryByRole('list', { name: 'Your party' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Submit RSVP/i }));
    expect(submitted()).not.toHaveProperty('household');
  });
});

describe('Declining for everyone', () => {
  const noEmail = { ...marco, email: null };

  it('lets a guest with no email decline for themselves and their whole party', async () => {
    render(<RsvpForm code="MARCO" guest={noEmail} settings={settings} />);
    await userEvent.click(screen.getByRole('button', { name: /Regretfully Decline/i }));
    await userEvent.click(within(answers('Ella Reyes')).getByRole('button', { name: 'Not attending' }));
    expect(screen.queryByPlaceholderText('your@email.com')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Submit RSVP/i }));
    expect(submitted()).toMatchObject({
      status: 'DECLINED',
      attendeeCount: 0,
      household: [{ guestId: 'ella', status: 'DECLINED' }, { guestId: 'theo', status: 'DECLINED' }],
    });
    // No blank email is sent: the API only needs one when someone is coming.
    expect(submitted().email).toBeUndefined();
    expect(await screen.findByText("We'll miss you!")).toBeInTheDocument();
  });

  it('lets a guest on their own with no email decline', async () => {
    render(<RsvpForm code="ANA" guest={{ ...noEmail, household: [] }} settings={settings} />);
    await userEvent.click(screen.getByRole('button', { name: /Regretfully Decline/i }));
    await userEvent.click(screen.getByRole('button', { name: /Submit RSVP/i }));
    expect(submitted()).toMatchObject({ status: 'DECLINED', attendeeCount: 0 });
    expect(submitted().email).toBeUndefined();
  });

  it('still sends the email on file when declining, trimmed', async () => {
    render(<RsvpForm code="MARCO" guest={{ ...marco, email: ' marco@example.com ' }} settings={settings} />);
    await userEvent.click(screen.getByRole('button', { name: /Regretfully Decline/i }));
    await userEvent.click(screen.getByRole('button', { name: /Submit RSVP/i }));
    expect(submitted()).toMatchObject({ status: 'DECLINED', email: 'marco@example.com' });
  });

  it('asks for the email when a plus one is answered Maybe', async () => {
    render(<RsvpForm code="MARCO" guest={noEmail} settings={{ ...settings, allowMaybe: true }} />);
    await userEvent.click(screen.getByRole('button', { name: /Regretfully Decline/i }));
    expect(screen.queryByPlaceholderText('your@email.com')).not.toBeInTheDocument();
    await userEvent.click(within(answers('Ella Reyes')).getByRole('button', { name: 'Maybe' }));
    expect(screen.getByPlaceholderText('your@email.com')).toBeRequired();
  });

  it("shows the API's message if an RSVP is refused", async () => {
    const { ApiError } = jest.requireActual('@/lib/api');
    (publicApi.submitRsvp as jest.Mock).mockRejectedValue(new ApiError(400, 'Please enter a valid email address'));
    render(<RsvpForm code="MARCO" guest={noEmail} settings={settings} />);
    await userEvent.click(screen.getByRole('button', { name: /Regretfully Decline/i }));
    await userEvent.click(screen.getByRole('button', { name: /Submit RSVP/i }));
    expect(await screen.findByText('Please enter a valid email address')).toBeInTheDocument();
  });
});
