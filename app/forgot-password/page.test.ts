import assert from "node:assert/strict";

import { beforeEach, mock, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { materializeServer } from "@/lib/test/materialize-server";

let redirectedTo = "";
let requestHeaders = new Headers();
let sessionLookup: () => Promise<{
  user: {
    id: string;
    email: string;
    name: string;
    emailVerified: boolean;
  };
} | null> = async () => null;

mock.module("next/navigation", () => ({
  redirect: (url: string) => {
    redirectedTo = url;
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  usePathname: () => "/forgot-password",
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
  headers: async () => requestHeaders,
}));

mock.module("@/lib/auth/auth", () => ({
  auth: {
    api: {
      getSession: async () => sessionLookup(),
    },
  },
}));

const { ForgotPasswordRequest } = await import("@/app/forgot-password/page");

const signedInAda = {
  user: {
    id: "user_ada",
    email: "ada@example.com",
    name: "Ada Lovelace",
    emailVerified: true,
  },
};

const openForgotPassword = async () => {
  redirectedTo = "";

  try {
    const page = await ForgotPasswordRequest({
      searchParams: Promise.resolve({}),
    });
    const tree = await materializeServer(createElement(() => page));
    return renderToStaticMarkup(tree);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (!message.startsWith("NEXT_REDIRECT:")) {
      throw error;
    }

    return "";
  }
};

beforeEach(() => {
  redirectedTo = "";
  requestHeaders = new Headers();
  sessionLookup = async () => null;
});

test("a signed-in browser that opens forgot password goes home", async () => {
  sessionLookup = async () => signedInAda;

  await openForgotPassword();

  assert.equal(redirectedTo, "/");
});

test("a signed-out browser can still open forgot password", async () => {
  const html = await openForgotPassword();

  assert.equal(redirectedTo, "");
  assert.match(html, /Reset your password/);
  assert.match(html, /Send reset link/);
});

test("a browser with a cookie the server rejects can still open forgot password", async () => {
  requestHeaders = new Headers({ cookie: "session=bad" });
  sessionLookup = async () => {
    throw new Error("Cookie signature does not match either secret");
  };

  const html = await openForgotPassword();

  assert.equal(redirectedTo, "");
  assert.match(html, /Reset your password/);
});

test("an unverified email can still open forgot password", async () => {
  requestHeaders = new Headers({ cookie: "session=unverified" });
  sessionLookup = async () => ({
    user: {
      ...signedInAda.user,
      emailVerified: false,
    },
  });

  const html = await openForgotPassword();

  assert.equal(redirectedTo, "");
  assert.match(html, /Reset your password/);
});

