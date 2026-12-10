import assert from "node:assert/strict";

import { mock, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { materializeServer } from "@/lib/test/materialize-server";

let homeListSource = "";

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
}));

mock.module("@/lib/auth/session", () => ({
  getSignedInUser: async () => null,
  requireSignedInUser: async () => {
    throw new Error("signed out");
  },
}));

mock.module("@/db/queries/engagement", () => ({
  getEngagementByRecipeIds: async () =>
    new Map([[7, { likeCount: 2, liked: false, bookmarked: false }]]),
}));

mock.module("@/db/queries/recipes", () => ({
  loadRecipeListPage: async (scope: { source: string }) => {
    homeListSource = scope.source;

    return {
      items: [{ id: 7, title: "Tomato soup" }],
      total: 13,
    };
  },
}));

const { RecipeCard } = await import("@/components/recipes/recipe-card");
const { default: Home } = await import("@/app/page");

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

test("home shows saved recipe images on recipe cards and keeps later pages on home", async () => {
  homeListSource = "";
  const html = renderToStaticMarkup(
    await materializeServer(
      createElement(Home, { searchParams: Promise.resolve({}) }),
    ),
  );
  const tonightAt = html.indexOf("Tonight");
  const highlightsAt = html.indexOf('id="highlights"');
  const imageAt = html.indexOf('src="/recipes/7/image"');

  assert.ok(tonightAt >= 0);
  assert.ok(highlightsAt > tonightAt);
  assert.ok(imageAt > tonightAt);
  assert.ok(imageAt < highlightsAt);
  assert.match(html.slice(0, tonightAt), /recipe-placeholder\.jpg/);
  assert.match(
    html.slice(0, tonightAt),
    /A plated dish from the Cookery collection/,
  );
  assert.equal(
    html.slice(tonightAt, highlightsAt).includes("recipe-placeholder"),
    false,
  );

  const tagStart = html.lastIndexOf("<img", imageAt);
  const tagEnd = html.indexOf(">", imageAt);
  const tag = html.slice(tagStart, tagEnd + 1);
  const frameStart = html.lastIndexOf("<div", imageAt);

  assert.match(tag, /alt="Tomato soup"/);
  assert.match(tag, /object-cover/);
  assert.match(html.slice(frameStart, tagEnd), /aspect-3\/2/);
  assert.match(html.slice(frameStart, tagEnd), /overflow-hidden/);
  assert.match(html.slice(tonightAt, imageAt), /max-w-6xl/);
  assert.match(html.slice(tonightAt, imageAt), /px-6/);
  assert.match(html.slice(imageAt, highlightsAt), /href="\/\?page=2"/);
  assert.equal(html.slice(imageAt, highlightsAt).includes("/recipes?page=2"), false);
  assert.equal(homeListSource, "all");
});
