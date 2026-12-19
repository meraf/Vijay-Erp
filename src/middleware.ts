import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from '@/i18n/routing';
import { isPublicPath, loginPath, splitLocale } from '@/modules/auth/lib/public-paths';
import { isSessionToken, sessionCookie } from '@/modules/auth/server/cookie';

const intl = createMiddleware(routing);

/**
 * Sends people without a session cookie to the sign-in page. This is only the first, cheap gate (no database on the
 * edge): pages and routes still check the session and the permission on the server. Sign-in, setup, /verify and
 * /offline stay public; API routes are not matched here (apiRoute guards them; /api/health is public).
 */
export default function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const { locale, rest } = splitLocale(pathname);
  if (locale && !isPublicPath(rest)) {
    const token = request.cookies.get(sessionCookie().name)?.value;
    if (!isSessionToken(token)) {
      const target = new URL(loginPath(locale, `${pathname}${search}`), request.url);
      return NextResponse.redirect(target);
    }
  }
  return intl(request);
}

export const config = {
  // Everything except API routes, Next internals and files with an extension (icons, manifest, fonts).
  matcher: ['/((?!api|trpc|_next|_vercel|.*\\..*).*)'],
};
