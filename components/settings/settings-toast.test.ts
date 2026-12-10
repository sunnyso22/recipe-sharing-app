import assert from "node:assert/strict";

import { beforeEach, describe, mock, test } from "bun:test";
import { GlobalWindow } from "happy-dom";
import { createElement, Fragment, type ReactNode } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

const dom = new GlobalWindow({ url: "http://localhost/settings" });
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
// does not read Happy DOM controls, so the settings action would see blanks.
globalRecord.FormData = dom.FormData;

let rejectCurrentPassword = false;
let rejectDisplayName = false;
let rejectDelete = false;

const queuedCookies: { name: string; value: string }[] = [];

mock.module("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  usePathname: () => "/settings",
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

mock.module("@/lib/auth/auth", () => ({
  auth: {
    api: {
      getSession: async () => ({
        user: {
          id: "user-1",
          email: "ada@example.com",
          name: "Ada Lovelace",
          emailVerified: true,
        },
      }),
      changePassword: async () => {
        if (rejectCurrentPassword) {
          throw new Error("rejected");
        }

        return {};
      },
      updateUser: async () => {
        if (rejectDisplayName) {
          throw new Error("rejected");
        }

        return {};
      },
      deleteUser: async () => {
        if (rejectDelete) {
          throw new Error("rejected");
        }

        return {};
      },
    },
  },
}));

const { SettingsForms } = await import("@/app/settings/page");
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

const renderSettings = async () => {
  const page = await SettingsForms({
    searchParams: Promise.resolve({}),
  });
  await renderNode(page);
};

const renderHome = async () => {
  await renderNode(createElement(Home));
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  });
};

const field = (id: string) => {
  const element = document.getElementById(id);
  assert.ok(element instanceof HTMLInputElement, id);
  return element;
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

const openTab = async (name: string) => {
  const tab = [...document.querySelectorAll("[role='tab']")].find(
    (element) => element.textContent === name,
  );
  assert.ok(tab instanceof HTMLElement, name);

  await act(async () => {
    tab.click();
  });
};

const submitNamed = async (label: string) => {
  const form = document.querySelector("form");
  assert.ok(form);
  const button = [...form.querySelectorAll("button")].find(
    (element) => element.textContent?.trim() === label,
  );
  assert.ok(button instanceof HTMLButtonElement, label);

  await act(async () => {
    form.requestSubmit(button);
  });
  // Sonner paints the toast on a timer so it is not batched with the action.
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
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

describe("settings toasts", () => {
  beforeEach(async () => {
    rejectCurrentPassword = false;
    rejectDisplayName = false;
    rejectDelete = false;

    await unmountPage();
    toast.dismiss();
    queuedCookies.length = 0;
    document.cookie = "toast=; path=/; max-age=0";
  });

  test("changing the password toasts Password updated. and the form line is gone", async () => {
    await renderSettings();
    await openTab("Password");
    setFieldValue("current-password", "oldpass1");
    setFieldValue("new-password", "longpass");
    setFieldValue("confirm-new-password", "longpass");

    let redirected = false;

    try {
      await submitNamed("Update password");
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (!message.startsWith("NEXT_REDIRECT:")) {
        throw error;
      }
      redirected = true;
    }

    assert.equal(redirected, false);

    const form = document.querySelector("form");
    assert.ok(form);
    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes(passwordUpdated), true);
    assert.equal(form.textContent?.includes(passwordUpdated), false);
    assert.equal(
      document.body.textContent?.includes(
        "Choose a new password for this account.",
      ),
      true,
    );

    const close = document.querySelector("[data-close-button]");
    assert.ok(close instanceof HTMLButtonElement);
  });

  test("a blank settings password toasts Enter your current password. and then closes on its own", async () => {
    await renderSettings();
    await openTab("Password");
    await submitNamed("Update password");

    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(form.textContent?.includes("Enter your current password."), false);
    assert.equal(document.body.textContent?.includes("Enter your current password."), true);

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 3900);
      });
    });
    assert.equal(document.body.textContent?.includes("Enter your current password."), true);

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 400);
      });
    });
    assert.equal(document.body.textContent?.includes("Enter your current password."), false);

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    });
  });

  test("passwords that do not match toast Passwords do not match. and can be closed early", async () => {
    await renderSettings();
    await openTab("Password");
    setFieldValue("current-password", "oldpass1");
    setFieldValue("new-password", "longpass");
    setFieldValue("confirm-new-password", "otherpass");
    await submitNamed("Update password");

    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(form.textContent?.includes("Passwords do not match."), false);

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes("Passwords do not match."), true);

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

    assert.equal(document.body.textContent?.includes("Passwords do not match."), false);

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    });
  });

  test("a wrong current password toasts Current password is incorrect.", async () => {
    rejectCurrentPassword = true;
    await renderSettings();
    await openTab("Password");
    setFieldValue("current-password", "oldpass1");
    setFieldValue("new-password", "longpass");
    setFieldValue("confirm-new-password", "longpass");
    await submitNamed("Update password");

    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(form.textContent?.includes("Current password is incorrect."), false);

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes("Current password is incorrect."), true);
    assert.ok(document.querySelector("[data-close-button]") instanceof HTMLButtonElement);
    assert.equal(
      document.body.textContent?.includes("Choose a new password for this account."),
      true,
    );
  });

  test("a short new password toasts Use at least 8 characters.", async () => {
    await renderSettings();
    await openTab("Password");
    setFieldValue("current-password", "oldpass1");
    setFieldValue("new-password", "short");
    setFieldValue("confirm-new-password", "short");
    await submitNamed("Update password");

    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(form.textContent?.includes("Use at least 8 characters."), false);

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes("Use at least 8 characters."), true);
    assert.ok(document.querySelector("[data-close-button]") instanceof HTMLButtonElement);
  });

  test("a missing password confirmation toasts Confirm your password.", async () => {
    await renderSettings();
    await openTab("Password");
    setFieldValue("current-password", "oldpass1");
    setFieldValue("new-password", "longpass");
    setFieldValue("confirm-new-password", "");
    await submitNamed("Update password");

    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(form.textContent?.includes("Confirm your password."), false);

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes("Confirm your password."), true);
    assert.ok(document.querySelector("[data-close-button]") instanceof HTMLButtonElement);
  });

  test("a password over 128 characters toasts Use 128 characters or fewer.", async () => {
    await renderSettings();
    await openTab("Password");
    setFieldValue("current-password", "p".repeat(129));
    setFieldValue("new-password", "longpass");
    setFieldValue("confirm-new-password", "longpass");
    await submitNamed("Update password");

    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(form.textContent?.includes("Use 128 characters or fewer."), false);

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes("Use 128 characters or fewer."), true);
    assert.ok(document.querySelector("[data-close-button]") instanceof HTMLButtonElement);
  });

  test("a display name over 80 characters toasts Use 80 characters or fewer.", async () => {
    await renderSettings();
    setFieldValue("profile-display-name", "a".repeat(81));
    await submitNamed("Save display name");

    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(form.textContent?.includes("Use 80 characters or fewer."), false);

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes("Use 80 characters or fewer."), true);
    assert.ok(document.querySelector("[data-close-button]") instanceof HTMLButtonElement);
  });

  test("changing the display name toasts Display name updated. and the form line is gone", async () => {
    await renderSettings();
    setFieldValue("profile-display-name", "Grace Hopper");
    await submitNamed("Save display name");

    const form = document.querySelector("form");
    assert.ok(form);
    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes("Display name updated."), true);
    assert.equal(form.textContent?.includes("Display name updated."), false);
    assert.equal(
      document.body.textContent?.includes("This is the name shown next to your recipes."),
      true,
    );
    assert.ok(document.querySelector("[data-close-button]") instanceof HTMLButtonElement);
  });

  test("a blank display name toasts Enter a display name.", async () => {
    await renderSettings();
    setFieldValue("profile-display-name", "   ");
    await submitNamed("Save display name");

    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(form.textContent?.includes("Enter a display name."), false);

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes("Enter a display name."), true);
    assert.ok(document.querySelector("[data-close-button]") instanceof HTMLButtonElement);
    assert.equal(
      document.body.textContent?.includes("This is the name shown next to your recipes."),
      true,
    );
  });

  test("a failed display name save toasts Something went wrong. Try again.", async () => {
    rejectDisplayName = true;
    await renderSettings();
    setFieldValue("profile-display-name", "Grace Hopper");
    await submitNamed("Save display name");

    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(form.textContent?.includes("Something went wrong. Try again."), false);

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(
      toasts[0]?.textContent?.includes("Something went wrong. Try again."),
      true,
    );
    assert.ok(document.querySelector("[data-close-button]") instanceof HTMLButtonElement);
  });

  test("a successful account delete opens home with the toast Account deleted.", async () => {
    await renderSettings();
    await openTab("Account");

    const trigger = document.querySelector("[data-slot='alert-dialog-trigger']");
    assert.ok(trigger instanceof HTMLElement);

    await act(async () => {
      trigger.click();
    });

    setFieldValue("delete-account-password", "longpass");

    const dialog = document.querySelector("[data-slot='alert-dialog-content']");
    assert.ok(dialog);
    const form = dialog.querySelector("form");
    assert.ok(form);
    const button = dialog.querySelector("[data-slot='alert-dialog-action']");
    assert.ok(button instanceof HTMLButtonElement);

    let opened = "";

    try {
      await act(async () => {
        form.requestSubmit(button);
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (!message.startsWith("NEXT_REDIRECT:")) {
        throw error;
      }
      opened = message.slice("NEXT_REDIRECT:".length);
    }

    assert.equal(opened, "/");
    assert.equal(document.body.textContent?.includes("Account deleted."), false);

    await unmountPage();
    await renderHome();

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes("Account deleted."), true);
    assert.equal(
      document.body.textContent?.includes(
        "Discover, Share, and Savor the World's Best Recipes",
      ),
      true,
    );
    assert.equal(document.body.textContent?.includes("Delete your account?"), false);
    assert.ok(document.querySelector("[data-close-button]") instanceof HTMLButtonElement);
  });

  test("a missing delete-account password toasts Enter your password. above the open dialog", async () => {
    await renderSettings();
    await openTab("Account");

    const trigger = document.querySelector("[data-slot='alert-dialog-trigger']");
    assert.ok(trigger instanceof HTMLElement);

    await act(async () => {
      trigger.click();
    });

    const dialog = document.querySelector("[data-slot='alert-dialog-content']");
    assert.ok(dialog);
    const form = dialog.querySelector("form");
    assert.ok(form);
    const button = dialog.querySelector("[data-slot='alert-dialog-action']");
    assert.ok(button instanceof HTMLButtonElement);

    await act(async () => {
      form.requestSubmit(button);
    });
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });

    const stillOpen = document.querySelector("[data-slot='alert-dialog-content']");
    assert.ok(stillOpen);
    assert.equal(stillOpen.textContent?.includes("Delete your account?"), true);
    assert.equal(stillOpen.textContent?.includes("Enter your password."), false);
    assert.equal(stillOpen.querySelector("[data-slot='field-error']"), null);

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes("Enter your password."), true);
    assert.ok(document.querySelector("[data-close-button]") instanceof HTMLButtonElement);

    const toaster = document.querySelector("[data-sonner-toaster]");
    assert.ok(toaster instanceof HTMLElement);
    const zIndex = Number(getComputedStyle(toaster).zIndex);
    assert.equal(Number.isFinite(zIndex), true);
    assert.equal(zIndex > 50, true);
  });

  test("a wrong delete-account password toasts Password is incorrect. and the dialog stays open", async () => {
    rejectDelete = true;
    await renderSettings();
    await openTab("Account");

    const trigger = document.querySelector("[data-slot='alert-dialog-trigger']");
    assert.ok(trigger instanceof HTMLElement);

    await act(async () => {
      trigger.click();
    });

    setFieldValue("delete-account-password", "wrongpass");

    const dialog = document.querySelector("[data-slot='alert-dialog-content']");
    assert.ok(dialog);
    const form = dialog.querySelector("form");
    assert.ok(form);
    const button = dialog.querySelector("[data-slot='alert-dialog-action']");
    assert.ok(button instanceof HTMLButtonElement);

    await act(async () => {
      form.requestSubmit(button);
    });
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });

    const stillOpen = document.querySelector("[data-slot='alert-dialog-content']");
    assert.ok(stillOpen);
    assert.equal(stillOpen.textContent?.includes("Delete your account?"), true);
    assert.equal(stillOpen.textContent?.includes("Password is incorrect."), false);
    assert.equal(stillOpen.querySelector("[data-slot='field-error']"), null);

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes("Password is incorrect."), true);
    assert.ok(document.querySelector("[data-close-button]") instanceof HTMLButtonElement);

    const toaster = document.querySelector("[data-sonner-toaster]");
    assert.ok(toaster instanceof HTMLElement);
    assert.equal(Number(getComputedStyle(toaster).zIndex) > 50, true);
  });
});
