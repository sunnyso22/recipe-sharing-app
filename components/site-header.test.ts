import assert from "node:assert/strict";

import { beforeEach, describe, mock, test } from "bun:test";
import { createElement } from "react";
import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";

const page: { pathname: string | null; search: string } = {
  pathname: null,
  search: "",
};

let sessionLoading = true;

const addressUnavailable = () => {
  throw new Promise(() => {});
};

mock.module("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  usePathname: () => {
    if (page.pathname === null) {
      addressUnavailable();
    }

    return page.pathname;
  },
  useSearchParams: () => {
    if (page.pathname === null) {
      addressUnavailable();
    }

    return new URLSearchParams(page.search);
  },
}));

mock.module("next/cache", () => ({
  io: async () => {
    if (sessionLoading) {
      await new Promise(() => {});
    }
  },
}));

mock.module("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
    getAll: () => [],
    has: () => false,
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

const { SiteHeader } = await import("@/components/site-header");

const headerHtml = () => {
  return renderToStaticMarkup(createElement(SiteHeader));
};

const settledHeader = async () => {
  const stream = await renderToReadableStream(createElement(SiteHeader));
  await stream.allReady;
  return new Response(stream).text();
};

const signInHref = (slot: string) => {
  const href = slot.match(/<a\b[^>]*href="([^"]*)"[^>]*>Sign in<\/a>/)?.[1];
  assert.ok(href);
  return href;
};

const signInSlot = (html: string) => {
  const nav = html.match(
    /<nav aria-label="Main"[^>]*>([\s\S]*?)<\/nav>/,
  )?.[1];
  assert.ok(nav);
  const recipes = nav.lastIndexOf(">Recipes</a>");
  assert.ok(recipes >= 0);
  return nav.slice(recipes + ">Recipes</a>".length);
};

describe("header Sign in", () => {
  beforeEach(() => {
    page.pathname = null;
    page.search = "";
    sessionLoading = true;
  });

  test("before the page is known, the header offers no Sign in", () => {
    const slot = signInSlot(headerHtml());

    assert.equal(slot.includes("Sign in"), false);
    assert.equal(/<a\b/.test(slot), false);
    assert.match(slot, /aria-hidden="true"/);
    assert.match(slot, /animate-pulse/);
  });

  test("a signed-out cookbook search links back to that search", async () => {
    page.pathname = "/cookbook";
    page.search = "q=soup";
    sessionLoading = false;

    assert.equal(
      signInHref(signInSlot(await settledHeader())),
      "/login?next=%2Fcookbook%3Fq%3Dsoup",
    );
  });

  test("a signed-out public recipe links back to that recipe", async () => {
    page.pathname = "/recipes/42";
    page.search = "";
    sessionLoading = false;

    assert.equal(
      signInHref(signInSlot(await settledHeader())),
      "/login?next=%2Frecipes%2F42",
    );
  });

  test("home, sign-in, sign-up, forgot password, and reset password open sign-in with no return path", async () => {
    sessionLoading = false;

    for (const current of [
      { pathname: "/", search: "" },
      { pathname: "/login", search: "" },
      { pathname: "/signup", search: "" },
      { pathname: "/forgot-password", search: "" },
      { pathname: "/reset-password", search: "token=abc" },
    ]) {
      page.pathname = current.pathname;
      page.search = current.search;
      assert.equal(signInHref(signInSlot(await settledHeader())), "/login");
    }
  });

  test("while the session is still loading, Sign in already carries the page", () => {
    page.pathname = "/cookbook";
    page.search = "q=soup";

    assert.equal(
      signInHref(signInSlot(headerHtml())),
      "/login?next=%2Fcookbook%3Fq%3Dsoup",
    );

    page.pathname = "/";
    page.search = "";

    assert.equal(signInHref(signInSlot(headerHtml())), "/login");
  });
});
