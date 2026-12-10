import assert from "node:assert/strict";

import { beforeEach, describe, mock, test } from "bun:test";
import { GlobalWindow } from "happy-dom";
import { createElement, Fragment } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

const dom = new GlobalWindow({ url: "http://localhost/" });
const domRecord = dom as unknown as Record<string, unknown>;
const globalRecord = globalThis as Record<string, unknown>;

for (const key of [
  "window",
  "document",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLTextAreaElement",
  "HTMLFormElement",
  "HTMLButtonElement",
  "Node",
  "Element",
  "Event",
  "InputEvent",
  "KeyboardEvent",
  "MouseEvent",
  "FocusEvent",
  "PointerEvent",
  "MutationObserver",
  "DocumentFragment",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
]) {
  if (globalRecord[key] === undefined) {
    globalRecord[key] = key === "window" ? dom : domRecord[key];
  }
}

globalRecord.IS_REACT_ACT_ENVIRONMENT = true;
// React builds the action payload with the global FormData. Node's FormData
// does not read Happy DOM controls, so the sign-up action would see blanks.
globalRecord.FormData = dom.FormData;

let rejectSignUp = false;

mock.module("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  usePathname: () => "/signup",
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
    get: () => undefined,
    getAll: () => [],
    has: () => false,
    set: () => undefined,
    delete: () => undefined,
  }),
  headers: async () => new Headers(),
}));

mock.module("@/lib/auth/auth", () => ({
  auth: {
    api: {
      getSession: async () => null,
      signUpEmail: async () => {
        if (rejectSignUp) {
          throw new Error("rejected");
        }

        return {};
      },
    },
  },
}));

const { SignupForm } = await import("@/app/signup/page");
const { AppToaster } = await import("@/components/app-toaster");
const { toast } = await import("sonner");

const checkYourEmail =
  "Check your email for a link to confirm it and sign in.";
const tryAgain = "Something went wrong. Try again.";

let root: Root | null = null;

const renderSignUp = async () => {
  const page = await SignupForm();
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

const fillSignUp = () => {
  setFieldValue("name", "Ada Lovelace");
  setFieldValue("email", "ada@example.com");
  setFieldValue("password", "longpass");
  setFieldValue("confirm-password", "longpass");
};

const submitSignUp = async () => {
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

describe("sign-up toast", () => {
  beforeEach(async () => {
    rejectSignUp = false;

    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }

    // Sonner keeps toasts outside the React tree. Dismiss them after unmount
    // so the next page does not replay a toast from an earlier sign-up.
    toast.dismiss();
    document.body.replaceChildren();
  });

  test("sign-up toasts to check email for a confirmation link, and the form line is gone", async () => {
    await renderSignUp();
    fillSignUp();
    await submitSignUp();

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes(checkYourEmail), true);

    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(form.textContent?.includes(checkYourEmail), false);
  });

  test("the confirmation toast stays until the person closes it", async () => {
    await renderSignUp();
    fillSignUp();
    await submitSignUp();

    assert.equal(document.body.textContent?.includes(checkYourEmail), true);

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 4500);
      });
    });

    assert.equal(document.body.textContent?.includes(checkYourEmail), true);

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

    assert.equal(document.body.textContent?.includes(checkYourEmail), false);

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    });
  },
    { timeout: 15000 },
  );

  test("a failed sign-up toasts to try again, and the form line is gone", async () => {
    rejectSignUp = true;
    await renderSignUp();
    fillSignUp();
    await submitSignUp();

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes(tryAgain), true);

    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(form.textContent?.includes(tryAgain), false);
    assert.equal(form.textContent?.includes(checkYourEmail), false);
  });

  test("the person can close the failed sign-up toast early", async () => {
    rejectSignUp = true;
    await renderSignUp();
    fillSignUp();
    await submitSignUp();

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

    assert.equal(document.body.textContent?.includes(tryAgain), false);

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    });
  });

  test("the failed sign-up toast closes on its own after a few seconds", async () => {
    // This bun has no fake timers, so the wait is the real few seconds.
    rejectSignUp = true;
    await renderSignUp();
    fillSignUp();
    await submitSignUp();

    assert.equal(document.body.textContent?.includes(tryAgain), true);

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 3900);
      });
    });
    assert.equal(document.body.textContent?.includes(tryAgain), true);

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 400);
      });
    });
    assert.equal(document.body.textContent?.includes(tryAgain), false);

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    });
  },
    { timeout: 15000 },
  );

  test("a blank or invalid sign-up keeps the field error under the field and shows no toast", async () => {
    await renderSignUp();
    await submitSignUp();

    assert.equal(messageUnder("name"), "Enter a display name.");
    assert.equal(messageUnder("email"), "Enter a valid email.");
    assert.equal(messageUnder("password"), "Use at least 8 characters.");
    assert.equal(messageUnder("confirm-password"), "Confirm your password.");
    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);

    setFieldValue("name", "Ada Lovelace");
    setFieldValue("email", "not-an-email");
    setFieldValue("password", "longpass");
    setFieldValue("confirm-password", "otherpass");
    await submitSignUp();

    assert.equal(messageUnder("name"), "");
    assert.equal(messageUnder("email"), "Enter a valid email.");
    assert.equal(messageUnder("password"), "");
    assert.equal(messageUnder("confirm-password"), "Passwords do not match.");
    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);
  });
});
