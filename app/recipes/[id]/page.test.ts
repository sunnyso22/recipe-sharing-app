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

let signedInUser: {
  id: string;
  email: string;
  name: string;
} | null = null;
let foundRecipe: typeof recipe | null = recipe;

mock.module("next/navigation", () => ({
  redirect: () => {
    throw new Error("NEXT_REDIRECT");
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

mock.module("@/lib/auth/session", () => ({
  getSignedInUser: async () => signedInUser,
  requireSignedInUser: async () => {
    throw new Error("signed out");
  },
}));

mock.module("@/db/queries/recipes", () => ({
  getRecipeByParam: async () => foundRecipe,
}));

const { RecipeActions, generateMetadata } = await import(
  "@/app/recipes/[id]/page"
);

const actionsHtml = async () => {
  return renderToStaticMarkup(
    await materializeServer(
      createElement(RecipeActions, {
        params: Promise.resolve({ id: "7" }),
      }),
    ),
  );
};

beforeEach(() => {
  signedInUser = null;
  foundRecipe = recipe;
});

test("Update and Delete are shown only when the signed-in viewer is the owner", async () => {
  signedInUser = {
    id: "user_ada",
    email: "ada@example.com",
    name: "Ada Lovelace",
  };

  const own = await actionsHtml();

  assert.equal(own.includes("Update"), true);
  assert.equal(own.includes("Delete"), true);
  assert.match(own, /href="\/recipes\/7\/edit"/);

  signedInUser = {
    id: "user_sunny",
    email: "sunny@example.com",
    name: "Sunny",
  };

  const other = await actionsHtml();

  assert.equal(other.includes("Update"), false);
  assert.equal(other.includes("Delete"), false);

  signedInUser = null;

  const signedOut = await actionsHtml();

  assert.equal(signedOut.includes("Update"), false);
  assert.equal(signedOut.includes("Delete"), false);
});

test("a missing recipe titles the document Page not found", async () => {
  foundRecipe = null;

  const metadata = await generateMetadata({
    params: Promise.resolve({ id: "missing" }),
    searchParams: Promise.resolve({}),
  });

  assert.equal(metadata.title, "Page not found");
});
