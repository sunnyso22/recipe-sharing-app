import assert from "node:assert/strict";

import { beforeEach, describe, mock, test } from "bun:test";
import { createElement, Fragment } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import { installHappyDom } from "@/lib/test/install-happy-dom";

const dom = installHappyDom();
const globalRecord = globalThis as Record<string, unknown>;
// React builds the action payload with the global FormData. Node's FormData
// does not read Happy DOM controls, so the sign-in action would see blanks.
globalRecord.FormData = dom.FormData;

let rejectSignIn = true;
let delaySignIn = false;

const queuedCookies: { name: string; value: string }[] = [];

mock.module("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  usePathname: () => "/login",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({
    push: () => undefined,
    replace: () => undefined,
    refresh: () => undefined,
  }),
}));

mock.module("next/cache", () => ({
  io: async () => undefined,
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

mock.module("@/lib/auth/auth", () => ({
  auth: {
    api: {
      getSession: async () => null,
      signInEmail: async () => {
        if (delaySignIn) {
          await new Promise((resolve) => {
            setTimeout(resolve, 50);
          });
        }

        if (rejectSignIn) {
          throw new Error("rejected");
        }

        return {};
      },
    },
  },
}));

const { LoginForm } = await import("@/app/login/page");
const { AppToaster } = await import("@/components/app-toaster");
const { queueToast } = await import("@/lib/toast");
const { toastCookieName } = await import("@/lib/toast-cookie");
const { toast } = await import("sonner");

const incorrect = "Email or password is incorrect.";

let root: Root | null = null;

const renderSignIn = async () => {
  const page = await LoginForm({
    searchParams: Promise.resolve({}),
  });
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);

  await act(async () => {
    root?.render(
      createElement(Fragment, null, createElement(AppToaster), page),
    );
  });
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

const submitSignIn = async () => {
  const form = document.querySelector("form");
  assert.ok(form);
  const button = form.querySelector("button");
  assert.ok(button instanceof HTMLButtonElement);

  // Happy DOM treats a missing submitter as the form itself, which its
  // FormData then rejects. Passing the submit button is the click.
  // Sonner paints the toast on a timer. A second turn of the event loop
  // lets that paint finish before the page is read.
  await act(async () => {
    form.requestSubmit(button);
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  });
};

describe("sign-in toast", () => {
  beforeEach(async () => {
    rejectSignIn = true;
    delaySignIn = false;

    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }

    // Sonner keeps toasts outside the React tree. Dismiss them after unmount
    // so the next page does not replay a toast from an earlier sign-in.
    toast.dismiss();
    queuedCookies.length = 0;
    document.body.replaceChildren();
  });

  test("the sign-in button shows a spinner while the request is in progress", async () => {
    delaySignIn = true;
    await renderSignIn();
    setFieldValue("email", "ada@example.com");
    setFieldValue("password", "longpass");

    const form = document.querySelector("form");
    assert.ok(form);
    const button = form.querySelector("button");
    assert.ok(button instanceof HTMLButtonElement);

    let spinnerLabelDuring: string | null = null;
    let labelDuring = "";

    await act(async () => {
      form.requestSubmit(button);
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
      spinnerLabelDuring =
        button.querySelector("[data-slot='spinner']")?.getAttribute("aria-label") ??
        null;
      labelDuring = button.textContent ?? "";
      await new Promise((resolve) => {
        setTimeout(resolve, 80);
      });
    });

    assert.equal(spinnerLabelDuring, "Loading");
    assert.equal(labelDuring.trim(), "Sign in");
    assert.equal(button.hasAttribute("disabled"), false);
    assert.equal(button.querySelector("[data-slot='spinner']"), null);
    assert.equal(button.textContent?.trim(), "Sign in");
  });

  test("a failed sign-in toasts that the email or password is incorrect, once", async () => {
    await renderSignIn();
    setFieldValue("email", "ada@example.com");
    setFieldValue("password", "longpass");
    await submitSignIn();

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes(incorrect), true);

    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(form.textContent?.includes(incorrect), false);
  });

  test("the toast sits at the top center", async () => {
    await renderSignIn();
    setFieldValue("email", "ada@example.com");
    setFieldValue("password", "longpass");
    await submitSignIn();

    const toaster = document.querySelector("[data-sonner-toaster]");
    assert.ok(toaster);
    assert.equal(toaster.getAttribute("data-y-position"), "top");
    assert.equal(toaster.getAttribute("data-x-position"), "center");
  });

  test("the person can close the toast early", async () => {
    await renderSignIn();
    setFieldValue("email", "ada@example.com");
    setFieldValue("password", "longpass");
    await submitSignIn();

    const close = document.querySelector("[data-close-button]");
    assert.ok(close instanceof HTMLButtonElement);

    await act(async () => {
      close.click();
      await new Promise((resolve) => {
        setTimeout(resolve, 250);
      });
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          resolve();
        });
      });
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          resolve();
        });
      });
    });

    assert.equal(document.body.textContent?.includes(incorrect), false);

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    });
  });

  test("the toast closes on its own after a few seconds", async () => {
    // This bun has no fake timers, so the wait is the real few seconds.
    await renderSignIn();
    setFieldValue("email", "ada@example.com");
    setFieldValue("password", "longpass");
    await submitSignIn();

    assert.equal(document.body.textContent?.includes(incorrect), true);

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 3900);
      });
    });
    assert.equal(document.body.textContent?.includes(incorrect), true);

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 400);
      });
    });
    assert.equal(document.body.textContent?.includes(incorrect), false);

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    });
  });

  test("a blank or invalid sign-in keeps the field error under the field and shows no toast", async () => {
    await renderSignIn();
    await submitSignIn();

    assert.equal(messageUnder("email"), "Enter a valid email.");
    assert.equal(messageUnder("password"), "Enter your password.");
    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);

    setFieldValue("email", "not-an-email");
    setFieldValue("password", "longpass");
    await submitSignIn();

    assert.equal(messageUnder("email"), "Enter a valid email.");
    assert.equal(messageUnder("password"), "");
    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);
  });

  test("a successful sign-in shows no toast", async () => {
    rejectSignIn = false;
    await renderSignIn();
    setFieldValue("email", "ada@example.com");
    setFieldValue("password", "longpass");

    let opened = "";

    try {
      await submitSignIn();
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (!message.startsWith("NEXT_REDIRECT:")) {
        throw error;
      }
      opened = message.slice("NEXT_REDIRECT:".length);
    }

    assert.equal(opened, "/");
    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);
    assert.equal(document.body.textContent?.includes(incorrect), false);
    assert.deepEqual(queuedCookies, []);
  });

  test("a toast queued before a redirect is visible on the sign-in page", async () => {
    await queueToast(incorrect);
    await renderSignIn();
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes(incorrect), true);

    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(form.textContent?.includes(incorrect), false);
    assert.equal(
      document.cookie.split("; ").some((piece) => piece.startsWith(`${toastCookieName}=`)),
      false,
    );
  });
});
