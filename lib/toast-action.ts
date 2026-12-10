"use client";

import { toast } from "sonner";

type ActionMessage = {
  message: string;
};

type ToastActionOptions<State> = {
  skip?: (state: State) => boolean;
  untilClosed?: boolean | ((state: State) => boolean);
};

const staysUntilClosed = <State>(
  untilClosed: ToastActionOptions<State>["untilClosed"],
  state: State,
) => {
  if (typeof untilClosed === "function") {
    return untilClosed(state);
  }

  return untilClosed === true;
};

const toastActionMessage = async <State extends ActionMessage>(
  pending: Promise<State>,
  options?: ToastActionOptions<State>,
): Promise<State> => {
  const next = await pending;

  if (!next.message || options?.skip?.(next)) {
    return next;
  }

  if (staysUntilClosed(options?.untilClosed, next)) {
    toast(next.message, { duration: Infinity });
  } else {
    toast(next.message);
  }

  return { ...next, message: "" };
};

export { toastActionMessage };
