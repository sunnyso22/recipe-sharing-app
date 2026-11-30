const authCallbackPath = "/auth/callback";
const authSessionPath = "/auth/session";
const confirmErrorPath = "/login?error=confirm";
const confirmedSignInMessage = "Email confirmed. Sign in to continue.";
const confirmedSignInPath = "/login?confirmed=1";
const expiredResetMessage =
  "That reset link is invalid or has expired. Request a new one.";
const forgotPasswordPath = "/forgot-password";
const resetPasswordPath = "/reset-password";
const recoveryErrorPath = "/forgot-password?error=expired";

const normalizedPath = (pathname: string) => {
  return pathname.length > 1 && pathname.endsWith("/")
    ? pathname.slice(0, -1)
    : pathname;
};

const authPage = (pathname: string) => {
  const path = normalizedPath(pathname);

  return (
    path === "/login" ||
    path === "/signup" ||
    path === "/forgot-password" ||
    path === "/reset-password"
  );
};

const safeNextPath = (value: string | null) => {
  if (!value || value.length > 2048) {
    return "/";
  }

  const candidate = value.trim();

  if (
    candidate.length === 0 ||
    !candidate.startsWith("/") ||
    candidate.startsWith("//") ||
    candidate.includes("\\") ||
    /[\u0000-\u001F\u007F]/.test(candidate)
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
    /[\u0000-\u001F\u007F]/.test(decodedPathname) ||
    authPage(url.pathname) ||
    authPage(decodedPathname)
  ) {
    return "/";
  }

  return `${url.pathname}${url.search}${url.hash}`;
};

const pathWithQuery = (pathname: string, query: string) => {
  return query.length > 0 ? `${pathname}?${query}` : pathname;
};

const signedInDestination = (pathname: string, returnPath: string | null) => {
  if (normalizedPath(pathname) === "/signup") {
    return "/";
  }

  return safeNextPath(returnPath);
};

const pageReturnPath = (
  pathname: string,
  params: Record<string, string | string[] | undefined>,
) => {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    const first = Array.isArray(value) ? value[0] : value;

    if (typeof first === "string") {
      search.append(key, first);
    }
  }

  return pathWithQuery(pathname, search.toString());
};

const signInPath = (returnPath: string) => {
  const safeReturnPath = safeNextPath(returnPath);

  if (safeReturnPath === "/") {
    return "/login";
  }

  const url = new URL("http://localhost/login");
  url.searchParams.set("next", safeReturnPath);
  return `${url.pathname}${url.search}`;
};

export {
  authCallbackPath,
  authSessionPath,
  confirmedSignInMessage,
  confirmedSignInPath,
  confirmErrorPath,
  expiredResetMessage,
  forgotPasswordPath,
  normalizedPath,
  pageReturnPath,
  pathWithQuery,
  recoveryErrorPath,
  resetPasswordPath,
  safeNextPath,
  signedInDestination,
  signInPath,
};
