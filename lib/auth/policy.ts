type SignedInUser = {
  id: string;
  email: string;
  name: string;
};

type SessionCandidate = {
  user: {
    id: string;
    email: string;
    name: string;
    emailVerified: boolean;
  };
} | null;

type SessionLookup = (
  headers: Headers,
) => Promise<SessionCandidate | undefined>;

type QueryParamsLike = Pick<URLSearchParams, "get" | "toString">;

type ReturnQuery =
  | string
  | QueryParamsLike
  | Record<string, string | readonly string[] | undefined>;

type AuthPage = "/login" | "/signup" | "/forgot-password" | "/reset-password";

type AuthPageDecision =
  | { action: "redirect"; location: string }
  | { action: "render"; returnPath: string | undefined };

type GateInput = {
  pathname: string;
  search: string;
  headers: Headers;
  hasCookie: boolean;
};

type GateDecision =
  | { action: "allow" }
  | { action: "redirect"; location: string };

const confirmedSignInMessage = "Email confirmed. Sign in to continue.";
const expiredResetMessage =
  "That reset link is invalid or has expired. Request a new one.";
const forgotPasswordPath = "/forgot-password";
const localOrigin = "http://localhost";
const maxReturnPathLength = 2048;

const isQueryParamsLike = (query: ReturnQuery): query is QueryParamsLike => {
  return (
    typeof query === "object" &&
    query !== null &&
    "get" in query &&
    typeof query.get === "function" &&
    "toString" in query &&
    typeof query.toString === "function"
  );
};

const toSearchParams = (query?: ReturnQuery | null): URLSearchParams => {
  if (!query) {
    return new URLSearchParams();
  }

  if (typeof query === "string") {
    return new URLSearchParams(query);
  }

  if (isQueryParamsLike(query)) {
    return new URLSearchParams(query.toString());
  }

  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(query)) {
    if (typeof value === "string") {
      search.append(key, value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === "string") {
          search.append(key, item);
        }
      }
    }
  }

  return search;
};

const normalizedPath = (pathname: string) => {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed.length === 0 ? "/" : trimmed;
};

const isAuthPagePath = (pathname: string): pathname is AuthPage => {
  const path = normalizedPath(pathname);

  return (
    path === "/login" ||
    path === "/signup" ||
    path === "/forgot-password" ||
    path === "/reset-password"
  );
};

const hasControlChars = (value: string) => {
  return /[\u0000-\u001F\u007F]/.test(value);
};

const parseLocalUrl = (path: string): URL | null => {
  try {
    const parsed = new URL(path, localOrigin);

    if (
      parsed.origin !== localOrigin ||
      parsed.username.length > 0 ||
      parsed.password.length > 0
    ) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
};

const safeReturnPath = (value: unknown): string => {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > maxReturnPathLength ||
    hasControlChars(value)
  ) {
    return "/";
  }

  const candidate = value.trim();

  if (
    candidate.length === 0 ||
    !candidate.startsWith("/") ||
    candidate.startsWith("//") ||
    candidate.includes("\\")
  ) {
    return "/";
  }

  const url = parseLocalUrl(candidate);

  if (!url) {
    return "/";
  }

  let decodedPathname: string;

  try {
    decodedPathname = decodeURIComponent(url.pathname);
    decodeURIComponent(url.search);
    decodeURIComponent(url.hash);
  } catch {
    return "/";
  }

  if (
    !decodedPathname.startsWith("/") ||
    decodedPathname.startsWith("//") ||
    decodedPathname.includes("\\") ||
    decodedPathname.includes("://") ||
    hasControlChars(decodedPathname)
  ) {
    return "/";
  }

  const resolvedDecoded = parseLocalUrl(decodedPathname);

  if (
    !resolvedDecoded ||
    isAuthPagePath(url.pathname) ||
    isAuthPagePath(decodedPathname) ||
    isAuthPagePath(resolvedDecoded.pathname)
  ) {
    return "/";
  }

  return `${url.pathname}${url.search}${url.hash}`;
};

const returnPathFor = (
  pathname: string,
  query?: ReturnQuery | null,
): string => {
  const serialized = toSearchParams(query).toString();
  const combined =
    serialized.length > 0
      ? `${pathname}${pathname.includes("?") ? "&" : "?"}${serialized}`
      : pathname;

  return safeReturnPath(combined);
};

const signInHref = (pathname: string, query?: ReturnQuery | null): string => {
  const destination = returnPathFor(pathname, query);

  if (destination === "/") {
    return "/login";
  }

  const url = new URL("/login", localOrigin);
  url.searchParams.set("next", destination);
  return `${url.pathname}${url.search}`;
};

const resolveSignedInUser = async (
  requestHeaders: Headers,
  lookupSession: SessionLookup,
): Promise<SignedInUser | null> => {
  try {
    const session = await lookupSession(requestHeaders);

    if (!session || session.user.emailVerified !== true) {
      return null;
    }

    return {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
    };
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes("does not match either")
    ) {
      return null;
    }

    throw error;
  }
};

const extractReturnPath = (query?: ReturnQuery | null): string | null => {
  return toSearchParams(query).get("next");
};

const decideAuthPage = (
  page: AuthPage,
  user: SignedInUser | null,
  query?: ReturnQuery | null,
): AuthPageDecision => {
  if (
    page === "/signup" ||
    page === "/forgot-password" ||
    page === "/reset-password"
  ) {
    return user
      ? { action: "redirect", location: "/" }
      : { action: "render", returnPath: undefined };
  }

  const requested = extractReturnPath(query);

  if (user) {
    return { action: "redirect", location: safeReturnPath(requested) };
  }

  return {
    action: "render",
    returnPath: requested === null ? undefined : safeReturnPath(requested),
  };
};

const publicCookbookPath = /^\/cookbook\/[^/]+$/;

const isHomePath = (pathname: string) => {
  return normalizedPath(pathname) === "/";
};

const isExplorePath = (pathname: string) => {
  return normalizedPath(pathname) === "/recipes";
};

const publicRecipePath = /^\/recipes\/[^/]+$/;

const isPublicRecipePath = (pathname: string) => {
  const path = normalizedPath(pathname);
  return publicRecipePath.test(path) && path !== "/recipes/new";
};

// Home, Explore, a recipe address, and a cookbook named by a user id stay up
// when signed out, so sign-out can remain on those pages. A missing page, a
// page that still requires a session, and every other page, opens home.
const signOutDestination = (value: unknown) => {
  const safe = safeReturnPath(value);
  const url = parseLocalUrl(safe);

  if (!url) {
    return "/";
  }

  if (
    isHomePath(url.pathname) ||
    isExplorePath(url.pathname) ||
    isPublicRecipePath(url.pathname) ||
    publicCookbookPath.test(normalizedPath(url.pathname))
  ) {
    return safe;
  }

  return "/";
};

const decodedPathSegment = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
};

type SignOutPlan = {
  destination: string;
  recipeId: string | null;
  cookbookUserId: string | null;
};

const signOutPlan = (value: unknown): SignOutPlan => {
  const destination = signOutDestination(value);

  if (destination === "/") {
    return { destination, recipeId: null, cookbookUserId: null };
  }

  const url = parseLocalUrl(destination);

  if (!url) {
    return { destination: "/", recipeId: null, cookbookUserId: null };
  }

  const path = normalizedPath(url.pathname);

  if (isPublicRecipePath(path)) {
    return {
      destination,
      recipeId: path.slice("/recipes/".length),
      cookbookUserId: null,
    };
  }

  if (publicCookbookPath.test(path)) {
    const cookbookUserId = decodedPathSegment(path.slice("/cookbook/".length));

    if (!cookbookUserId) {
      return { destination: "/", recipeId: null, cookbookUserId: null };
    }

    return { destination, recipeId: null, cookbookUserId };
  }

  return { destination, recipeId: null, cookbookUserId: null };
};

const destinationAfterSignOut = (plan: SignOutPlan, exists: boolean) => {
  if (plan.recipeId || plan.cookbookUserId) {
    return exists ? plan.destination : "/";
  }

  return plan.destination;
};

const requiresSession = (pathname: string) => {
  if (publicCookbookPath.test(pathname)) {
    return false;
  }

  return (
    pathname.startsWith("/cookbook/") ||
    pathname === "/bookmarks" ||
    pathname.startsWith("/bookmarks/") ||
    pathname === "/settings" ||
    pathname.startsWith("/settings/") ||
    pathname === "/recipes/new" ||
    /^\/recipes\/[^/]+\/edit$/.test(pathname)
  );
};

const decideGate = async (
  input: GateInput,
  lookupSession: SessionLookup,
): Promise<GateDecision> => {
  const path = normalizedPath(input.pathname);

  if (requiresSession(path)) {
    const user = input.hasCookie
      ? await resolveSignedInUser(input.headers, lookupSession)
      : null;

    if (!user) {
      return {
        action: "redirect",
        location: signInHref(path, input.search),
      };
    }

    return { action: "allow" };
  }

  if (isAuthPagePath(path)) {
    if (!input.hasCookie) {
      return { action: "allow" };
    }

    const user = await resolveSignedInUser(input.headers, lookupSession);
    const decision = decideAuthPage(path, user, input.search);

    if (decision.action === "redirect") {
      return decision;
    }

    return { action: "allow" };
  }

  return { action: "allow" };
};

export {
  confirmedSignInMessage,
  decideAuthPage,
  decideGate,
  destinationAfterSignOut,
  expiredResetMessage,
  forgotPasswordPath,
  resolveSignedInUser,
  returnPathFor,
  safeReturnPath,
  signInHref,
  signOutDestination,
  signOutPlan,
};
export type {
  AuthPage,
  AuthPageDecision,
  GateDecision,
  GateInput,
  QueryParamsLike,
  ReturnQuery,
  SessionCandidate,
  SessionLookup,
  SignedInUser,
};
