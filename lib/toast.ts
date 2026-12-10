import { cookies } from "next/headers";

import { encodeQueuedToast, toastCookieName } from "@/lib/toast-cookie";

const queueToast = async (
  message: string,
  options?: { untilClosed?: boolean },
) => {
  const store = await cookies();

  store.set(
    toastCookieName,
    encodeQueuedToast({
      message,
      untilClosed: options?.untilClosed === true,
    }),
    {
      httpOnly: false,
      maxAge: 60,
      path: "/",
      sameSite: "lax",
    },
  );
};

export { queueToast };
