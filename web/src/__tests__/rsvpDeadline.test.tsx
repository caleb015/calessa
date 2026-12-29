import React from 'react';
import { render, screen } from '@testing-library/react';
import RsvpInvitationView from '@/components/public/RsvpInvitationView';
import { deadlinePassed, formatDeadline } from '@/lib/details';
import type { WeddingSettings } from '@/types/api';

jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), publicApi: { submitRsvp: jest.fn() } }));

const guest = {
  id: 'ana', primaryName: 'Ana Cruz', email: null, phone: null, allowedPartySize: 1,
  plusOneAllowed: false, requiresMealSelection: false, rsvp: null, household: [],
};
const settings = (rsvpDeadline: string | null, isRsvpEnabled = true) =>
  ({ isRsvpEnabled, allowMaybe: false, enableMealPreference: false, enableSongRequest: false, rsvpDeadline }) as unknown as WeddingSettings;
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

describe('formatDeadline and deadlinePassed', () => {
  it('reads as a time and day in the wedding time zone', () => {
    expect(formatDeadline('2027-01-07T12:00:00.000Z')).toBe('8:00 PM on Thursday 7 January 2027');
    expect(formatDeadline('2027-01-07T15:59:00.000Z')).toBe('11:59 PM on Thursday 7 January 2027');
  });
  it('knows when it has passed', () => {
    const deadline = '2027-01-07T12:00:00.000Z';
    expect(deadlinePassed(deadline, Date.parse('2027-01-07T11:59:59Z'))).toBe(false);
    expect(deadlinePassed(deadline, Date.parse('2027-01-07T12:00:01Z'))).toBe(true);
    expect(deadlinePassed(null)).toBe(false);
    expect(deadlinePassed(undefined)).toBe(false);
  });
});

describe('The RSVP deadline on the RSVP page', () => {
  it('tells guests when to reply by, above the form', () => {
    const deadline = inDays(9);
    render(<RsvpInvitationView code="ANA" guest={guest} settings={settings(deadline)} />);
    expect(screen.getByText(`Please reply by ${formatDeadline(deadline)}.`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Submit RSVP/i })).toBeInTheDocument();
  });

  it('says nothing about a deadline when none is set', () => {
    render(<RsvpInvitationView code="ANA" guest={guest} settings={settings(null)} />);
    expect(screen.queryByText(/Please reply by/)).not.toBeInTheDocument();
  });

  it('shows RSVPs are closed straight away once the deadline has passed, instead of the form', () => {
    const deadline = inDays(-1);
    render(<RsvpInvitationView code="ANA" guest={guest} settings={settings(deadline)} />);
    expect(screen.getByRole('heading', { name: 'RSVPs Are Closed' })).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`The deadline to reply was ${formatDeadline(deadline)}`))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'please contact us' })).toHaveAttribute('href', '/contact');
    expect(screen.queryByRole('button', { name: /Submit RSVP/i })).not.toBeInTheDocument();
  });

  it('still shows the closed page when RSVPs are switched off', () => {
    render(<RsvpInvitationView code="ANA" guest={guest} settings={settings(inDays(9), false)} />);
    expect(screen.getByRole('heading', { name: 'RSVPs Are Closed' })).toBeInTheDocument();
    expect(screen.getByText(/no longer accepting RSVPs/)).toBeInTheDocument();
  });

  it('shows "Invitation Not Found" for a wrong code, whatever the deadline', () => {
    render(<RsvpInvitationView code="NOPE" guest={null} settings={settings(inDays(-1))} />);
    expect(screen.getByRole('heading', { name: 'Invitation Not Found' })).toBeInTheDocument();
  });
});
