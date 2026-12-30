import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DownloadButton from '@/components/dashboard/DownloadButton';
import { authFetch, SessionExpiredError } from '@/lib/session';

jest.mock('@/lib/session', () => {
  const actual = jest.requireActual('@/lib/session');
  return { ...actual, authFetch: jest.fn() };
});
const fetchMock = authFetch as jest.Mock;

let clicked: { href: string; download: string }[] = [];
beforeEach(() => {
  clicked = [];
  fetchMock.mockReset();
  Object.assign(URL, { createObjectURL: jest.fn(() => 'blob:csv'), revokeObjectURL: jest.fn() });
  jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push({ href: this.getAttribute('href') ?? '', download: this.download });
  });
});
afterEach(() => jest.restoreAllMocks());

const button = () => screen.getByRole('button', { name: 'Export CSV' });

describe('DownloadButton', () => {
  it('fetches the file with the login and saves it under its name (a plain link would show "Unauthorized")', async () => {
    fetchMock.mockResolvedValue({ ok: true, blob: async () => new Blob(['"Guest Name"']) });
    render(<DownloadButton url="http://api.test/admin/export/rsvps.csv" filename="rsvps.csv">Export CSV</DownloadButton>);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    await userEvent.click(button());
    expect(fetchMock).toHaveBeenCalledWith('http://api.test/admin/export/rsvps.csv');
    expect(clicked).toEqual([{ href: 'blob:csv', download: 'rsvps.csv' }]);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:csv');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(button()).toBeEnabled();
  });

  it('says so if the download fails, and nothing is saved', async () => {
    fetchMock.mockResolvedValue({ ok: false, blob: async () => new Blob([]) });
    render(<DownloadButton url="u" filename="guests.csv">Export CSV</DownloadButton>);
    await userEvent.click(button());
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't download guests.csv. Please try again.");
    expect(clicked).toEqual([]);
  });

  it('says so if the connection fails', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    render(<DownloadButton url="u" filename="guests.csv">Export CSV</DownloadButton>);
    await userEvent.click(button());
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't download guests.csv.");
  });

  it('shows no error when the login has expired (they are sent to the login page instead)', async () => {
    fetchMock.mockRejectedValue(new SessionExpiredError());
    render(<DownloadButton url="u" filename="rsvps.csv">Export CSV</DownloadButton>);
    await userEvent.click(button());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(clicked).toEqual([]);
  });
});
