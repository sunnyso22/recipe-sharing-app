import assert from "node:assert/strict";

import { mock, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { materializeServer } from "@/lib/test/materialize-server";

mock.module("@/app/recipes/[id]/actions", () => ({
  deleteRecipeAction: async () => ({ message: "" }),
  setRecipeBookmarkAction: async () => ({ message: "" }),
  setRecipeLikeAction: async () => ({ message: "" }),
}));

mock.module("next/navigation", () => ({
  redirect: () => {
    throw new Error("NEXT_REDIRECT");
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  usePathname: () => "/recipes",
  useRouter: () => ({
    push: () => undefined,
    replace: () => undefined,
    refresh: () => undefined,
  }),
  useSearchParams: () => new URLSearchParams(),
}));

mock.module("@/lib/auth/session", () => ({
  getSignedInUser: async () => null,
  requireSignedInUser: async () => ({
    id: "user_ada",
    email: "ada@example.com",
    name: "Ada",
  }),
}));

mock.module("@/db/queries/engagement", () => ({
  getEngagementByRecipeIds: async () =>
    new Map([[7, { likeCount: 2, liked: false, bookmarked: false }]]),
}));

mock.module("@/db/queries/recipes", () => ({
  loadRecipeListPage: async () => ({
    items: [
      {
        id: 7,
        title: "Tomato soup",
        imagePath: "11111111-1111-4111-8111-111111111111.jpg",
      },
    ],
    total: 13,
  }),
}));

const { default: RecipesPage, metadata } = await import("@/app/recipes/page");

test("the recipes page invites readers to explore and stays at /recipes", async () => {
  assert.equal(metadata.title, "Explore");

  const html = renderToStaticMarkup(
    await materializeServer(
      createElement(RecipesPage, {
        searchParams: Promise.resolve({}),
      }),
    ),
  );

  assert.match(html, /<h1\b[^>]*>Explore<\/h1>/);
  assert.equal(
    html.includes("Explore recipes from kitchens near and far."),
    true,
  );
  assert.match(html, /href="\/recipes"/);
  assert.match(html, /href="\/recipes\?page=2"/);
});
