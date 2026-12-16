import assert from "node:assert/strict";

import { mock, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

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
  usePathname: () => "/",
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

const { RecipeEngagement } = await import(
  "@/components/recipes/recipe-engagement"
);
const { RecipeCard } = await import("@/components/recipes/recipe-card");

const controlClass = (html: string, label: string) => {
  const labelAt = html.indexOf(`aria-label="${label}"`);
  assert.ok(labelAt >= 0, label);
  const tagStart = html.lastIndexOf("<button", labelAt);
  const tagEnd = html.indexOf(">", labelAt);
  const tag = html.slice(tagStart, tagEnd);
  const className = /class="([^"]*)"/.exec(tag);

  assert.ok(className, label);

  return className[1];
};

test("like and bookmark icons bounce on the recipe page and on recipe cards", () => {
  const page = renderToStaticMarkup(
    createElement(RecipeEngagement, {
      recipeId: 12,
      returnPath: "/recipes/12",
      likeCount: 2,
      liked: false,
      bookmarked: false,
      showBookmark: true,
    }),
  );

  const like = controlClass(page, "Like this recipe. 2 likes");
  const bookmark = controlClass(page, "Bookmark this recipe");

  assert.equal(like.includes("animate-icon-bounce"), true);
  assert.equal(like.includes("scale-90"), false);
  assert.equal(bookmark.includes("animate-icon-bounce"), true);
  assert.equal(bookmark.includes("scale-90"), false);

  const card = renderToStaticMarkup(
    createElement(RecipeCard, {
      id: 7,
      title: "Tomato soup",
      imagePath: "11111111-1111-4111-8111-111111111111.jpg",
      likeCount: 2,
      liked: false,
      bookmarked: false,
    }),
  );
  const cardLike = controlClass(card, "Like this recipe. 2 likes");

  assert.equal(cardLike.includes("animate-icon-bounce"), true);
  assert.equal(cardLike.includes("scale-90"), false);
});
