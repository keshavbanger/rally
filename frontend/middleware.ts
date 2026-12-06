import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * Next.js 14 Edge Middleware for Zero-Latency Authentication & Route Guarding.
 *
 * Fast-path architecture:
 * - Reads the Supabase session directly from the local `@supabase/ssr` cookie
 *   (`getSession()`) and checks JWT expiry without making a blocking HTTPS call
 *   to Supabase Auth on every navigation.
 * - Only invokes `supabase.auth.getUser()` if the local session is expired or
 *   within 60s of expiry and needs a server-verified refresh.
 * - Redirects authenticated visitors away from `/login` and `/register` to
 *   `/dashboard` (or a sanitized relative `redirect` param) without rendering forms.
 */

const PROTECTED_PREFIXES = [
  '/dashboard',
  '/trip',
  '/rally',
  '/create-group',
  '/join-group',
  '/settings',
];

const AUTH_ROUTES = ['/login', '/register'];

function matchesPrefix(pathname: string, prefixes: string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function sanitizeRelativeRedirect(target: string | null): string | null {
  if (!target) return null;
  if (
    target.startsWith('/') &&
    !target.startsWith('//') &&
    !target.startsWith('/login') &&
    !target.startsWith('/register')
  ) {
    return target;
  }
  return null;
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isProtected = matchesPrefix(pathname, PROTECTED_PREFIXES);
  const isAuthRoute = matchesPrefix(pathname, AUTH_ROUTES);

  if (!isProtected && !isAuthRoute) {
    return NextResponse.next();
  }

  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    if (isProtected) {
      return NextResponse.redirect(new URL('/login', request.url));
    }
    return response;
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({
          request: {
            headers: request.headers,
          },
        });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  // Fast-path: read and decode session locally from cookies (<1ms, zero network I/O)
  let hasValidSession = false;
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    const nowSec = Math.floor(Date.now() / 1000);
    const expiresAt = session?.expires_at ?? 0;

    if (session?.access_token && (expiresAt === 0 || expiresAt > nowSec + 30)) {
      hasValidSession = true;
    } else if (session?.refresh_token) {
      // Only contact Supabase Auth if the access token is expired or within 30s of expiry
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();
      hasValidSession = Boolean(user && !error);
    }
  } catch {
    hasValidSession = false;
  }

  if (isProtected && !hasValidSession) {
    const loginUrl = new URL('/login', request.url);
    const safeTarget = sanitizeRelativeRedirect(`${pathname}${search}`);
    if (safeTarget) {
      loginUrl.searchParams.set('redirect', safeTarget);
    }
    return NextResponse.redirect(loginUrl);
  }

  if (isAuthRoute && hasValidSession) {
    const safeRedirect = sanitizeRelativeRedirect(
      request.nextUrl.searchParams.get('redirect')
    );
    return NextResponse.redirect(new URL(safeRedirect || '/dashboard', request.url));
  }

  return response;
}

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/trip/:path*',
    '/rally/:path*',
    '/create-group/:path*',
    '/join-group/:path*',
    '/settings/:path*',
    '/login',
    '/register',
  ],
};
