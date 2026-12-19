import assert from "node:assert/strict";

import { beforeEach, describe, mock, test } from "bun:test";
import { createElement, Fragment, type ReactNode } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import { installHappyDom } from "@/lib/test/install-happy-dom";
import { materializeServer } from "@/lib/test/materialize-server";

const dom = installHappyDom();
const globalRecord = globalThis as Record<string, unknown>;
// React builds the action payload with the global FormData. Node's FormData
// does not read Happy DOM controls, so the reset action would see blanks.
globalRecord.FormData = dom.FormData;

let resetUser: { email: string } | null = { email: "ada@example.com" };
let liveSession = "";

const queuedCookies: { name: string; value: string }[] = [];

const setQueuedCookie = (name: string, value: string) => {
  const index = queuedCookies.findIndex((cookie) => cookie.name === name);

  if (index >= 0) {
    queuedCookies.splice(index, 1);
  }

  queuedCookies.push({ name, value });
};

const sessionFrom = (cookieHeader: string) => {
  const token = cookieHeader.match(/(?:^|;\s*)session=([^;]+)/)?.[1];

  if (!token) {
    return "";
  }

  try {
    return decodeURIComponent(token);
  } catch {
    return token;
  }
};

mock.module("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  usePathname: () => "/reset-password",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({
    push: () => undefined,
    replace: () => undefined,
    refresh: () => undefined,
  }),
}));

mock.module("next/cache", () => ({
  io: async () => undefined,
  revalidatePath: () => undefined,
}));

mock.module("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const found = queuedCookies.find((cookie) => cookie.name === name);
      return found ? { name: found.name, value: found.value } : undefined;
    },
    getAll: () => queuedCookies.map((cookie) => ({ ...cookie })),
    has: (name: string) => queuedCookies.some((cookie) => cookie.name === name),
    set: (
      nameOrCookie: string | { name: string; value: string },
      value?: string,
    ) => {
      const name =
        typeof nameOrCookie === "string" ? nameOrCookie : nameOrCookie.name;
      const cookieValue =
        typeof nameOrCookie === "string" ? (value ?? "") : nameOrCookie.value;
      queuedCookies.push({ name, value: cookieValue });
      document.cookie = `${name}=${encodeURIComponent(cookieValue)}; path=/`;
    },
    delete: (name: string) => {
      for (let index = queuedCookies.length - 1; index >= 0; index -= 1) {
        if (queuedCookies[index]?.name === name) {
          queuedCookies.splice(index, 1);
        }
      }
      document.cookie = `${name}=; path=/; max-age=0`;
    },
  }),
  headers: async () => new Headers(),
}));

mock.module("@/db", () => ({
  db: {},
}));

mock.module("@/app/recipes/[id]/actions", () => ({
  deleteRecipeAction: async () => ({ message: "" }),
  setRecipeBookmarkAction: async () => ({ message: "" }),
  setRecipeLikeAction: async () => ({ message: "" }),
}));

mock.module("@/db/queries/recipes", () => ({
  loadRecipeListPage: async () => ({ items: [], total: 0 }),
}));

mock.module("@/lib/auth/auth", () => ({
  auth: {
    api: {
      getSession: async ({ headers: requestHeaders }: { headers: Headers }) => {
        const token = sessionFrom(requestHeaders.get("cookie") ?? "");

        if (!token || token !== liveSession) {
          return null;
        }

        return {
          user: {
            id: "user-1",
            email: "ada@example.com",
            name: "Ada Lovelace",
            emailVerified: true,
          },
        };
      },
      resetPassword: async () => {
        resetUser = null;
        return {};
      },
      signOut: async () => {
        liveSession = "";
        setQueuedCookie("session", "");
        return {};
      },
      signInEmail: async () => {
        liveSession = "new";
        setQueuedCookie("session", "new");
        return {};
      },
    },
  },
}));

mock.module("@/lib/auth/reset-record", () => ({
  liveReset: async () => resetUser,
  deleteReset: async () => undefined,
}));

const { ResetPasswordRequest } = await import("@/app/reset-password/page");
const { HeaderAccount } = await import("@/components/auth/auth-nav");
const { default: Home } = await import("@/app/page");
const { AppToaster } = await import("@/components/app-toaster");
const { toast } = await import("sonner");

const passwordUpdated = "Password updated.";

let root: Root | null = null;

const renderNode = async (page: ReactNode) => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);

  await act(async () => {
    root?.render(
      createElement(Fragment, null, createElement(AppToaster), page),
    );
  });
};

const renderReset = async (
  searchParams: Record<string, string | string[] | undefined> = {
    token: "live-token",
  },
) => {
  const page = await ResetPasswordRequest({
    searchParams: Promise.resolve(searchParams),
  });
  await renderNode(page);
};

const field = (id: string) => {
  const element = document.getElementById(id);
  assert.ok(element instanceof HTMLInputElement, id);
  return element;
};

const messageUnder = (id: string) => {
  const container = field(id).closest("[data-slot='field']");
  assert.ok(container, id);
  return container.querySelector("[data-slot='field-error']")?.textContent ?? "";
};

const setFieldValue = (id: string, value: string) => {
  const element = field(id);
  const setter = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(element) as object,
    "value",
  )?.set;
  assert.ok(setter);
  setter.call(element, value);
};

const submitReset = async () => {
  const form = document.querySelector("form");
  assert.ok(form);
  const button = form.querySelector("button");
  assert.ok(button instanceof HTMLButtonElement);

  await act(async () => {
    form.requestSubmit(button);
  });
};

const unmountPage = async () => {
  if (root) {
    await act(async () => {
      root?.unmount();
    });
    root = null;
  }

  document.body.replaceChildren();
};

describe("reset password toast", () => {
  beforeEach(async () => {
    resetUser = { email: "ada@example.com" };
    liveSession = "";

    await unmountPage();
    toast.dismiss();
    queuedCookies.length = 0;
    document.cookie = "toast=; path=/; max-age=0";
  });

  test("a successful reset password opens home with the toast Password updated.", async () => {
    await renderReset();
    setFieldValue("password", "longpass");
    setFieldValue("confirm-password", "longpass");

    let opened = "";

    try {
      await submitReset();
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (!message.startsWith("NEXT_REDIRECT:")) {
        throw error;
      }
      opened = message.slice("NEXT_REDIRECT:".length);
    }

    assert.equal(opened, "/");
    assert.equal(resetUser, null);
    assert.equal(document.body.textContent?.includes(passwordUpdated), false);

    await unmountPage();
    const account = await HeaderAccount();
    const home = await materializeServer(createElement(Home));
    await renderNode(createElement(Fragment, null, home, account));
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes(passwordUpdated), true);
    assert.equal(document.body.textContent?.includes("Ada Lovelace"), true);
    assert.equal(document.body.textContent?.includes("Reset link expired"), false);
    assert.equal(document.body.textContent?.includes("Choose a new password"), false);

    const close = document.querySelector("[data-close-button]");
    assert.ok(close instanceof HTMLButtonElement);
  });

  test("reset password validation stays under the fields and does not toast", async () => {
    await renderReset();
    await submitReset();

    assert.equal(messageUnder("password"), "Use at least 8 characters.");
    assert.equal(messageUnder("confirm-password"), "Confirm your password.");
    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);

    setFieldValue("password", "longpass");
    setFieldValue("confirm-password", "otherpass");
    await submitReset();

    assert.equal(messageUnder("password"), "");
    assert.equal(messageUnder("confirm-password"), "Passwords do not match.");
    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);
    assert.equal(document.body.textContent?.includes(passwordUpdated), false);
  });

  test("a reset token that dies before submit keeps the form message and does not toast", async () => {
    await renderReset();
    resetUser = null;
    setFieldValue("password", "longpass");
    setFieldValue("confirm-password", "longpass");
    await submitReset();

    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(
      form.textContent?.includes(
        "That reset link is invalid or has expired. Request a new one.",
      ),
      true,
    );
    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);
    assert.equal(document.body.textContent?.includes("Reset link expired"), false);
  });

  test("the reset link expired card stays as it is, with no toast", async () => {
    resetUser = null;
    await renderReset({ token: "dead-token" });

    const card = document.querySelector("[data-slot='card']");
    assert.ok(card);
    assert.equal(card.textContent?.includes("Reset link expired"), true);
    assert.equal(
      card.textContent?.includes(
        "That reset link is invalid or has expired. Request a new one.",
      ),
      true,
    );
    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);
  });
});
