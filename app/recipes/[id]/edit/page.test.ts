import assert from "node:assert/strict";

import { beforeEach, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

const recipe = {
  id: 7,
  userId: "user_ada",
  title: "Tomato soup",
  description: "A weeknight pot.",
  cuisine: "Italian",
  servings: 4,
  cookTime: "30 mins",
  imagePath: "11111111-1111-4111-8111-111111111111.jpg",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-02T00:00:00Z"),
  ingredients: [{ id: 1, recipeId: 7, name: "Tomatoes", quantity: "4" }],
  instructions: [
    { id: 3, recipeId: 7, stepNumber: 1, description: "Simmer until thick." },
  ],
};

mock.module("@/lib/auth/session", () => ({
  getSignedInUser: async () => ({
    id: "user_ada",
    email: "ada@example.com",
    name: "Ada",
  }),
  requireSignedInUser: async () => ({
    id: "user_ada",
    email: "ada@example.com",
    name: "Ada",
  }),
}));

mock.module("@/db/queries/recipes", () => ({
  getRecipeByParam: async () => recipe,
  getRecipe: async () => recipe,
  createRecipe: async () => 7,
  updateRecipe: async () => 7,
  deleteRecipe: async () => null,
  loadRecipeListPage: async () => ({ items: [], total: 0 }),
}));

mock.module("@/app/recipes/new/actions", () => ({
  createRecipeAction: async () => ({ message: "" }),
}));

const { EditRecipeForm } = await import("@/app/recipes/[id]/edit/page");

beforeEach(() => {
  recipe.title = "Tomato soup";
  recipe.imagePath = "11111111-1111-4111-8111-111111111111.jpg";
  recipe.updatedAt = new Date("2026-01-02T00:00:00Z");
});

const inputValue = (html: string, id: string) => {
  const input = html.match(new RegExp(`<input\\b(?=[^>]*\\bid="${id}")[^>]*>`));
  assert.ok(input, id);
  const value = input[0].match(/\bvalue="([^"]*)"/);
  assert.ok(value, id);
  return value[1];
};

test("editing a recipe uses a different address after the stored recipe image changes", async () => {
  recipe.imagePath = "22222222-2222-4222-8222-222222222222.jpg";

  const form = await EditRecipeForm({
    params: Promise.resolve({ id: "7" }),
    searchParams: Promise.resolve({}),
  });
  const html = renderToStaticMarkup(form);

  assert.ok(
    html.includes(
      'src="/recipes/7/image?path=22222222-2222-4222-8222-222222222222.jpg"',
    ),
  );
  assert.equal(
    html.includes(
      'src="/recipes/7/image?path=11111111-1111-4111-8111-111111111111.jpg"',
    ),
    false,
  );
});

test("an unchanged recipe image keeps the same address on the edit preview", async () => {
  recipe.title = "Evening soup";
  recipe.updatedAt = new Date("2026-06-01T00:00:00Z");

  const form = await EditRecipeForm({
    params: Promise.resolve({ id: "7" }),
    searchParams: Promise.resolve({}),
  });
  const html = renderToStaticMarkup(form);

  assert.ok(
    html.includes(
      'src="/recipes/7/image?path=11111111-1111-4111-8111-111111111111.jpg"',
    ),
  );
  assert.equal(inputValue(html, "title"), "Evening soup");
});

test("editing a recipe addresses the saved recipe image by its stored path", async () => {
  const form = await EditRecipeForm({
    params: Promise.resolve({ id: "7" }),
    searchParams: Promise.resolve({}),
  });
  const html = renderToStaticMarkup(form);

  assert.ok(
    html.includes(
      'src="/recipes/7/image?path=11111111-1111-4111-8111-111111111111.jpg"',
    ),
  );
});

test("editing a recipe shows its saved cuisine, servings, cook time, and recipe image", async () => {
  const form = await EditRecipeForm({
    params: Promise.resolve({ id: "7" }),
    searchParams: Promise.resolve({}),
  });
  const html = renderToStaticMarkup(form);

  assert.equal(inputValue(html, "cuisine"), "Italian");
  assert.equal(inputValue(html, "servings"), "4");
  assert.equal(inputValue(html, "cookTime"), "30 mins");

  const imageAt = html.indexOf(
    'src="/recipes/7/image?path=11111111-1111-4111-8111-111111111111.jpg"',
  );
  assert.ok(imageAt >= 0);
  const tagStart = html.lastIndexOf("<img", imageAt);
  const tagEnd = html.indexOf(">", imageAt);
  const tag = html.slice(tagStart, tagEnd + 1);
  const frameStart = html.lastIndexOf("<button", imageAt);

  assert.match(tag, /alt="Tomato soup"/);
  assert.match(tag, /object-cover/);
  assert.match(html.slice(frameStart, tagEnd), /aspect-3\/2/);
  assert.match(html.slice(frameStart, tagEnd), /overflow-hidden/);
  assert.match(html, /aria-label="Upload a recipe image"/);
  assert.equal(html.includes(">Upload a recipe image<"), false);
  assert.equal(html.includes("recipe-placeholder"), false);
});
