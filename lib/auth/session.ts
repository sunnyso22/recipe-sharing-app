import { getSessionCookie } from "better-auth/cookies";
import { io } from "next/cache";
import { headers } from "next/headers";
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

type AuthUser = SignedInUser;

type RequireSignedOut = {
  (page: "/signup"): Promise<void>;
  (
    page: "/login",
    searchParams?: ReturnQuery | null,
  ): Promise<string | undefined>;
};

const lookupSession: SessionLookup = (requestHeaders) => {
  return auth.api.getSession({
    headers: requestHeaders,
  });
};

const signedInUser = (
  requestHeaders: Headers,
): Promise<SignedInUser | null> => {
  return resolveSignedInUser(requestHeaders, lookupSession);
};

const getSignedInUser = cache(async (): Promise<SignedInUser | null> => {
  // Session expiry uses the current time. Cache Components rejects that
  // during prerender, so suspend before the lookup and fill it per request.
  await io();

  return resolveSignedInUser(new Headers(await headers()), lookupSession);
});

const requireSignedInUser = async (
  returnPath: string,
  searchParams?: ReturnQuery | null,
): Promise<SignedInUser> => {
  const user = await getSignedInUser();

  if (!user) {
    redirect(signInHref(returnPath, searchParams));
  }

  return user;
};

const requireSignedOut = (async (
  page: AuthPage,
  searchParams?: ReturnQuery | null,
): Promise<string | undefined> => {
  const user = await getSignedInUser();
  const decision = decideAuthPage(page, user, searchParams);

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

// Legacy exports kept during the expand/migrate phases until #66.
const getAuthUser = getSignedInUser;

const requireAuthUser = (returnPath = "/") => {
  return requireSignedInUser(returnPath);
};

export {
  gateRequest,
  getAuthUser,
  getSignedInUser,
  requireAuthUser,
  requireSignedInUser,
  requireSignedOut,
  signedInUser,
};
export type { AuthUser, SignedInUser };
