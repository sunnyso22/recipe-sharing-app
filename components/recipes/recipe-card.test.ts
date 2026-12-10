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

test("a recipe card shows the saved recipe image", () => {
  const html = renderToStaticMarkup(
    createElement(RecipeCard, {
      id: 7,
      title: "Tomato soup",
      likeCount: 2,
      liked: false,
      bookmarked: false,
    }),
  );
  const imageAt = html.indexOf('src="/recipes/7/image"');

  assert.ok(imageAt >= 0);
  const tagStart = html.lastIndexOf("<img", imageAt);
  const tagEnd = html.indexOf(">", imageAt);
  const tag = html.slice(tagStart, tagEnd + 1);

  assert.match(tag, /alt="Tomato soup"/);
  assert.equal(html.includes("recipe-placeholder"), false);
});

test("a recipe card image fills the 3:2 frame", () => {
  const html = renderToStaticMarkup(
    createElement(RecipeCard, {
      id: 7,
      title: "Tomato soup",
      likeCount: 2,
      liked: false,
      bookmarked: false,
    }),
  );
  const imageAt = html.indexOf('src="/recipes/7/image"');
  const tagStart = html.lastIndexOf("<img", imageAt);
  const tagEnd = html.indexOf(">", imageAt);
  const tag = html.slice(tagStart, tagEnd + 1);
  const frameStart = html.lastIndexOf("<div", imageAt);
  const frame = html.slice(frameStart, tagEnd);

  assert.match(tag, /object-cover/);
  assert.match(frame, /aspect-3\/2/);
  assert.match(frame, /overflow-hidden/);
  assert.equal(html.includes("Crop"), false);
});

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
