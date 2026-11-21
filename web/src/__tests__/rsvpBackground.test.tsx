import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RsvpPage from '@/app/(public)/rsvp/page';
import RsvpEntryPage, { DEFAULT_RSVP_BACKGROUND } from '@/components/public/RsvpEntryPage';
import SettingsPage from '@/app/dashboard/settings/page';
import { publicApi } from '@/lib/api';
import { adminApi } from '@/lib/adminApi';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn() }),
  usePathname: () => '/rsvp',
  useSearchParams: () => new URLSearchParams(),
}));
// Draw only the background (it has an empty alt) as a plain img, so its photo can be checked.
jest.mock('next/image', () => ({
  __esModule: true,
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ src, alt }: { src: string; alt: string }) => (alt === '' ? <img data-testid="rsvp-background" src={src} alt="" /> : null),
}));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), publicApi: { getSettings: jest.fn(), getEvents: jest.fn().mockResolvedValue([]) } }));
jest.mock('@/lib/adminApi', () => ({ adminApi: { getSettings: jest.fn(), updateSettings: jest.fn() } }));

const BG = 'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_2400/v1/calessa/garden.jpg';
const settings = (over: object) => ({ coupleNameA: 'Caleb', coupleNameB: 'Raissa', rsvpTagline: null, rsvpSubtext: null, ...over });
const background = () => screen.getByTestId('rsvp-background');

beforeEach(() => jest.clearAllMocks());

describe('RSVP page background', () => {
  it('uses the built-in background by default', () => {
    render(<RsvpEntryPage />);
    expect(background()).toHaveAttribute('src', DEFAULT_RSVP_BACKGROUND);
  });

  it('uses the photo set in Settings', async () => {
    (publicApi.getSettings as jest.Mock).mockResolvedValue(settings({ rsvpBackgroundImageUrl: BG }));
    render(await RsvpPage({ searchParams: Promise.resolve({}) }));
    expect(background()).toHaveAttribute('src', BG);
  });

  it.each([null, '', '   '])('keeps the built-in background when the setting is %p', async value => {
    (publicApi.getSettings as jest.Mock).mockResolvedValue(settings({ rsvpBackgroundImageUrl: value }));
    render(await RsvpPage({ searchParams: Promise.resolve({}) }));
    expect(background()).toHaveAttribute('src', DEFAULT_RSVP_BACKGROUND);
  });

  it('keeps the built-in background if the settings can\'t be loaded', async () => {
    (publicApi.getSettings as jest.Mock).mockRejectedValue(new Error('down'));
    render(await RsvpPage({ searchParams: Promise.resolve({}) }));
    expect(background()).toHaveAttribute('src', DEFAULT_RSVP_BACKGROUND);
  });
});

describe('Settings: RSVP page background', () => {
  beforeEach(() => {
    (adminApi.getSettings as jest.Mock).mockResolvedValue({ coupleNameA: 'Caleb', coupleNameB: 'Raissa', rsvpBackgroundImageUrl: null });
    (adminApi.updateSettings as jest.Mock).mockImplementation(async (body: object) => body);
  });

  it('has a photo field with its own upload box in the RSVP page section', async () => {
    render(<SettingsPage />);
    await screen.findByLabelText('Name A');
    const rsvp = screen.getByRole('region', { name: 'RSVP page' });
    const field = within(rsvp).getByLabelText(/RSVP Page Background/).closest('[data-field]') as HTMLElement;
    expect(within(field).getByLabelText('Choose image file')).toBeInTheDocument();
  });

  it('saves a background photo link', async () => {
    render(<SettingsPage />);
    await screen.findByLabelText('Name A');
    const input = screen.getByLabelText(/RSVP Page Background/);
    await userEvent.click(input);
    await userEvent.paste(BG);
    await userEvent.click(screen.getByRole('button', { name: 'Save Settings' }));
    await waitFor(() => expect(adminApi.updateSettings).toHaveBeenCalledWith(expect.objectContaining({ rsvpBackgroundImageUrl: BG })));
  });
});
