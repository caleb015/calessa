import React from 'react';
import { render, screen, within } from '@testing-library/react';
import ContentPage from '@/app/dashboard/content/page';
import EventCardDetails from '@/components/dashboard/EventCardDetails';
import { eventTimeProblem, eventWhen } from '@/lib/eventSummary';
import { adminApi } from '@/lib/adminApi';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn() }),
  usePathname: () => '/dashboard/content',
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock('@/lib/adminApi', () => {
  const fns: Record<string, jest.Mock> = {};
  return { adminApi: new Proxy(fns, { get: (t, k: string) => (t[k] ??= jest.fn().mockResolvedValue([])) }) };
});
const admin = adminApi as unknown as Record<string, jest.Mock>;

// Tests run in Manila time (jest.config.ts), as the couple's browser does.
const at = (manila: string) => new Date(`${manila}+08:00`).toISOString();

describe('eventWhen', () => {
  it('reads as a day and a time range', () => {
    expect(eventWhen(at('2027-02-12T16:00:00'), at('2027-02-12T21:00:00'))).toBe('Fri 12 Feb 2027 · 4:00 PM – 9:00 PM');
  });
  it('names the end day when it ends on another day', () => {
    expect(eventWhen(at('2027-02-12T21:00:00'), at('2027-02-13T01:00:00'))).toBe('Fri 12 Feb 2027 · 9:00 PM – Sat 13 Feb, 1:00 AM');
  });
  it('shows just the start without an end, and nothing without a start', () => {
    expect(eventWhen(at('2027-02-12T16:00:00'), null)).toBe('Fri 12 Feb 2027 · 4:00 PM');
    expect(eventWhen(null, at('2027-02-12T21:00:00'))).toBeNull();
    expect(eventWhen(undefined, undefined)).toBeNull();
  });
});

describe('eventTimeProblem', () => {
  it('flags an end days after the start', () => {
    expect(eventTimeProblem(at('2027-02-12T16:00:00'), at('2027-02-17T21:00:00'))).toBe('Ends 5 days after it starts. Check the end time.');
    expect(eventTimeProblem(at('2027-02-12T23:00:00'), at('2027-02-14T00:30:00'))).toBe('Ends 2 days after it starts. Check the end time.');
  });
  it('flags an end before (or at) the start, or with no start', () => {
    expect(eventTimeProblem(at('2027-02-12T21:00:00'), at('2027-02-12T16:00:00'))).toBe('Ends before it starts. Check the end time.');
    expect(eventTimeProblem(at('2027-02-12T21:00:00'), at('2027-02-12T21:00:00'))).toBe('Ends before it starts. Check the end time.');
    expect(eventTimeProblem(null, at('2027-02-12T21:00:00'))).toBe('Has an end time but no start time.');
  });
  it('is happy with same-day events, ones ending after midnight, and no end time', () => {
    expect(eventTimeProblem(at('2027-02-12T16:00:00'), at('2027-02-12T21:00:00'))).toBeNull();
    expect(eventTimeProblem(at('2027-02-12T21:00:00'), at('2027-02-13T03:00:00'))).toBeNull();
    expect(eventTimeProblem(at('2027-02-12T16:00:00'), null)).toBeNull();
    expect(eventTimeProblem(null, null)).toBeNull();
  });
});

describe('EventCardDetails', () => {
  const full = {
    title: 'Ceremony & Reception', venueName: 'The Emerald Events Place', address: '123 Garden Rd, Tagaytay',
    startTime: at('2027-02-12T16:00:00'), endTime: at('2027-02-12T21:00:00'),
    mapUrl: 'https://maps.google.com/?q=emerald', notes: 'Parking at the back\nShuttle from 3 PM', displayOrder: 1, showOnHomepage: true,
  };
  const row = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling as HTMLElement;

  it('shows when, where, the map, notes, and homepage and order at a glance', () => {
    render(<EventCardDetails event={full} />);
    expect(row('When')).toHaveTextContent('Fri 12 Feb 2027 · 4:00 PM – 9:00 PM');
    expect(row('Where')).toHaveTextContent('The Emerald Events Place');
    expect(row('Where')).toHaveTextContent('123 Garden Rd, Tagaytay');
    const map = within(row('Map')).getByRole('link', { name: 'Open map' });
    expect(map).toHaveAttribute('href', 'https://maps.google.com/?q=emerald');
    expect(map).toHaveAttribute('target', '_blank');
    expect(row('Notes')).toHaveTextContent('Parking at the back');
    expect(screen.getByText('Shown on homepage')).toBeInTheDocument();
    expect(screen.getByText('Display order 1')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says what is missing instead of leaving gaps', () => {
    render(<EventCardDetails event={{ title: 'Afterparty', displayOrder: 0, showOnHomepage: false, notes: '  ' }} />);
    expect(row('When')).toHaveTextContent('No time set yet');
    expect(row('Where')).toHaveTextContent('No venue set yet');
    expect(row('Map')).toHaveTextContent('No map link');
    expect(screen.queryByText('Notes', { selector: 'dt' })).not.toBeInTheDocument();
    expect(screen.getByText('Not on homepage')).toBeInTheDocument();
    expect(screen.getByText('Display order 0')).toBeInTheDocument();
  });

  it('warns about times that look like a mistake', () => {
    render(<EventCardDetails event={{ ...full, endTime: at('2027-02-17T21:00:00') }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Ends 5 days after it starts. Check the end time.');
    expect(row('When')).toHaveTextContent('Fri 12 Feb 2027 · 4:00 PM – Wed 17 Feb, 9:00 PM');
  });

  it('only makes real web links clickable', () => {
    render(<EventCardDetails event={{ ...full, mapUrl: 'javascript:alert(1)' }} />);
    expect(within(row('Map')).queryByRole('link')).not.toBeInTheDocument();
    expect(row('Map')).toHaveTextContent('Not a web link: javascript:alert(1)');
  });
});

describe('Content → Events', () => {
  it('shows the details on each event card', async () => {
    admin.getEvents.mockResolvedValue([
      { id: 'e1', title: 'Ceremony & Reception', tagline: 'Where forever begins', venueName: 'The Emerald Events Place', address: null,
        startTime: at('2027-02-12T16:00:00'), endTime: at('2027-02-17T21:00:00'), mapUrl: null, notes: null, displayOrder: 0, showOnHomepage: true },
    ]);
    render(<ContentPage />);
    expect(await screen.findByText('Ceremony & Reception')).toBeInTheDocument();
    expect(screen.getByText('Where forever begins')).toBeInTheDocument();
    expect(screen.getByText('Fri 12 Feb 2027 · 4:00 PM – Wed 17 Feb, 9:00 PM')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Ends 5 days after it starts');
    expect(screen.getByText('The Emerald Events Place')).toBeInTheDocument();
    expect(screen.getByText('Shown on homepage')).toBeInTheDocument();
  });
});
