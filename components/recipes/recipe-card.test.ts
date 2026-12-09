import assert from "node:assert/strict";

import { mock, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("@/app/recipes/[id]/actions", () => ({
  deleteRecipeAction: async () => ({ message: "" }),
  setRecipeBookmarkAction: async () => ({ message: "" }),
  setRecipeLikeAction: async () => ({ message: "" }),
}));

const { RecipeCard } = await import("@/components/recipes/recipe-card");

test("a recipe card shows the title without cuisine, servings, or cook time", () => {
  const html = renderToStaticMarkup(
    createElement(RecipeCard, {
      id: 7,
      title: "Tomato soup",
      likeCount: 2,
      liked: false,
      bookmarked: false,
    }),
  );
  const text = html.replace(/<[^>]+>/g, "");

  assert.match(text, /Tomato soup/);
  assert.equal(text.includes("Cuisine"), false);
  assert.equal(text.includes("Servings"), false);
  assert.equal(text.includes("Cook time"), false);
  assert.equal(text.includes("servings"), false);
  assert.equal(text.includes("serving"), false);
  assert.equal(text.includes("min"), false);
});
