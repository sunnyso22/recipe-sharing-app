import { cookies } from "next/headers";

import {
  encodeQueuedToast,
  toastCookieName,
  toastCookieOptions,
} from "@/lib/toast-cookie";

const queueToast = async (message: string) => {
  const store = await cookies();

  store.set(
    toastCookieName,
    encodeQueuedToast({
      message,
      untilClosed: false,
    }),
    toastCookieOptions,
  );
};

export { queueToast };
