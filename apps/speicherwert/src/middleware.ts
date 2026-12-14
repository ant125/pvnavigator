import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  appendAuthCookiesFromSetAll,
  authCookieWriter,
  getAuthCookieOptions,
  resolveRequestHostname,
} from "@pv-auth/session";

/**
 * Session reader: refreshes the shared PVNAVIGATOR_ session cookie
 * (`@pv-auth/session`, Domain=.pvnavigator.de in production). Login, signup
 * and logout stay on the Hub. The skeleton has no protected pages yet.
 */
export async function middleware(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return NextResponse.next();
  }

  const hostname = resolveRequestHostname(
    request.nextUrl.hostname,
    request.headers.get("host"),
    request.headers.get("x-forwarded-host"),
    request.headers.get("origin"),
  );
  const response = NextResponse.next({ request });

  const supabase = createServerClient(url, key, {
    cookieOptions: getAuthCookieOptions(hostname),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        appendAuthCookiesFromSetAll(cookiesToSet, authCookieWriter(response.headers), hostname);
      },
    },
  });

  await supabase.auth.getUser();
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
