import assert from "node:assert/strict";

import { beforeEach, mock, test } from "bun:test";
import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";

const recipe = {
  id: 7,
  userId: "user_ada",
  title: "Tomato soup",
  description: "A weeknight pot.",
  cuisine: "Italian",
  servings: 4,
  cookTime: "30 mins",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-02T00:00:00Z"),
  ingredients: [{ id: 1, recipeId: 7, name: "Tomatoes", quantity: "4" }],
  instructions: [
    { id: 3, recipeId: 7, stepNumber: 1, description: "Simmer until thick." },
  ],
};

mock.module("@/app/recipes/[id]/actions", () => ({
  deleteRecipeAction: async () => ({ message: "" }),
  setRecipeBookmarkAction: async () => ({ message: "" }),
  setRecipeLikeAction: async () => ({ message: "" }),
}));

mock.module("@/lib/auth/session", () => ({
  getSignedInUser: async () => null,
  requireSignedInUser: async () => {
    throw new Error("signed out");
  },
}));

mock.module("@/db/queries/accounts", () => ({
  getRecipeAuthorName: async () => "Ada Lovelace",
}));

mock.module("@/db/queries/engagement", () => ({
  getRecipeEngagement: async () => ({
    likeCount: 0,
    liked: false,
    bookmarked: false,
  }),
}));

mock.module("@/db/queries/recipes", () => ({
  getRecipeByParam: async () => recipe,
}));

const { RecipeDetail } = await import("@/components/recipes/recipe-detail");

const recipeHtml = async () => {
  const stream = await renderToReadableStream(
    createElement(RecipeDetail, {
      params: Promise.resolve({ id: "7" }),
      searchParams: Promise.resolve({}),
    }),
  );
  await stream.allReady;
  return new Response(stream).text();
};

beforeEach(() => {
  recipe.servings = 4;
  recipe.cookTime = "30 mins";
  recipe.ingredients = [{ id: 1, recipeId: 7, name: "Tomatoes", quantity: "4" }];
});

test("a recipe shows the stored cook time under the description", async () => {
  const html = await recipeHtml();
  const descriptionAt = html.indexOf("A weeknight pot.");
  const metadataAt = html.indexOf("4 servings · 30 mins");

  assert.ok(descriptionAt >= 0);
  assert.ok(metadataAt > descriptionAt);
  assert.equal(html.includes("30 mins min"), false);
});

test("one serving stays singular and an hour stays as written", async () => {
  recipe.servings = 1;
  recipe.cookTime = "1 hour";

  const html = await recipeHtml();

  assert.match(html, /1 serving · 1 hour/);
  assert.equal(html.includes("1 servings"), false);
  assert.equal(html.includes("1 hour min"), false);
});

test("a recipe page has one full-width ingredients list", async () => {
  const html = await recipeHtml();

  assert.match(html, /<h2>Ingredients<\/h2>/);
  assert.equal(html.includes("Seasonings"), false);
  assert.equal(html.includes("seasonings"), false);
  assert.match(html, /Tomatoes/);
  assert.match(html, />4</);
});

test("a recipe with no ingredients says none are listed", async () => {
  recipe.ingredients = [];

  const html = await recipeHtml();

  assert.match(html, /No ingredients listed\./);
  assert.equal(html.includes("Seasonings"), false);
  assert.equal(html.includes("No seasonings listed."), false);
});

test("a written cook time is shown without adding min", async () => {
  recipe.servings = 2;
  recipe.cookTime = "1 hours 30 mins";

  const html = await recipeHtml();

  assert.match(html, /2 servings · 1 hours 30 mins/);
  assert.equal(html.includes("1 hours 30 mins min"), false);
});
