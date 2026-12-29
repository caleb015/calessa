'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { confirmLeave } from '@/lib/unsavedChanges';
import {
  RxDashboard, RxGear, RxPerson, RxEnvelopeClosed,
  RxTable, RxImage, RxCalendar, RxExit, RxEyeOpen, RxPlay, RxHamburgerMenu, RxCross2, RxReader,
} from 'react-icons/rx';

const navItems = [
  { href: '/dashboard', label: 'Overview', icon: RxDashboard, exact: true },
  { href: '/dashboard/settings', label: 'Settings', icon: RxGear },
  { href: '/dashboard/guests', label: 'Guests', icon: RxPerson },
  { href: '/dashboard/rsvps', label: 'RSVPs', icon: RxEnvelopeClosed },
  { href: '/dashboard/dietary', label: 'Dietary', icon: RxReader },
  { href: '/dashboard/seating', label: 'Seating', icon: RxTable },
  { href: '/dashboard/content', label: 'Content', icon: RxImage },
  { href: '/dashboard/slideshow', label: 'Slideshow', icon: RxPlay },
  { href: '/dashboard/messages', label: 'Messages', icon: RxCalendar },
  { href: '/dashboard/preview', label: 'Preview', icon: RxEyeOpen },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, loading, logout } = useAuth();
  // On phones the menu is a drawer opened from the top bar; it closes once a page is chosen.
  const [menuOpen, setMenuOpen] = useState(false);
  const isActive = (href: string, exact?: boolean) => (exact ? pathname === href : pathname.startsWith(href));
  const current = navItems.find(i => isActive(i.href, i.exact))?.label ?? (pathname.startsWith('/dashboard/profile') ? 'Profile' : 'Dashboard');

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <p className="text-gray-400 text-sm">Loading...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen md:flex bg-gray-50">
      {/* Phone top bar */}
      <header className="md:hidden sticky top-0 z-30 flex items-center gap-3 bg-white border-b border-gray-200 px-4 h-12">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Open menu"
          aria-expanded={menuOpen}
          className="-ml-2 p-2 rounded-md text-gray-700 hover:bg-gray-100"
        >
          <RxHamburgerMenu size={18} />
        </button>
        <span className="font-semibold text-gray-800 text-sm">{current}</span>
      </header>

      {menuOpen && <div className="md:hidden fixed inset-0 z-40 bg-black/30" onClick={() => setMenuOpen(false)} aria-hidden />}

      {/* Sidebar: always shown on computers, a slide-in drawer on phones */}
      <aside
        className={`w-64 md:w-56 bg-white border-r border-gray-200 flex flex-col shrink-0
          fixed inset-y-0 left-0 z-50 transition-transform md:static md:translate-x-0 md:z-auto
          ${menuOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="px-4 py-5 border-b border-gray-200 flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-gray-400 uppercase tracking-widest mb-0.5">Admin</p>
            <p className="font-semibold text-gray-800 text-sm truncate">{user?.email}</p>
          </div>
          <button type="button" onClick={() => setMenuOpen(false)} aria-label="Close menu" className="md:hidden -mr-2 -mt-1 p-2 rounded-md text-gray-500 hover:bg-gray-100">
            <RxCross2 size={16} />
          </button>
        </div>

        <nav className="flex-1 p-2 overflow-y-auto">
          {navItems.map(({ href, label, icon: Icon, exact }) => {
            const active = isActive(href, exact);
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setMenuOpen(false)}
                className={`flex items-center gap-3 px-3 py-2 rounded-md text-sm mb-0.5 transition-colors ${
                  active
                    ? 'bg-gray-900 text-white'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                }`}
              >
                <Icon size={15} />
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="p-2 border-t border-gray-200">
          <Link
            href="/dashboard/profile"
            onClick={() => setMenuOpen(false)}
            className="flex items-center gap-3 px-3 py-2 rounded-md text-sm text-gray-600 hover:bg-gray-100 hover:text-gray-900 transition-colors mb-0.5"
          >
            <RxPerson size={15} />
            Profile
          </Link>
          <button
            onClick={() => { if (confirmLeave()) logout(); }}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm text-gray-600 hover:bg-red-50 hover:text-red-600 transition-colors"
          >
            <RxExit size={15} />
            Logout
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 min-w-0 overflow-auto">
        {children}
      </div>
    </div>
  );
}
