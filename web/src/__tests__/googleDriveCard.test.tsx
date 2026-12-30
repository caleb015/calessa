import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GoogleDriveCard from '@/components/dashboard/GoogleDriveCard';
import ContentPage from '@/app/dashboard/content/page';
import { adminApi } from '@/lib/adminApi';
import { navigation } from '@/lib/session';

let search = new URLSearchParams();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn() }),
  usePathname: () => '/dashboard/content',
  useSearchParams: () => search,
}));
jest.mock('@/lib/adminApi', () => {
  const fns: Record<string, jest.Mock> = {};
  return { adminApi: new Proxy(fns, { get: (t, k: string) => (t[k] ??= jest.fn().mockResolvedValue([])) }) };
});
const admin = adminApi as unknown as Record<string, jest.Mock>;

const status = (overrides = {}) => ({
  configured: true, connected: true, accountEmail: 'couple@example.com', folderUrl: 'https://drive.google.com/drive/folders/f1',
  copied: 31, waiting: 0, failed: 0, lastError: null, ...overrides,
});

beforeEach(() => {
  search = new URLSearchParams();
  Object.values(admin).forEach(fn => fn.mockReset?.().mockResolvedValue([]));
});

describe('Google Drive card', () => {
  it('explains what is copied and where', async () => {
    admin.getGoogleDrive.mockResolvedValue(status());
    render(<GoogleDriveCard />);
    expect(screen.getByRole('heading', { name: 'Google Drive' })).toBeInTheDocument();
    expect(screen.getByText(/Before the Wedding/)).toBeInTheDocument();
    expect(screen.getByText(/Wedding Day & After/)).toBeInTheDocument();
    expect(screen.getByText(/even before you approve them/)).toBeInTheDocument();
    expect(await screen.findByText(/Connected/)).toBeInTheDocument();
  });

  it("says when the server isn't set up yet", async () => {
    admin.getGoogleDrive.mockResolvedValue(status({ configured: false, connected: false }));
    render(<GoogleDriveCard />);
    expect(await screen.findByText(/isn't set up on the server yet/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect Google Drive' })).not.toBeInTheDocument();
  });

  it("sends the couple to Google's sign-in when they press Connect", async () => {
    admin.getGoogleDrive.mockResolvedValue(status({ connected: false, accountEmail: null, folderUrl: null, copied: 0 }));
    admin.connectGoogleDrive.mockResolvedValue({ url: 'https://accounts.google.com/o/oauth2/v2/auth?x=1' });
    const assign = jest.spyOn(navigation, 'assign').mockImplementation(() => {});
    render(<GoogleDriveCard />);
    await userEvent.click(await screen.findByRole('button', { name: 'Connect Google Drive' }));
    expect(assign).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/v2/auth?x=1');
  });

  it('shows who is connected, the folder, and how many photos are copied or waiting', async () => {
    admin.getGoogleDrive.mockResolvedValue(status({ copied: 31, waiting: 2 }));
    render(<GoogleDriveCard />);
    expect(await screen.findByText('couple@example.com')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open the folder in Google Drive/ })).toHaveAttribute('href', 'https://drive.google.com/drive/folders/f1');
    const progress = screen.getByRole('list', { name: 'Copying progress' });
    expect(progress).toHaveTextContent('31 photos copied');
    expect(progress).toHaveTextContent('2 waiting');
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it("shows photos that couldn't be copied, why, and lets them try again", async () => {
    admin.getGoogleDrive
      .mockResolvedValueOnce(status({ copied: 1, failed: 2, lastError: "Couldn't download the photo from the gallery (404)." }))
      .mockResolvedValue(status({ copied: 1, waiting: 2 }));
    admin.retryGoogleDrive.mockResolvedValue({ requeued: 2 });
    render(<GoogleDriveCard />);
    expect(await screen.findByText("2 couldn't be copied")).toBeInTheDocument();
    expect(screen.getByText(/Last problem: Couldn't download the photo/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(admin.retryGoogleDrive).toHaveBeenCalled();
    expect(await screen.findByText('2 waiting')).toBeInTheDocument();
  });

  it('asks before disconnecting, and says copied photos stay in Drive', async () => {
    admin.getGoogleDrive.mockResolvedValueOnce(status()).mockResolvedValue(status({ connected: false }));
    render(<GoogleDriveCard />);
    await userEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    expect(screen.getByText(/^Stop copying to Google Drive\? Photos already there stay there\. This only stops this site/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(admin.disconnectGoogleDrive).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, disconnect' }));
    expect(admin.disconnectGoogleDrive).toHaveBeenCalled();
    expect(await screen.findByRole('button', { name: 'Connect Google Drive' })).toBeInTheDocument();
  });

  it('shows how connecting went only once: it takes it out of the address, and hides it after Disconnect', async () => {
    admin.getGoogleDrive.mockResolvedValueOnce(status()).mockResolvedValue(status({ connected: false }));
    window.history.replaceState(null, '', '/dashboard/content?tab=gallery&drive=connected');
    search = new URLSearchParams('tab=gallery&drive=connected');
    render(<GoogleDriveCard />);
    expect(screen.getByRole('status')).toHaveTextContent('Google Drive is connected.');
    expect(window.location.search).toBe('?tab=gallery'); // a refresh won't show it again
    await userEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    expect(screen.getByText(/myaccount\.google\.com\/permissions/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Yes, disconnect' }));
    expect(await screen.findByRole('button', { name: 'Connect Google Drive' })).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('never says "connected" when it is not, even if the address says so', async () => {
    admin.getGoogleDrive.mockResolvedValue(status({ connected: false }));
    search = new URLSearchParams('tab=gallery&drive=connected');
    render(<GoogleDriveCard />);
    expect(await screen.findByRole('button', { name: 'Connect Google Drive' })).toBeInTheDocument();
    expect(screen.queryByText(/Google Drive is connected/)).not.toBeInTheDocument();
  });

  it('says how connecting went when Google sends the couple back', async () => {
    admin.getGoogleDrive.mockResolvedValue(status());
    search = new URLSearchParams('tab=gallery&drive=connected');
    const { unmount } = render(<GoogleDriveCard />);
    expect(screen.getByRole('status')).toHaveTextContent('Google Drive is connected.');
    unmount();
    search = new URLSearchParams('drive=cancelled');
    render(<GoogleDriveCard />);
    expect(screen.getByRole('status')).toHaveTextContent('Connecting was cancelled. Nothing was changed.');
  });

  it("says so if the status can't be loaded", async () => {
    admin.getGoogleDrive.mockRejectedValue(new Error('offline'));
    render(<GoogleDriveCard />);
    expect(await screen.findByText(/Couldn't load the Google Drive status/)).toBeInTheDocument();
  });
});

describe('Content page', () => {
  it('opens the Gallery tab from ?tab=gallery, with the Google Drive card', async () => {
    admin.getGoogleDrive.mockResolvedValue(status());
    search = new URLSearchParams('tab=gallery&drive=connected');
    render(<ContentPage />);
    expect(await screen.findByRole('heading', { name: 'Google Drive' })).toBeInTheDocument();
  });

  it('opens Events for an unknown tab', async () => {
    search = new URLSearchParams('tab=nonsense');
    render(<ContentPage />);
    expect(await screen.findByRole('button', { name: /Add event/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Google Drive' })).not.toBeInTheDocument();
  });
});
