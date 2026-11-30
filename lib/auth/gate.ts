import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

import { browserPathHeader, safeNextPath, signInPath } from "@/lib/auth/paths";
import { signedInUser } from "@/lib/auth/session";

const normalizedPath = (pathname: string) => {
  return pathname.length > 1 && pathname.endsWith("/")
    ? pathname.slice(0, -1)
    : pathname;
};

const requiresSession = (pathname: string) => {
  return (
    pathname === "/cookbook" ||
    pathname.startsWith("/cookbook/") ||
    pathname === "/bookmarks" ||
    pathname.startsWith("/bookmarks/") ||
    pathname === "/settings" ||
    pathname.startsWith("/settings/") ||
    pathname === "/recipes/new" ||
    /^\/recipes\/[^/]+\/edit$/.test(pathname)
  );
};

const continueRequest = (request: NextRequest, pathname: string) => {
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(
    browserPathHeader,
    `${pathname}${request.nextUrl.search}`,
  );

  return NextResponse.next({
    request: { headers: requestHeaders },
  });
};

const gateRequest = async (request: NextRequest) => {
  const pathname = normalizedPath(request.nextUrl.pathname);
  const sessionCookie = getSessionCookie(request);

  if (requiresSession(pathname) && !sessionCookie) {
    const returnPath = `${pathname}${request.nextUrl.search}`;
    return NextResponse.redirect(new URL(signInPath(returnPath), request.url));
  }

  if (
    sessionCookie &&
    (pathname === "/login" || pathname === "/signup") &&
    (await signedInUser(request.headers))
  ) {
    const destination =
      pathname === "/signup"
        ? "/"
        : safeNextPath(request.nextUrl.searchParams.get("next"));

    return NextResponse.redirect(new URL(destination, request.url));
  }

  return continueRequest(request, pathname);
};

export { gateRequest, requiresSession };
