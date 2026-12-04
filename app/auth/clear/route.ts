import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { revokeSession, validateSession } from '@/server/auth/session';
import {
  SESSION_COOKIE_NAME,
  MUST_CHANGE_COOKIE_NAME,
  ROLE_COOKIE_NAME,
} from '@/server/auth/cookies';

export const maxDuration = 30;

const isE2EHttp = process.env.E2E_HTTP_ONLY === '1';

function getClearCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production' && !isE2EHttp,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: 0,
  };
}

function isCrossSiteRequest(request: Request, requireSameOriginHeader: boolean): boolean {
  const secFetchSite = request.headers.get('sec-fetch-site');
  if (secFetchSite === 'cross-site') {
    return true;
  }

  const reqUrl = new URL(request.url);
  const normalizeHost = (host: string) => host.replace(/^127\.0\.0\.1/, 'localhost');

  const origin = request.headers.get('origin');
  if (origin) {
    try {
      const originUrl = new URL(origin);
      if (normalizeHost(originUrl.host) !== normalizeHost(reqUrl.host)) {
        return true;
      }
      return false;
    } catch {
      return true;
    }
  }

  const referer = request.headers.get('referer');
  if (referer) {
    try {
      const refUrl = new URL(referer);
      if (normalizeHost(refUrl.host) !== normalizeHost(reqUrl.host)) {
        return true;
      }
      return false;
    } catch {
      return true;
    }
  }

  if (requireSameOriginHeader && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return true;
  }

  return false;
}

function buildClearResponse(request: Request): NextResponse {
  const reqUrl = new URL(request.url);
  const reasonParam = reqUrl.searchParams.get('reason');
  const reason = reasonParam === 'logged_out' ? 'logged_out' : 'expired';

  const url = new URL(`/login?reason=${reason}`, request.url);
  const response = NextResponse.redirect(url, 303);
  const clearOpts = getClearCookieOptions();

  // RFC 6265bis: __Host-* cookie deletions MUST include Secure and Path=/
  response.cookies.set(SESSION_COOKIE_NAME, '', clearOpts);
  response.cookies.set(MUST_CHANGE_COOKIE_NAME, '', clearOpts);
  response.cookies.set(ROLE_COOKIE_NAME, '', clearOpts);
  return response;
}

/**
 * GET /auth/clear: Safe cleanup endpoint for stale/expired sessions redirected from requireAuth().
 * Never revokes a still-valid active session on GET (prevents GET-based logout CSRF).
 */
export async function GET(request: Request) {
  if (isCrossSiteRequest(request, false)) {
    return new Response('Forbidden: Cross-site request rejected', { status: 403 });
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (token) {
    try {
      const activeSession = await validateSession(token);
      if (activeSession) {
        const destination = activeSession.mustChangePassword
          ? '/account/change-password'
          : activeSession.role === 'instructor'
            ? '/doctor'
            : '/';
        return NextResponse.redirect(new URL(destination, request.url), 303);
      }
    } catch {
      // If DB validation fails during cleanup, proceed to clear local cookies safely
    }
  }

  return buildClearResponse(request);
}

/**
 * POST /auth/clear: Explicitly revokes active session and clears all auth cookies.
 */
export async function POST(request: Request) {
  if (isCrossSiteRequest(request, true)) {
    return new Response('Forbidden: Cross-site request rejected', { status: 403 });
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (token) {
    try {
      await revokeSession(token);
    } catch {
      // Ignore database connection failures during cleanup
    }
  }

  return buildClearResponse(request);
}
