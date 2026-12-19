import assert from "node:assert/strict";

import { beforeEach, mock, test } from "bun:test";
import { createElement } from "react";
import {
  renderToReadableStream,
  renderToStaticMarkup,
} from "react-dom/server";

import { materializeServer } from "@/lib/test/materialize-server";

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

mock.module("@/app/recipes/[id]/actions", () => ({
  deleteRecipeAction: async () => ({ message: "" }),
  setRecipeBookmarkAction: async () => ({ message: "" }),
  setRecipeLikeAction: async () => ({ message: "" }),
}));

let signedInUser: {
  id: string;
  email: string;
  name: string;
} | null = null;

mock.module("@/lib/auth/session", () => ({
  getSignedInUser: async () => signedInUser,
  requireSignedInUser: async () => {
    throw new Error("signed out");
  },
}));

mock.module("@/db/queries/accounts", () => ({
  getOwnerDisplayName: async () => "Ada Lovelace",
}));

mock.module("@/db/queries/engagement", () => ({
  getRecipeEngagement: async () => ({
    likeCount: 0,
    liked: false,
    bookmarked: false,
  }),
}));

let foundRecipe: typeof recipe | null = recipe;
let redirectedTo = "";

mock.module("next/navigation", () => ({
  redirect: (url: string) => {
    redirectedTo = url;
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

mock.module("@/db/queries/recipes", () => ({
  getRecipeByParam: async () => foundRecipe,
}));

const { RecipeDetail, RecipeDetailSkeleton } = await import(
  "@/components/recipes/recipe-detail"
);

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

const overviewHtml = (html: string) => {
  const descriptionAt = html.indexOf("A weeknight pot.");
  const overviewAt = html.indexOf("<h2>Overview</h2>");
  const ingredientsAt = html.indexOf("<h2>Ingredients</h2>");

  assert.ok(descriptionAt >= 0);
  assert.ok(overviewAt > descriptionAt);
  assert.ok(ingredientsAt > overviewAt);

  return html.slice(overviewAt, ingredientsAt);
};

const rowValue = (overview: string, label: string, nextLabel?: string) => {
  const labelAt = overview.indexOf(label);
  const nextAt = nextLabel ? overview.indexOf(nextLabel) : overview.length;

  assert.ok(labelAt >= 0);
  assert.ok(nextAt > labelAt);

  return overview.slice(labelAt, nextAt);
};

beforeEach(() => {
  signedInUser = null;
  foundRecipe = recipe;
  redirectedTo = "";
  recipe.cuisine = "Italian";
  recipe.servings = 4;
  recipe.cookTime = "30 mins";
  recipe.imagePath = "11111111-1111-4111-8111-111111111111.jpg";
  recipe.updatedAt = new Date("2026-01-02T00:00:00Z");
  recipe.title = "Tomato soup";
  recipe.ingredients = [{ id: 1, recipeId: 7, name: "Tomatoes", quantity: "4" }];
});

test("a recipe page addresses the saved recipe image by its stored path", async () => {
  const html = await recipeHtml();

  assert.ok(
    html.includes(
      'src="/recipes/7/image?path=11111111-1111-4111-8111-111111111111.jpg"',
    ),
  );
});

test("an unchanged recipe image keeps the same address on the recipe page", async () => {
  recipe.title = "Evening soup";
  recipe.updatedAt = new Date("2026-06-01T00:00:00Z");

  const html = await recipeHtml();

  assert.ok(
    html.includes(
      'src="/recipes/7/image?path=11111111-1111-4111-8111-111111111111.jpg"',
    ),
  );
  assert.match(html, /Evening soup/);
});

test("a recipe page uses a different address after the stored recipe image changes", async () => {
  recipe.imagePath = "22222222-2222-4222-8222-222222222222.jpg";

  const html = await recipeHtml();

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

test("a recipe page shows the saved recipe image cropped to the 3:2 frame", async () => {
  const html = await recipeHtml();
  const imageAt = html.indexOf(
    'src="/recipes/7/image?path=11111111-1111-4111-8111-111111111111.jpg"',
  );
  assert.ok(imageAt >= 0);
  const tagStart = html.lastIndexOf("<img", imageAt);
  const tagEnd = html.indexOf(">", imageAt);
  const tag = html.slice(tagStart, tagEnd + 1);
  const frameStart = html.lastIndexOf("<div", imageAt);

  assert.match(tag, /alt="Tomato soup"/);
  assert.match(tag, /object-cover/);
  assert.match(html.slice(frameStart, tagEnd), /aspect-3\/2/);
  assert.match(html.slice(frameStart, tagEnd), /overflow-hidden/);
  assert.equal(html.includes("recipe-placeholder"), false);
  assert.equal(html.includes("Crop"), false);
});

const ownerCookbookLink = (html: string) => {
  const links = [
    ...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>[\s\S]*?<\/a>/g),
  ]
    .map((match) => ({ href: match[1], html: match[0] }))
    .filter((link) => link.html.includes("Ada Lovelace"));

  assert.equal(links.length, 1);

  const avatar = links[0].html.match(
    /<span\b[^>]*data-slot="avatar"[^>]*>[\s\S]*?<\/span>\s*<\/span>/,
  );
  assert.ok(avatar);
  assert.match(avatar[0], /aria-hidden="true"/);
  assert.match(avatar[0], />AL</);
  assert.equal(avatar[0].includes("Ada Lovelace"), false);

  return links[0].href;
};

test("the owner's display name and initials open that owner's cookbook", async () => {
  const html = await recipeHtml();

  assert.equal(ownerCookbookLink(html), "/cookbook/user_ada");
});

test("the owner's display name and initials open that cookbook when the viewer is the owner", async () => {
  signedInUser = {
    id: "user_ada",
    email: "ada@example.com",
    name: "Ada Lovelace",
  };

  const html = await recipeHtml();

  assert.equal(ownerCookbookLink(html), "/cookbook/user_ada");
});

test("a recipe shows cuisine, servings, and cook time in an overview card", async () => {
  const html = await recipeHtml();

  assert.match(html, /Tomato soup/);
  assert.match(html, /Ada Lovelace/);
  assert.match(html, /Like this recipe/);
  assert.equal(html.includes("4 servings · 30 mins"), false);
  assert.match(html, /text-2xl[^>]*>\s*<h2>Overview<\/h2>/);
  assert.match(html, /text-2xl[^>]*>\s*<h2>Ingredients<\/h2>/);

  const overview = overviewHtml(html);

  assert.match(rowValue(overview, "Cuisine", "Servings"), /Italian/);
  assert.match(rowValue(overview, "Servings", "Cook time"), />4</);
  assert.equal(
    rowValue(overview, "Servings", "Cook time").includes("serving"),
    false,
  );
  assert.match(rowValue(overview, "Cook time"), /30 mins/);
  assert.equal(overview.includes("30 mins min"), false);
});

test("one serving is the number only and an hour stays as written", async () => {
  recipe.servings = 1;
  recipe.cookTime = "1 hour";

  const html = await recipeHtml();
  const overview = overviewHtml(html);
  const servings = rowValue(overview, "Servings", "Cook time");

  assert.match(servings, />1</);
  assert.equal(servings.includes("serving"), false);
  assert.match(rowValue(overview, "Cook time"), /1 hour/);
  assert.equal(html.includes("1 serving"), false);
  assert.equal(html.includes("1 servings"), false);
  assert.equal(html.includes("1 hour min"), false);
});

test("a recipe page has one ingredients list and no seasonings", async () => {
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

test("a written cook time is shown exactly as stored", async () => {
  recipe.servings = 2;
  recipe.cookTime = "1 hours 30 mins";

  const html = await recipeHtml();
  const overview = overviewHtml(html);

  assert.match(rowValue(overview, "Servings", "Cook time"), />2</);
  assert.equal(
    rowValue(overview, "Servings", "Cook time").includes("serving"),
    false,
  );
  assert.match(rowValue(overview, "Cook time"), /1 hours 30 mins/);
  assert.equal(html.includes("2 servings"), false);
  assert.equal(html.includes("1 hours 30 mins min"), false);
});

const elementWithClass = (html: string, classSnippet: string) => {
  const classAt = html.indexOf(classSnippet);
  assert.ok(classAt >= 0);
  const tagStart = html.lastIndexOf("<div", classAt);
  assert.ok(tagStart >= 0);

  let depth = 0;

  for (const match of html.matchAll(/<\/?div\b[^>]*>/g)) {
    if (match.index < tagStart) {
      continue;
    }

    if (match[0].startsWith("</")) {
      depth -= 1;
      if (depth === 0) {
        return html.slice(tagStart, match.index + match[0].length);
      }
    } else {
      depth += 1;
    }
  }

  assert.fail(`unclosed element for ${classSnippet}`);
};

test("overview is one third beside ingredients, then instructions", async () => {
  const html = await recipeHtml();
  const grid = elementWithClass(html, "lg:grid-cols-[1fr_2fr]");
  const overviewAt = grid.indexOf("<h2>Overview</h2>");
  const ingredientsAt = grid.indexOf("<h2>Ingredients</h2>");
  const instructionsAt = html.indexOf("<h2>Instructions</h2>");

  assert.ok(overviewAt >= 0);
  assert.ok(ingredientsAt > overviewAt);
  assert.equal(grid.includes("<h2>Instructions</h2>"), false);
  assert.ok(instructionsAt > html.indexOf("lg:grid-cols-[1fr_2fr]"));
});

test("overview rows put the label on the left and the value on the right", async () => {
  const html = await recipeHtml();
  const overview = overviewHtml(html);
  const rows = [
    ...overview.matchAll(
      /class="[^"]*justify-between[^"]*"[\s\S]*?<\/(?:li|div)>/g,
    ),
  ].map((match) => match[0]);
  const row = (label: string, value: string) => {
    const found = rows.find(
      (item) => item.includes(`>${label}<`) && item.includes(`>${value}<`),
    );

    assert.ok(found);
    assert.ok(found.indexOf(`>${label}<`) < found.indexOf(`>${value}<`));
  };

  row("Cuisine", "Italian");
  row("Servings", "4");
  row("Cook time", "30 mins");
  assert.ok(overview.indexOf(">Cuisine<") < overview.indexOf(">Servings<"));
  assert.ok(overview.indexOf(">Servings<") < overview.indexOf(">Cook time<"));
});

test("the loading recipe page keeps overview beside ingredients, then instructions", () => {
  const html = renderToStaticMarkup(createElement(RecipeDetailSkeleton));
  const heroAt = html.indexOf("lg:grid-cols-[1.15fr_0.85fr]");
  const gridAt = html.indexOf("lg:grid-cols-[1fr_2fr]");
  const grid = elementWithClass(html, "lg:grid-cols-[1fr_2fr]");
  const gridStart = html.indexOf(grid);
  const afterGrid = html.slice(gridStart + grid.length);

  assert.ok(heroAt >= 0);
  assert.ok(gridAt > heroAt);
  assert.equal((grid.match(/animate-pulse/g) ?? []).length, 2);
  assert.match(afterGrid, /animate-pulse/);
  assert.equal(afterGrid.includes("lg:grid-cols-[1fr_2fr]"), false);
});

test("a missing recipe shows Page not found when signed in and when signed out", async () => {
  foundRecipe = null;

  for (const signedIn of [false, true]) {
    signedInUser = signedIn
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
          createElement(RecipeDetail, {
            params: Promise.resolve({ id: "missing" }),
            searchParams: Promise.resolve({}),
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

  const { default: RecipeNotFound, metadata } = await import("@/app/not-found");
  const html = renderToStaticMarkup(createElement(RecipeNotFound));

  assert.equal(metadata.title, "Page not found");
  assert.match(html, /<h1\b[^>]*>Page not found<\/h1>/);
  assert.equal(html.includes("That page is not part of Cookery."), true);
  assert.match(html, /href="\/"/);
  assert.match(html, />\s*Back home\s*</);
  assert.equal(html.includes("Recipe not found"), false);
  assert.equal(html.includes("Cookbook not found"), false);
});
