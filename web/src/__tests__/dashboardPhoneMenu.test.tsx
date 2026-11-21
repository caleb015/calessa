import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DashboardLayout from '@/app/dashboard/layout';

jest.mock('next/navigation', () => ({ usePathname: () => '/dashboard/guests/abc' }));
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { email: 'us@example.com' }, loading: false, logout: jest.fn() }) }));

const menu = () => screen.getByRole('complementary');
const isOpen = () => menu().className.includes(' translate-x-0');

describe('Dashboard menu on phones', () => {
  it('shows a top bar naming the current page, with the menu tucked away', () => {
    render(<DashboardLayout><p>Page</p></DashboardLayout>);
    expect(within(screen.getByRole('banner')).getByText('Guests')).toBeInTheDocument();
    expect(isOpen()).toBe(false);
    expect(menu().className).toContain('md:translate-x-0'); // always shown on computers
  });

  it('opens the menu, and closes it with the close button or once a page is chosen', async () => {
    render(<DashboardLayout><p>Page</p></DashboardLayout>);
    await userEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    expect(isOpen()).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Close menu' }));
    expect(isOpen()).toBe(false);

    await userEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    await userEvent.click(within(menu()).getByRole('link', { name: 'Seating' }));
    expect(isOpen()).toBe(false);
  });
});
