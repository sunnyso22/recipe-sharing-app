import assert from "node:assert/strict";

import { beforeEach, describe, mock, test } from "bun:test";
import { createElement, Fragment, type ReactNode } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import { installHappyDom } from "@/lib/test/install-happy-dom";
import { materializeServer } from "@/lib/test/materialize-server";

const dom = installHappyDom("http://localhost/settings");
const globalRecord = globalThis as Record<string, unknown>;
// React builds the action payload with the global FormData. Node's FormData
// does not read Happy DOM controls, so the settings action would see blanks.
globalRecord.FormData = dom.FormData;

let rejectCurrentPassword = false;
let rejectDisplayName = false;
let rejectDelete = false;
let liveSession = "old";
let settingsHref = "/settings";
const firstAccountImage = "11111111-1111-4111-8111-111111111111.jpg";
const secondAccountImage = "22222222-2222-4222-8222-222222222222.png";
let accountImagePaths: string[] = [];
let accountImageRemoval: "ok" | "throw" = "ok";
const accountEvents: string[] = [];
const removedAccountImages: string[] = [];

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
  usePathname: () => "/settings",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({
    push: () => undefined,
    replace: (url: string) => {
      settingsHref = url;
    },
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
  headers: async () => new Headers({ cookie: "session=old" }),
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
  listRecipeImagePaths: async () => {
    accountEvents.push("list");
    return accountImagePaths;
  },
  loadRecipeListPage: async () => ({ items: [], total: 0 }),
}));

mock.module("@/lib/recipes/image-store", () => ({
  readRecipeImage: async () => {
    throw new Error("Recipe image was not found.");
  },
  removeRecipeImage: async (path: string) => {
    accountEvents.push(`remove:${path}`);
    removedAccountImages.push(path);

    if (accountImageRemoval === "throw") {
      throw new Error("Recipe image could not be removed.");
    }
  },
  saveRecipeImage: async () => {
    throw new Error("Recipe image upload failed.");
  },
}));

mock.module("@/lib/auth/auth", () => ({
  auth: {
    api: {
      getSession: async ({ headers: requestHeaders }: { headers: Headers }) => {
        if (sessionFrom(requestHeaders.get("cookie") ?? "") !== liveSession) {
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
      changePassword: async () => {
        if (rejectCurrentPassword) {
          throw new Error("rejected");
        }

        liveSession = "new";
        setQueuedCookie("session", "new");
        return {};
      },
      updateUser: async () => {
        if (rejectDisplayName) {
          throw new Error("rejected");
        }

        return {};
      },
      deleteUser: async () => {
        accountEvents.push("deleteUser");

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
let pageRoot: Root | null = null;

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

const searchFromHref = (href: string) => {
  return Object.fromEntries(new URLSearchParams(href.split("?")[1] ?? ""));
};

const renderSettingsPage = async (
  search: Record<string, string | string[] | undefined>,
) => {
  if (pageRoot) {
    await act(async () => {
      pageRoot?.unmount();
    });
    pageRoot = null;
  }

  const page = await SettingsForms({
    searchParams: Promise.resolve(search),
  });
  const host = document.createElement("div");
  document.body.appendChild(host);
  pageRoot = createRoot(host);

  await act(async () => {
    pageRoot?.render(page);
  });
};

const renderSettingsKeepingToaster = async () => {
  const toasterHost = document.createElement("div");
  document.body.appendChild(toasterHost);
  root = createRoot(toasterHost);

  await act(async () => {
    root?.render(createElement(AppToaster));
  });

  await renderSettingsPage({});
};

const renderHome = async () => {
  await renderNode(await materializeServer(createElement(Home)));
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

const assertFormLine = (sentence: string, buttonLabel: string) => {
  const form = document.querySelector("form");
  assert.ok(form);
  const html = form.innerHTML;
  const sentenceAt = html.indexOf(sentence);
  const buttonAt = html.indexOf(buttonLabel);
  assert.ok(sentenceAt >= 0, sentence);
  assert.ok(buttonAt > sentenceAt, buttonLabel);
  assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);
};

const assertRing = (id: string, others: string[]) => {
  const input = document.getElementById(id);
  assert.ok(input instanceof HTMLInputElement, id);
  assert.equal(input.getAttribute("aria-invalid"), "true");
  assert.equal(
    input.closest("[data-slot='field']")?.getAttribute("data-invalid"),
    "true",
  );

  for (const other of others) {
    const element = document.getElementById(other);
    assert.ok(element instanceof HTMLInputElement, other);
    assert.equal(element.getAttribute("aria-invalid"), null);
    assert.equal(
      element.closest("[data-slot='field']")?.hasAttribute("data-invalid"),
      false,
    );
  }
};

const assertNoRings = (ids: string[]) => {
  for (const id of ids) {
    const element = document.getElementById(id);
    assert.ok(element instanceof HTMLInputElement, id);
    assert.equal(element.getAttribute("aria-invalid"), null);
    assert.equal(
      element.closest("[data-slot='field']")?.hasAttribute("data-invalid"),
      false,
    );
  }
};

const passwordInputs = [
  "current-password",
  "new-password",
  "confirm-new-password",
];

const unmountPage = async () => {
  if (pageRoot) {
    await act(async () => {
      pageRoot?.unmount();
    });
    pageRoot = null;
  }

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
    liveSession = "old";
    settingsHref = "/settings";
    accountImagePaths = [firstAccountImage, secondAccountImage];
    accountImageRemoval = "ok";
    accountEvents.length = 0;
    removedAccountImages.length = 0;

    await unmountPage();
    toast.dismiss();
    queuedCookies.length = 0;
    setQueuedCookie("session", "old");
    document.cookie = "toast=; path=/; max-age=0";
  });

  test("changing the password toasts Password updated. and the form line is gone", async () => {
    await renderSettings();
    await openTab("Password");
    await submitNamed("Update password");
    assertRing("current-password", ["new-password", "confirm-new-password"]);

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
    assert.equal(form.textContent?.includes("Enter your current password."), false);
    assertNoRings(passwordInputs);
    assert.equal(
      document.body.textContent?.includes(
        "Choose a new password for this account.",
      ),
      true,
    );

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

    assert.equal(document.body.textContent?.includes(passwordUpdated), false);
  });

  test("a successful settings password change stays on the password tab and signed in", async () => {
    await renderSettingsKeepingToaster();
    await openTab("Password");
    setFieldValue("current-password", "oldpass1");
    setFieldValue("new-password", "longpass");
    setFieldValue("confirm-new-password", "longpass");

    let redirected = "";

    try {
      await submitNamed("Update password");
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (!message.startsWith("NEXT_REDIRECT:")) {
        throw error;
      }
      redirected = message.slice("NEXT_REDIRECT:".length);
    }

    assert.equal(redirected, "");
    assert.equal(settingsHref, "/settings?tab=password");

    try {
      await renderSettingsPage(searchFromHref(settingsHref));
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (!message.startsWith("NEXT_REDIRECT:")) {
        throw error;
      }
      redirected = message.slice("NEXT_REDIRECT:".length);
    }

    assert.equal(redirected, "");

    const passwordInput = document.getElementById("current-password");
    assert.ok(passwordInput);
    assert.equal(
      passwordInput.closest("[data-slot='tabs-content']")?.hasAttribute("hidden"),
      false,
    );
    const displayName = document.getElementById("profile-display-name");
    assert.equal(
      displayName === null ||
        displayName.closest("[data-slot='tabs-content']")?.hasAttribute("hidden") ===
          true,
      true,
    );
    assert.equal(
      document.body.textContent?.includes(passwordUpdated),
      true,
    );
    assert.equal(document.body.textContent?.includes("Sign in"), false);
  });

  test("a blank settings password stays in the form line and is not toasted", async () => {
    await renderSettings();
    await openTab("Password");
    await submitNamed("Update password");

    assertFormLine("Enter your current password.", "Update password");
    assertRing("current-password", ["new-password", "confirm-new-password"]);
  });

  test("passwords that do not match stay in the form line and are not toasted", async () => {
    await renderSettings();
    await openTab("Password");
    setFieldValue("current-password", "oldpass1");
    setFieldValue("new-password", "longpass");
    setFieldValue("confirm-new-password", "otherpass");
    await submitNamed("Update password");

    assertFormLine("Passwords do not match.", "Update password");
    assertRing("confirm-new-password", ["current-password", "new-password"]);
  });

  test("a wrong current password stays in the form line and is not toasted", async () => {
    rejectCurrentPassword = true;
    await renderSettings();
    await openTab("Password");
    setFieldValue("current-password", "oldpass1");
    setFieldValue("new-password", "longpass");
    setFieldValue("confirm-new-password", "longpass");
    await submitNamed("Update password");

    assertFormLine("Current password is incorrect.", "Update password");
    assertRing("current-password", ["new-password", "confirm-new-password"]);
    assert.equal(
      document.body.textContent?.includes("Choose a new password for this account."),
      true,
    );
  });

  test("a short new password stays in the form line and is not toasted", async () => {
    await renderSettings();
    await openTab("Password");
    setFieldValue("current-password", "oldpass1");
    setFieldValue("new-password", "short");
    setFieldValue("confirm-new-password", "short");
    await submitNamed("Update password");

    assertFormLine("Use at least 8 characters.", "Update password");
    assertRing("new-password", ["current-password", "confirm-new-password"]);
  });

  test("a missing password confirmation stays in the form line and is not toasted", async () => {
    await renderSettings();
    await openTab("Password");
    setFieldValue("current-password", "oldpass1");
    setFieldValue("new-password", "longpass");
    setFieldValue("confirm-new-password", "");
    await submitNamed("Update password");

    assertFormLine("Confirm your password.", "Update password");
    assertRing("confirm-new-password", ["current-password", "new-password"]);
  });

  test("a password over 128 characters stays in the form line and is not toasted", async () => {
    await renderSettings();
    await openTab("Password");
    setFieldValue("current-password", "p".repeat(129));
    setFieldValue("new-password", "longpass");
    setFieldValue("confirm-new-password", "longpass");
    await submitNamed("Update password");

    assertFormLine("Use 128 characters or fewer.", "Update password");
    assertRing("current-password", ["new-password", "confirm-new-password"]);
  });

  test("a new password over 128 characters rings that input, not the current password", async () => {
    await renderSettings();
    await openTab("Password");
    const tooLong = "p".repeat(129);
    setFieldValue("current-password", "oldpass1");
    setFieldValue("new-password", tooLong);
    setFieldValue("confirm-new-password", tooLong);
    await submitNamed("Update password");

    assertFormLine("Use 128 characters or fewer.", "Update password");
    assertRing("new-password", ["current-password", "confirm-new-password"]);
  });

  test("a display name over 80 characters stays in the form line and is not toasted", async () => {
    await renderSettings();
    setFieldValue("profile-display-name", "a".repeat(81));
    await submitNamed("Save display name");

    assertFormLine("Use 80 characters or fewer.", "Save display name");
    assertRing("profile-display-name", ["profile-email"]);
  });

  test("changing the display name toasts Display name updated. and the form line is gone", async () => {
    await renderSettings();
    setFieldValue("profile-display-name", "   ");
    await submitNamed("Save display name");
    assertRing("profile-display-name", ["profile-email"]);

    setFieldValue("profile-display-name", "Grace Hopper");
    await submitNamed("Save display name");

    const form = document.querySelector("form");
    assert.ok(form);
    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes("Display name updated."), true);
    assert.equal(form.textContent?.includes("Display name updated."), false);
    assert.equal(form.textContent?.includes("Enter a display name."), false);
    assertNoRings(["profile-display-name", "profile-email"]);
    assert.equal(
      document.body.textContent?.includes("This is the name shown next to your recipes."),
      true,
    );
    assert.ok(document.querySelector("[data-close-button]") instanceof HTMLButtonElement);
  });

  test("a blank display name stays in the form line and is not toasted", async () => {
    await renderSettings();
    setFieldValue("profile-display-name", "   ");
    await submitNamed("Save display name");

    assertFormLine("Enter a display name.", "Save display name");
    assertRing("profile-display-name", ["profile-email"]);
    assert.equal(
      document.body.textContent?.includes("This is the name shown next to your recipes."),
      true,
    );
  });

  test("a failed display name save toasts Something went wrong. Try again. and then closes on its own", async () => {
    rejectDisplayName = true;
    await renderSettings();
    setFieldValue("profile-display-name", "Grace Hopper");
    await submitNamed("Save display name");

    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(form.textContent?.includes("Something went wrong. Try again."), false);
    assertNoRings(["profile-display-name", "profile-email"]);

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(
      toasts[0]?.textContent?.includes("Something went wrong. Try again."),
      true,
    );

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 3900);
      });
    });
    assert.equal(
      document.body.textContent?.includes("Something went wrong. Try again."),
      true,
    );

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 400);
      });
    });
    assert.equal(
      document.body.textContent?.includes("Something went wrong. Try again."),
      false,
    );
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
    assert.deepEqual(accountEvents, [
      "list",
      "deleteUser",
      `remove:${firstAccountImage}`,
      `remove:${secondAccountImage}`,
    ]);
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

  test("a missing delete-account password stays under the field and is not toasted", async () => {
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
    const field = stillOpen
      .querySelector("#delete-account-password")
      ?.closest("[data-slot='field']");
    assert.equal(
      field?.querySelector("[data-slot='field-error']")?.textContent,
      "Enter your password.",
    );
    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);
  });

  test("a wrong delete-account password stays under the field and the dialog stays open", async () => {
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
    const field = stillOpen
      .querySelector("#delete-account-password")
      ?.closest("[data-slot='field']");
    assert.equal(
      field?.querySelector("[data-slot='field-error']")?.textContent,
      "Password is incorrect.",
    );
    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);
    assert.deepEqual(accountEvents, ["list", "deleteUser"]);
    assert.deepEqual(removedAccountImages, []);
  });

  test("a storage failure while deleting an account still opens home with Account deleted.", async () => {
    accountImageRemoval = "throw";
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
    assert.deepEqual(removedAccountImages, [firstAccountImage, secondAccountImage]);
    assert.equal(document.body.textContent?.includes("Password is incorrect."), false);
    assert.equal(document.body.textContent?.includes("Account deleted."), false);

    await unmountPage();
    await renderHome();

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes("Account deleted."), true);
    assert.equal(document.body.textContent?.includes("Password is incorrect."), false);
  });
});
