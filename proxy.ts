import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import crypto from 'node:crypto';

const isE2EHttp = process.env.E2E_HTTP_ONLY === '1';

const SESSION_COOKIE_NAME =
  process.env.NODE_ENV === 'production' && !isE2EHttp ? '__Host-sid' : 'academic_sid';

const MUST_CHANGE_COOKIE_NAME =
  process.env.NODE_ENV === 'production' && !isE2EHttp ? '__Host-mcp' : 'academic_mcp';

const ROLE_COOKIE_NAME =
  process.env.NODE_ENV === 'production' && !isE2EHttp ? '__Host-role' : 'academic_role';

// Routes requiring authenticated session
const PROTECTED_PREFIXES = ['/courses', '/exams', '/codes', '/settings', '/account', '/notifications', '/doctor'];
const STUDENT_ONLY_PREFIXES = ['/courses', '/exams', '/codes', '/settings', '/notifications'];

/**
 * NOTE: The proxy is a routing hint, not a security boundary.
 * Actual authentication, authorization, and ownership checks are strictly enforced
 * inside Server Components, Server Actions, and Route Handlers via requireAuth().
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Skip static assets, images, API routes, cron, and internal Next.js requests
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api/') ||
    pathname.includes('.')
  ) {
    return NextResponse.next();
  }

  const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const isProtectedPath =
    pathname === '/' ||
    PROTECTED_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(prefix + '/')
    );

  // 2. Unauthenticated user without cookie trying to access a protected route -> redirect to /login
  if (!sessionCookie && isProtectedPath) {
    const loginUrl = new URL('/login', request.url);
    return NextResponse.redirect(loginUrl);
  }

  // 3. User with active session but required password change -> deterministically enforce /account/change-password
  const mustChangeCookie = request.cookies.get(MUST_CHANGE_COOKIE_NAME)?.value;
  if (sessionCookie && mustChangeCookie === '1') {
    const isAllowedForPasswordChange =
      pathname === '/account/change-password' ||
      pathname.startsWith('/account/change-password/');

    if (!isAllowedForPasswordChange && isProtectedPath) {
      const changePasswordUrl = new URL('/account/change-password', request.url);
      return NextResponse.redirect(changePasswordUrl);
    }
  }

  // 3b. Cross-role routing hints (DB-enforced authoritatively in Server Components/Actions/APIs)
  const roleCookie = request.cookies.get(ROLE_COOKIE_NAME)?.value;
  if (sessionCookie && roleCookie) {
    const isDoctorRoute = pathname === '/doctor' || pathname.startsWith('/doctor/');
    const isStudentOnlyRoute =
      pathname === '/' ||
      STUDENT_ONLY_PREFIXES.some(
        (prefix) => pathname === prefix || pathname.startsWith(prefix + '/')
      );

    if (roleCookie === 'student' && isDoctorRoute) {
      return NextResponse.redirect(new URL('/', request.url));
    }

    if (roleCookie === 'instructor' && isStudentOnlyRoute) {
      return NextResponse.redirect(new URL('/doctor', request.url));
    }
  }

  // 4. Generate per-request cryptographic nonce for CSP
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const isDev = process.env.NODE_ENV === 'development';

  const cspHeader = `
    default-src 'self';
    script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://challenges.cloudflare.com${isDev ? " 'unsafe-eval'" : ''};
    style-src 'self' 'unsafe-inline';
    img-src 'self' data: blob:;
    media-src 'self' https:;
    font-src 'self' data:;
    object-src 'none';
    base-uri 'self';
    form-action 'self';
    frame-src 'self' https://challenges.cloudflare.com;
    connect-src 'self' https://challenges.cloudflare.com;
    frame-ancestors 'none';
  `.replace(/\s{2,}/g, ' ').trim();

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', cspHeader);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
  response.headers.set('Content-Security-Policy', cspHeader);

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
