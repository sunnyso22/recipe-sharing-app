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
globalRecord.FormData = dom.FormData;

let upstream = new Response(null, { status: 204 });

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
    },
  },
}));

mock.module("better-auth/next-js", () => ({
  toNextJsHandler: () => ({
    GET: async () => upstream,
    POST: async () => new Response(null, { status: 200 }),
  }),
}));

const { GET } = await import("@/app/api/auth/[...all]/route");
const { default: Home } = await import("@/app/page");
const { LoginForm } = await import("@/app/login/page");
const { AppToaster } = await import("@/components/app-toaster");
const { toast } = await import("sonner");

const invalidLink =
  "That confirmation link is invalid or expired. Try signing in, or create the account again.";
const emailConfirmed = "Email confirmed.";
const unusedConfirmed = "Email confirmed. Sign in to continue.";

let root: Root | null = null;

const applySetCookies = (response: Response) => {
  for (const cookie of response.headers.getSetCookie()) {
    document.cookie = cookie;
  }
};

const clearDocumentCookies = () => {
  for (const piece of document.cookie.split("; ")) {
    const name = piece.split("=")[0];

    if (name) {
      document.cookie = `${name}=; path=/; max-age=0`;
    }
  }
};

const renderHome = async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);

  await act(async () => {
    root?.render(
      createElement(Fragment, null, createElement(AppToaster), createElement(Home)),
    );
  });

  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  });
};

const renderSignIn = async (
  searchParams: Record<string, string | string[] | undefined>,
) => {
  const page = await LoginForm({
    searchParams: Promise.resolve(searchParams),
  });
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);

  await act(async () => {
    root?.render(
      createElement(Fragment, null, createElement(AppToaster), page),
    );
  });

  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  });
};

describe("confirmation link toast", () => {
  beforeEach(async () => {
    upstream = new Response(null, { status: 204 });

    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }

    toast.dismiss();
    clearDocumentCookies();
    document.body.replaceChildren();
  });

  test("a request that is not a confirmation link is left unchanged", async () => {
    upstream = new Response("ok", {
      status: 200,
      headers: {
        "set-cookie": "better-auth.session_token=session-abc; Path=/",
      },
    });

    const response = await GET(
      new Request("http://localhost/api/auth/get-session"),
    );

    assert.equal(response.status, 200);
    assert.equal(await response.text(), "ok");
    assert.deepEqual(response.headers.getSetCookie(), [
      "better-auth.session_token=session-abc; Path=/",
    ]);
  });

  test("an invalid confirmation link opens sign-in and toasts that the link is invalid or expired", async () => {
    upstream = new Response(null, {
      status: 302,
      headers: {
        location: "http://localhost/login?error=INVALID_TOKEN",
        "set-cookie": "better-auth.state=cleared; Max-Age=0; Path=/",
      },
    });

    const response = await GET(
      new Request("http://localhost/api/auth/verify-email?token=expired"),
    );

    assert.equal(response.status, 302);
    const location = response.headers.get("location");
    assert.ok(location);
    const opened = new URL(location, "http://localhost");
    assert.equal(opened.pathname, "/login");

    const setCookies = response.headers.getSetCookie();
    assert.deepEqual(
      setCookies.filter((cookie) => cookie.startsWith("better-auth.state=")),
      ["better-auth.state=cleared; Max-Age=0; Path=/"],
    );

    applySetCookies(response);

    const searchParams: Record<string, string> = {};
    opened.searchParams.forEach((value, key) => {
      searchParams[key] = value;
    });
    await renderSignIn(searchParams);

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes(invalidLink), true);

    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(form.textContent?.includes(invalidLink), false);
  });

  test("the invalid confirmation toast stays until the person closes it", async () => {
    upstream = new Response(null, { status: 400 });

    const response = await GET(
      new Request("http://localhost/api/auth/verify-email?token=expired"),
    );
    const location = response.headers.get("location");
    assert.ok(location);
    const opened = new URL(location, "http://localhost");
    applySetCookies(response);

    const searchParams: Record<string, string> = {};
    opened.searchParams.forEach((value, key) => {
      searchParams[key] = value;
    });
    await renderSignIn(searchParams);

    assert.equal(document.body.textContent?.includes(invalidLink), true);

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 4500);
      });
    });

    assert.equal(document.body.textContent?.includes(invalidLink), true);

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

    assert.equal(document.body.textContent?.includes(invalidLink), false);

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    });
  },
    { timeout: 15000 },
  );

  test("a successful confirmation link opens home and toasts that the email is confirmed", async () => {
    const signedIn = new Headers();
    signedIn.set("location", "http://localhost/");
    signedIn.append(
      "set-cookie",
      "better-auth.session_token=session-abc; Path=/; HttpOnly; SameSite=Lax",
    );
    signedIn.append(
      "set-cookie",
      "better-auth.session_data=data-xyz; Path=/; HttpOnly; SameSite=Lax",
    );
    upstream = new Response(null, { status: 302, headers: signedIn });

    const response = await GET(
      new Request("http://localhost/api/auth/verify-email?token=valid"),
    );

    assert.equal(response.status, 302);
    const location = response.headers.get("location");
    assert.ok(location);
    const opened = new URL(location, "http://localhost");
    assert.equal(opened.pathname, "/");
    assert.equal(opened.searchParams.has("confirmed"), false);
    assert.equal(opened.search, "");

    const setCookies = response.headers.getSetCookie();
    assert.deepEqual(
      setCookies.filter((cookie) => cookie.startsWith("better-auth.")),
      [
        "better-auth.session_token=session-abc; Path=/; HttpOnly; SameSite=Lax",
        "better-auth.session_data=data-xyz; Path=/; HttpOnly; SameSite=Lax",
      ],
    );

    applySetCookies(response);
    await renderHome();

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes(emailConfirmed), true);
    assert.equal(document.body.textContent?.includes(unusedConfirmed), false);
  });

  test("the email confirmed toast stays until the person closes it", async () => {
    upstream = new Response(null, {
      status: 302,
      headers: {
        location: "http://localhost/",
        "set-cookie":
          "better-auth.session_token=session-abc; Path=/; HttpOnly; SameSite=Lax",
      },
    });

    const response = await GET(
      new Request("http://localhost/api/auth/verify-email?token=valid"),
    );
    applySetCookies(response);
    await renderHome();

    assert.equal(document.body.textContent?.includes(emailConfirmed), true);
    assert.equal(document.body.textContent?.includes(unusedConfirmed), false);

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 4500);
      });
    });

    assert.equal(document.body.textContent?.includes(emailConfirmed), true);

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

    assert.equal(document.body.textContent?.includes(emailConfirmed), false);

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    });
  },
    { timeout: 15000 },
  );
});
