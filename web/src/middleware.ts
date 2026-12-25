import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { PATHNAME_HEADER } from '@/lib/linkPreview';

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const inDashboard = pathname === '/dashboard' || pathname.startsWith('/dashboard/');
  if (inDashboard && !request.cookies.get('logged_in')) {
    return NextResponse.redirect(new URL('/login', request.url));
  }
  const headers = new Headers(request.headers);
  headers.set(PATHNAME_HEADER, pathname);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // Every page, but not Next's own files, the API proxy, or files such as images.
  matcher: ['/((?!_next/|api/|.*\\.[^/]+$).*)'],
};
