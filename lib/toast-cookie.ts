const toastCookieName = "toast";

const toastCookieOptions = {
  httpOnly: false,
  maxAge: 60,
  path: "/",
  sameSite: "lax" as const,
};

type QueuedToast = {
  message: string;
  untilClosed: boolean;
};

const queuedToastSetCookie = (value: string) => {
  const { maxAge, path, sameSite } = toastCookieOptions;
  const sameSiteHeader = `${sameSite.charAt(0).toUpperCase()}${sameSite.slice(1)}`;

  return [
    `${toastCookieName}=${encodeURIComponent(value)}`,
    `Max-Age=${maxAge}`,
    `Path=${path}`,
    `SameSite=${sameSiteHeader}`,
  ].join("; ");
};

const encodeQueuedToast = (queued: QueuedToast) => {
  return JSON.stringify(queued);
};

const decodeCookieValue = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const decodeQueuedToast = (value: string): QueuedToast | null => {
  try {
    const parsed = JSON.parse(value) as Partial<QueuedToast>;

    if (typeof parsed.message !== "string" || parsed.message === "") {
      return null;
    }

    return {
      message: parsed.message,
      untilClosed: parsed.untilClosed === true,
    };
  } catch {
    return null;
  }
};

const readQueuedToast = (cookieString: string): QueuedToast | null => {
  const pieces = cookieString ? cookieString.split("; ") : [];

  for (const piece of pieces) {
    const separator = piece.indexOf("=");

    if (separator === -1 || piece.slice(0, separator) !== toastCookieName) {
      continue;
    }

    return decodeQueuedToast(decodeCookieValue(piece.slice(separator + 1)));
  }

  return null;
};

const clearQueuedToastCookie = () => {
  document.cookie = `${toastCookieName}=; path=${toastCookieOptions.path}; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
};

export {
  clearQueuedToastCookie,
  encodeQueuedToast,
  queuedToastSetCookie,
  readQueuedToast,
  toastCookieName,
  toastCookieOptions,
};
export type { QueuedToast };
