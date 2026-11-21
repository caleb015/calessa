import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RsvpInvitationView from '@/components/public/RsvpInvitationView';
import GuestDetailPage from '@/app/dashboard/guests/[id]/page';
import { joinNames, partyGreeting } from '@/lib/partyGreeting';
import { householdOf } from '@/lib/plusOnes';
import { adminApi } from '@/lib/adminApi';

jest.mock('next/navigation', () => ({ useParams: () => ({ id: 'marco' }), useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), publicApi: { submitRsvp: jest.fn() } }));
jest.mock('@/lib/adminApi', () => {
  const fns: Record<string, jest.Mock> = {};
  return { adminApi: new Proxy(fns, { get: (t, k: string) => (t[k] ??= jest.fn().mockResolvedValue({})) }) };
});
const admin = adminApi as unknown as Record<string, jest.Mock>;

const ella = { id: 'ella', primaryName: 'Ella Reyes', rsvp: null };
const theo = { id: 'theo', primaryName: 'Theo Reyes', rsvp: null };

describe('Greeting the party', () => {
  it('joins names the way people write them', () => {
    expect(joinNames(['Ana'])).toBe('Ana');
    expect(joinNames(['Ana', 'Ben'])).toBe('Ana & Ben');
    expect(joinNames(['Ana', 'Ben', 'Cara'])).toBe('Ana, Ben & Cara');
  });

  it('uses the party name when set, otherwise everyone on the invitation', () => {
    expect(partyGreeting({ primaryName: 'Marco Reyes', household: [ella, theo] })).toBe('Marco Reyes, Ella Reyes & Theo Reyes');
    expect(partyGreeting({ primaryName: 'Marco Reyes', partyName: 'The Reyes Family', household: [ella, theo] })).toBe('The Reyes Family');
    expect(partyGreeting({ primaryName: 'Marco Reyes', partyName: '   ', household: [] })).toBe('Marco Reyes');
  });

  it("finds everyone on a guest's invitation, including plus ones' plus ones", () => {
    const list = [
      { id: 'marco', primaryName: 'Marco' }, { id: 'theo', primaryName: 'Theo', plusOneOfId: 'marco' },
      { id: 'ella', primaryName: 'Ella', plusOneOfId: 'marco' }, { id: 'baby', primaryName: 'Baby', plusOneOfId: 'ella' },
      { id: 'other', primaryName: 'Other' },
    ];
    expect(householdOf(list, 'marco').map(g => g.primaryName)).toEqual(['Ella', 'Theo', 'Baby']);
    expect(householdOf(list, 'other')).toEqual([]);
  });

  it.each([
    [{}, 'Hello, Marco Reyes, Ella Reyes & Theo Reyes!'],
    [{ partyName: 'Marco & Theo' }, 'Hello, Marco & Theo!'],
  ])('says hello on the RSVP page (%p)', (over, text) => {
    const guest = {
      id: 'marco', primaryName: 'Marco Reyes', email: null, phone: null, allowedPartySize: 1,
      plusOneAllowed: false, requiresMealSelection: false, rsvp: null, household: [ella, theo], ...over,
    };
    render(<RsvpInvitationView code="MARCO" guest={guest} settings={null} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(text);
  });
});

describe('Setting the party name in the dashboard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    admin.getGuest.mockResolvedValue({
      id: 'marco', primaryName: 'Marco Reyes', partyName: null, email: null, phone: null, group: null, notes: null,
      allowedPartySize: 1, plusOneAllowed: false, requiresMealSelection: false, invitationCode: 'MARCO',
      rsvp: null, seatingAssignment: null, plusOneOfId: null, plusOneOf: null,
      plusOnes: [{ id: 'ella', primaryName: 'Ella Reyes', rsvp: null }],
    });
    admin.getGuests.mockResolvedValue([
      { id: 'marco', primaryName: 'Marco Reyes' }, { id: 'ella', primaryName: 'Ella Reyes', plusOneOfId: 'marco' },
    ]);
    admin.getSeatingTables.mockResolvedValue([]);
    admin.updateGuest.mockResolvedValue({});
  });

  it('previews the greeting and saves the party name with the profile', async () => {
    render(<GuestDetailPage />);
    const field = await screen.findByLabelText('Party name');
    expect(field).toHaveAttribute('placeholder', 'Marco Reyes & Ella Reyes');
    expect(screen.getByText(/Their RSVP page says/)).toHaveTextContent('Hello, Marco Reyes & Ella Reyes!');

    await userEvent.type(field, 'The Reyes Family');
    expect(screen.getByText(/Their RSVP page says/)).toHaveTextContent('Hello, The Reyes Family!');
    await userEvent.click(screen.getByRole('button', { name: 'Save Profile' }));
    await waitFor(() => expect(admin.updateGuest).toHaveBeenCalledWith('marco', expect.objectContaining({ partyName: 'The Reyes Family' })));
  });
});
