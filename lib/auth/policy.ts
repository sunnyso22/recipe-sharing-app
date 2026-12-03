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

type AuthPage = "/login" | "/signup";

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

const serializeQuery = (query?: ReturnQuery | null): string => {
  if (!query) {
    return "";
  }

  if (typeof query === "string") {
    return query.startsWith("?") ? query.slice(1) : query;
  }

  if (isQueryParamsLike(query)) {
    return query.toString();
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

  return search.toString();
};

const normalizedPath = (pathname: string) => {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed.length === 0 ? "/" : trimmed;
};

const isAuthPagePath = (pathname: string) => {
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

const safeReturnPath = (value: string | null | undefined): string => {
  if (!value || value.length > maxReturnPathLength || hasControlChars(value)) {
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

  let url: URL;

  try {
    url = new URL(candidate, "http://localhost");
  } catch {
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
    url.origin !== "http://localhost" ||
    url.username.length > 0 ||
    url.password.length > 0 ||
    !decodedPathname.startsWith("/") ||
    decodedPathname.startsWith("//") ||
    decodedPathname.includes("\\") ||
    decodedPathname.includes("://") ||
    hasControlChars(decodedPathname)
  ) {
    return "/";
  }

  let resolvedDecodedPathname: string;

  try {
    const resolvedDecoded = new URL(decodedPathname, "http://localhost");

    if (
      resolvedDecoded.origin !== "http://localhost" ||
      resolvedDecoded.username.length > 0 ||
      resolvedDecoded.password.length > 0
    ) {
      return "/";
    }

    resolvedDecodedPathname = resolvedDecoded.pathname;
  } catch {
    return "/";
  }

  if (
    isAuthPagePath(url.pathname) ||
    isAuthPagePath(decodedPathname) ||
    isAuthPagePath(resolvedDecodedPathname)
  ) {
    return "/";
  }

  return `${url.pathname}${url.search}${url.hash}`;
};

const returnPathFor = (
  pathname: string,
  query?: ReturnQuery | null,
): string => {
  const serialized = serializeQuery(query);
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

  const url = new URL("http://localhost/login");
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

const extractNextParam = (query?: ReturnQuery | null): string | null => {
  if (!query) {
    return null;
  }

  if (typeof query === "string") {
    return new URLSearchParams(query).get("next");
  }

  if (isQueryParamsLike(query)) {
    return query.get("next");
  }

  const value = query.next;

  if (typeof value === "string") {
    return value;
  }

  if (Array.isArray(value)) {
    return value.find((item): item is string => typeof item === "string") ?? null;
  }

  return null;
};

const decideAuthPage = (
  page: AuthPage,
  user: SignedInUser | null,
  query?: ReturnQuery | null,
): AuthPageDecision => {
  if (page === "/signup") {
    return user
      ? { action: "redirect", location: "/" }
      : { action: "render", returnPath: undefined };
  }

  const requested = extractNextParam(query);

  if (user) {
    return { action: "redirect", location: safeReturnPath(requested) };
  }

  return {
    action: "render",
    returnPath: requested === null ? undefined : safeReturnPath(requested),
  };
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

const decideGate = async (
  input: GateInput,
  lookupSession: SessionLookup,
): Promise<GateDecision> => {
  const path = normalizedPath(input.pathname);

  if (requiresSession(path)) {
    if (!input.hasCookie) {
      return {
        action: "redirect",
        location: signInHref(path, input.search),
      };
    }

    const user = await resolveSignedInUser(input.headers, lookupSession);

    if (!user) {
      return {
        action: "redirect",
        location: signInHref(path, input.search),
      };
    }

    return { action: "allow" };
  }

  if (path === "/login" || path === "/signup") {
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
  expiredResetMessage,
  forgotPasswordPath,
  resolveSignedInUser,
  returnPathFor,
  safeReturnPath,
  signInHref,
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
