import { getSessionCookie } from "better-auth/cookies";
import { io } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { type NextRequest, NextResponse } from "next/server";
import { cache } from "react";

import { auth } from "@/lib/auth/auth";
import {
  type AuthPage,
  decideAuthPage,
  decideGate,
  resolveSignedInUser,
  type ReturnQuery,
  type SessionLookup,
  type SignedInUser,
  signInHref,
} from "@/lib/auth/policy";

type AsyncReturnQuery = ReturnQuery | Promise<ReturnQuery>;

type RequireSignedOut = {
  (page: "/signup" | "/forgot-password" | "/reset-password"): Promise<void>;
  (
    page: "/login",
    searchParams?: AsyncReturnQuery | null,
  ): Promise<string | undefined>;
};

const lookupSession: SessionLookup = (requestHeaders) => {
  return auth.api.getSession({
    headers: requestHeaders,
  });
};

const decodeCookieValue = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const cookiePairs = (header: string) => {
  const pairs = new Map<string, string>();

  for (const part of header.split(";")) {
    const separator = part.indexOf("=");

    if (separator === -1) {
      continue;
    }

    const name = part.slice(0, separator).trim();

    if (name.length === 0) {
      continue;
    }

    pairs.set(name, decodeCookieValue(part.slice(separator + 1).trim()));
  }

  return pairs;
};

// A password change writes the new session with cookies().set, and Next then
// re-renders this page. headers() still carries the request's old session,
// which better-auth has already revoked. cookies() has the new one.
const sessionHeaders = async () => {
  const requestHeaders = new Headers(await headers());
  const pairs = cookiePairs(requestHeaders.get("cookie") ?? "");
  let changed = false;

  for (const cookie of (await cookies()).getAll()) {
    if (pairs.get(cookie.name) !== cookie.value) {
      pairs.set(cookie.name, cookie.value);
      changed = true;
    }
  }

  if (changed) {
    requestHeaders.set(
      "cookie",
      Array.from(
        pairs,
        ([name, value]) => `${name}=${encodeURIComponent(value)}`,
      ).join("; "),
    );
  }

  return requestHeaders;
};

const getSignedInUser = cache(async (): Promise<SignedInUser | null> => {
  // Session expiry uses the current time. Cache Components rejects that
  // during prerender, so suspend before the lookup and fill it per request.
  await io();

  return resolveSignedInUser(await sessionHeaders(), lookupSession);
});

const requireSignedInUser = async (
  returnPath: string,
  searchParams?: AsyncReturnQuery | null,
): Promise<SignedInUser> => {
  const user = await getSignedInUser();

  if (!user) {
    const query = searchParams ? await searchParams : undefined;
    redirect(signInHref(returnPath, query));
  }

  return user;
};

const requireSignedOut = (async (
  page: AuthPage,
  searchParams?: AsyncReturnQuery | null,
): Promise<string | undefined> => {
  const user = await getSignedInUser();
  const query = searchParams ? await searchParams : undefined;
  const decision = decideAuthPage(page, user, query);

  if (decision.action === "redirect") {
    redirect(decision.location);
  }

  return page === "/login" ? decision.returnPath : undefined;
}) as RequireSignedOut;

const gateRequest = async (request: NextRequest) => {
  const decision = await decideGate(
    {
      pathname: request.nextUrl.pathname,
      search: request.nextUrl.search,
      headers: request.headers,
      hasCookie: Boolean(getSessionCookie(request)),
    },
    lookupSession,
  );

  if (decision.action === "redirect") {
    return NextResponse.redirect(new URL(decision.location, request.url));
  }

  return NextResponse.next();
};

export {
  gateRequest,
  getSignedInUser,
  requireSignedInUser,
  requireSignedOut,
};
export type { SignedInUser };
