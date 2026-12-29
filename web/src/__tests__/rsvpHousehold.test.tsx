import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RsvpForm from '@/components/public/RsvpForm';
import { publicApi } from '@/lib/api';
import type { RsvpRecord } from '@/types/api';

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

describe('Naming a plus one', () => {
  const withPlusOne = { ...marco, plusOneAllowed: true, household: [] };
  const rsvp = (plusOneName: string): RsvpRecord => ({
    id: 'r-marco', status: 'ATTENDING', attendeeCount: 1, email: 'marco@example.com', phone: null, plusOneName,
    mealPreference: null, dietaryRestrictions: null, message: null, songRequest: null,
  });

  it('sends the name, and says they will be added to the invitation', async () => {
    render(<RsvpForm code="MARCO" guest={withPlusOne} settings={settings} />);
    expect(screen.getByText("We'll add them to your invitation, so you can answer for them here next time.")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Plus-one name'), 'Ben Lim');
    await userEvent.click(screen.getByRole('button', { name: /Submit RSVP/i }));
    expect(submitted()).toMatchObject({ status: 'ATTENDING', plusOneName: 'Ben Lim' });
  });

  it('hides the box, and sends no name, when declining', async () => {
    render(<RsvpForm code="MARCO" guest={withPlusOne} settings={settings} />);
    await userEvent.type(screen.getByLabelText('Plus-one name'), 'Ben Lim');
    await userEvent.click(screen.getByRole('button', { name: /Regretfully Decline/i }));
    expect(screen.queryByLabelText('Plus-one name')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Submit RSVP/i }));
    expect(submitted().plusOneName).toBeUndefined();
  });

  it('does not offer the box to guests without a plus one', () => {
    render(<RsvpForm code="MARCO" guest={{ ...withPlusOne, plusOneAllowed: false }} settings={settings} />);
    expect(screen.queryByLabelText('Plus-one name')).not.toBeInTheDocument();
  });

  it('once they have added a plus one, replaces the box with a note pointing to the contact page', () => {
    const guest = { ...withPlusOne, rsvp: rsvp('Ben Lim'), household: [{ id: 'ben', primaryName: 'Ben Lim', rsvp: { status: 'ATTENDING' as const, dietaryRestrictions: null }, addedByYou: true }] };
    render(<RsvpForm code="MARCO" guest={guest} settings={settings} />);
    expect(screen.queryByLabelText('Plus-one name')).not.toBeInTheDocument();
    expect(screen.getByText(/Ben Lim is on your invitation\. To change who you.re bringing,/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'contact us' })).toHaveAttribute('href', '/contact');
  });

  it('still offers the box when the only plus ones were added from the dashboard', () => {
    const guest = { ...withPlusOne, household: [{ id: 'ella', primaryName: 'Ella Reyes', rsvp: null, addedByYou: false }] };
    render(<RsvpForm code="MARCO" guest={guest} settings={settings} />);
    expect(screen.getByLabelText('Plus-one name')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'contact us' })).not.toBeInTheDocument();
  });

  it('once their plus one is on the invitation, lists them there and leaves the box empty', async () => {
    const guest = { ...withPlusOne, rsvp: rsvp('ben  lim'), household: [{ id: 'ben', primaryName: 'Ben Lim', rsvp: { status: 'ATTENDING' as const, dietaryRestrictions: null } }] };
    render(<RsvpForm code="MARCO" guest={guest} settings={settings} />);
    expect(within(answers('Ben Lim')).getByRole('button', { name: 'Attending' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Plus-one name')).toHaveValue('');
    await userEvent.click(screen.getByRole('button', { name: /Update RSVP/i }));
    expect(submitted().plusOneName).toBeUndefined();
  });

  it('keeps a name they gave before that is not on the invitation', () => {
    render(<RsvpForm code="MARCO" guest={{ ...withPlusOne, rsvp: rsvp('Sam Uy') }} settings={settings} />);
    expect(screen.getByLabelText('Plus-one name')).toHaveValue('Sam Uy');
  });
});

describe('Someone the guest added follows their answer', () => {
  // Marco added Ben on his RSVP; Ella was put on his invitation from the dashboard.
  const guest = {
    ...marco,
    household: [
      { id: 'ben', primaryName: 'Ben Lim', rsvp: { status: 'ATTENDING' as const, dietaryRestrictions: null }, addedByYou: true },
      { id: 'ella', primaryName: 'Ella Reyes', rsvp: { status: 'ATTENDING' as const, dietaryRestrictions: null }, addedByYou: false },
    ],
  };
  const buttonOf = (name: string, label: string) => within(answers(name)).getByRole('button', { name: label });

  it('declines and locks them when the guest declines, with a note, leaving others free', async () => {
    render(<RsvpForm code="MARCO" guest={guest} settings={settings} />);
    expect(screen.queryByText('Ben Lim was added by you, so they follow your answer.')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Regretfully Decline/i }));
    expect(buttonOf('Ben Lim', 'Not attending')).toHaveAttribute('aria-pressed', 'true');
    expect(buttonOf('Ben Lim', 'Attending')).toBeDisabled();
    expect(screen.getByText('Ben Lim was added by you, so they follow your answer.')).toBeInTheDocument();
    expect(buttonOf('Ella Reyes', 'Attending')).toHaveAttribute('aria-pressed', 'true');
    expect(buttonOf('Ella Reyes', 'Attending')).toBeEnabled();

    await userEvent.click(screen.getByRole('button', { name: /Submit RSVP/i }));
    expect(submitted().household).toEqual(expect.arrayContaining([
      expect.objectContaining({ guestId: 'ben', status: 'DECLINED' }),
      expect.objectContaining({ guestId: 'ella', status: 'ATTENDING' }),
    ]));
  });

  it('brings them back, unlocked, when the guest accepts again', async () => {
    render(<RsvpForm code="MARCO" guest={guest} settings={settings} />);
    await userEvent.click(screen.getByRole('button', { name: /Regretfully Decline/i }));
    await userEvent.click(screen.getByRole('button', { name: /Joyfully Accept/i }));
    expect(buttonOf('Ben Lim', 'Attending')).toHaveAttribute('aria-pressed', 'true');
    expect(buttonOf('Ben Lim', 'Not attending')).toBeEnabled();
    expect(screen.queryByText(/follow your answer/)).not.toBeInTheDocument();
    // While coming, the guest can still answer for them.
    await userEvent.click(buttonOf('Ben Lim', 'Not attending'));
    await userEvent.click(screen.getByRole('button', { name: /Submit RSVP/i }));
    expect(submitted().household).toEqual(expect.arrayContaining([expect.objectContaining({ guestId: 'ben', status: 'DECLINED' })]));
  });

  it('opens already declined and locked when the guest had declined', () => {
    const declined = { ...guest, rsvp: { id: 'r', status: 'DECLINED' as const, attendeeCount: 0, email: null, phone: null, plusOneName: null, mealPreference: null, dietaryRestrictions: null, message: null, songRequest: null } };
    render(<RsvpForm code="MARCO" guest={declined} settings={settings} />);
    expect(buttonOf('Ben Lim', 'Not attending')).toHaveAttribute('aria-pressed', 'true');
    expect(buttonOf('Ben Lim', 'Attending')).toBeDisabled();
  });

  it("doesn't ask for an email when everyone is declined this way", async () => {
    render(<RsvpForm code="MARCO" guest={{ ...guest, email: null, household: [guest.household[0]] }} settings={settings} />);
    await userEvent.click(screen.getByRole('button', { name: /Regretfully Decline/i }));
    expect(screen.queryByPlaceholderText('your@email.com')).not.toBeInTheDocument();
  });
});
