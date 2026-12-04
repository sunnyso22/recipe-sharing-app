import assert from "node:assert/strict";

import { beforeEach, mock, test } from "bun:test";
import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";

const recipe = {
  id: 7,
  userId: "user_ada",
  title: "Tomato soup",
  description: "A weeknight pot.",
  servings: 4,
  cookTimeMinutes: 30,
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
  recipe.cookTimeMinutes = 30;
  recipe.ingredients = [{ id: 1, recipeId: 7, name: "Tomatoes", quantity: "4" }];
});

test("a recipe shows servings and cook time under the description", async () => {
  const html = await recipeHtml();
  const descriptionAt = html.indexOf("A weeknight pot.");
  const metadataAt = html.indexOf("4 servings · 30 min");

  assert.ok(descriptionAt >= 0);
  assert.ok(metadataAt > descriptionAt);
});

test("one serving stays singular and cook time stays in minutes past an hour", async () => {
  recipe.servings = 1;
  recipe.cookTimeMinutes = 90;

  const html = await recipeHtml();

  assert.match(html, /1 serving · 90 min/);
  assert.equal(html.includes("1 servings"), false);
  assert.equal(html.includes("1 hour"), false);
});

test("a recipe page has one full-width ingredients list", async () => {
  const html = await recipeHtml();

  assert.match(html, /<h2>Ingredients<\/h2>/);
  assert.equal(html.includes("Seasonings"), false);
  assert.equal(html.includes("seasonings"), false);
  assert.equal(html.includes("md:grid-cols-2"), false);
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

test("a one minute cook time is still shown as min", async () => {
  recipe.servings = 2;
  recipe.cookTimeMinutes = 1;

  const html = await recipeHtml();

  assert.match(html, /2 servings · 1 min/);
  assert.equal(html.includes("1 minute"), false);
});
