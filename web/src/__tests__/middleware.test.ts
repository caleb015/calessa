/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { config, middleware } from '@/middleware';
import { PATHNAME_HEADER } from '@/lib/linkPreview';

const req = (path: string, cookie?: string) =>
  new NextRequest(`https://raissaandcaleb.com${path}`, { headers: cookie ? { cookie } : {} });

describe('Middleware', () => {
  it('still sends visitors who are not logged in from the dashboard to the login page', () => {
    const res = middleware(req('/dashboard/guests'));
    expect(res.headers.get('location')).toBe('https://raissaandcaleb.com/login');
  });

  it('guards the dashboard itself and every page under it, but not look-alike addresses or the login page', () => {
    expect(middleware(req('/dashboard')).headers.get('location')).toBe('https://raissaandcaleb.com/login');
    expect(middleware(req('/dashboard/guests/abc')).headers.get('location')).toBe('https://raissaandcaleb.com/login');
    expect(middleware(req('/dashboardx')).headers.get('location')).toBeNull();
    expect(middleware(req('/login')).headers.get('location')).toBeNull();
  });

  it("replaces an address header the visitor sent themselves with the real one", () => {
    const sneaky = new NextRequest('https://raissaandcaleb.com/rsvp', { headers: { [PATHNAME_HEADER]: '//evil.example' } });
    expect(middleware(sneaky).headers.get(`x-middleware-request-${PATHNAME_HEADER}`)).toBe('/rsvp');
  });

  it('lets a logged-in admin into the dashboard', () => {
    expect(middleware(req('/dashboard', 'logged_in=1')).headers.get('location')).toBeNull();
  });

  it("passes every public page's address along for its link preview (og:url)", () => {
    const res = middleware(req('/rsvp/ABCD1234?x=1'));
    expect(res.headers.get('location')).toBeNull();
    expect(res.headers.get(`x-middleware-request-${PATHNAME_HEADER}`)).toBe('/rsvp/ABCD1234');
  });

  it("runs on pages but not on Next's own files or images", () => {
    const pattern = new RegExp(`^${config.matcher[0]}$`);
    for (const p of ['/', '/rsvp/ABCD1234', '/details', '/dashboard/guests']) expect(p).toMatch(pattern);
    for (const p of ['/_next/static/chunks/a.js', '/_next/image', '/api/health', '/images/link-preview.jpg', '/robots.txt']) expect(p).not.toMatch(pattern);
  });
});
