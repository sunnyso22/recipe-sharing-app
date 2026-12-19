import assert from "node:assert/strict";

import { beforeEach, mock, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { materializeServer } from "@/lib/test/materialize-server";

mock.module("@/app/recipes/[id]/actions", () => ({
  deleteRecipeAction: async () => ({ message: "" }),
  setRecipeBookmarkAction: async () => ({ message: "" }),
  setRecipeLikeAction: async () => ({ message: "" }),
}));

let redirectedTo = "";
let viewer: { id: string; email: string; name: string } | null = null;

mock.module("next/navigation", () => ({
  redirect: (url: string) => {
    redirectedTo = url;
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  usePathname: () => "/cookbook",
  useRouter: () => ({
    push: () => undefined,
    replace: () => undefined,
    refresh: () => undefined,
  }),
  useSearchParams: () => new URLSearchParams(),
}));

mock.module("@/lib/auth/session", () => ({
  getSignedInUser: async () => viewer,
  requireSignedInUser: async (returnPath: string) => {
    if (!viewer) {
      redirectedTo = `/login?next=${encodeURIComponent(returnPath)}`;
      throw new Error(`NEXT_REDIRECT:${redirectedTo}`);
    }

    return viewer;
  },
}));

mock.module("@/db/queries/engagement", () => ({
  getEngagementByRecipeIds: async () => new Map(),
}));

mock.module("@/db/queries/recipes", () => ({
  loadRecipeListPage: async () => ({ items: [], total: 0 }),
}));

const { default: CookbookPage } = await import("@/app/cookbook/page");
const { default: CookbookNotFound, metadata } = await import("@/app/not-found");

beforeEach(() => {
  redirectedTo = "";
  viewer = null;
});

test("a cookbook with no user id shows Page not found when signed in and when signed out", async () => {
  for (const signedIn of [false, true]) {
    viewer = signedIn
      ? {
          id: "user_ada",
          email: "ada@example.com",
          name: "Ada Lovelace",
        }
      : null;
    redirectedTo = "";

    let rendered = false;

    try {
      renderToStaticMarkup(
        await materializeServer(
          createElement(CookbookPage, {
            searchParams: Promise.resolve({ q: "soup" }),
          }),
        ),
      );
      rendered = true;
    } catch (error) {
      assert.ok(error instanceof Error);
      assert.equal(error.message, "NEXT_NOT_FOUND");
    }

    assert.equal(rendered, false);
    assert.equal(redirectedTo, "");
  }

  assert.equal(metadata.title, "Page not found");

  const html = renderToStaticMarkup(createElement(CookbookNotFound));

  assert.match(html, /<h1\b[^>]*>Page not found<\/h1>/);
  assert.equal(html.includes("That page is not part of Cookery."), true);
  assert.match(html, /href="\/"/);
  assert.match(html, />\s*Back home\s*</);
  assert.equal(html.includes("Cookbook not found"), false);
  assert.equal(html.includes("Recipe not found"), false);
});
