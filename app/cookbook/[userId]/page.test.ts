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

const sunny = {
  id: "user_sunny",
  displayName: "Sunny",
};

let owner: { id: string; displayName: string } | null = sunny;

let viewer: { id: string; email: string; name: string } | null = null;

const recipeImage = "11111111-1111-4111-8111-111111111111.jpg";

const sunnyRecipes = {
  items: [
    {
      id: 7,
      title: "Tomato soup",
      imagePath: recipeImage,
    },
  ],
  total: 13,
};

let listPage = sunnyRecipes;

mock.module("next/navigation", () => ({
  redirect: () => {
    throw new Error("NEXT_REDIRECT");
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  usePathname: () => "/cookbook/user_sunny",
  useRouter: () => ({
    push: () => undefined,
    replace: () => undefined,
    refresh: () => undefined,
  }),
  useSearchParams: () => new URLSearchParams(),
}));

mock.module("@/lib/auth/session", () => ({
  getSignedInUser: async () => viewer,
  requireSignedInUser: async () => {
    throw new Error("public cookbook must not require a session");
  },
}));

mock.module("@/db/queries/accounts", () => ({
  getCookbookOwner: async () => owner,
  getOwnerDisplayName: async () => "Unknown",
}));

mock.module("@/db/queries/engagement", () => ({
  getEngagementByRecipeIds: async (_recipeIds: number[], userId?: string) => {
    const liked = userId === "user_ada";

    return new Map([
      [
        7,
        {
          likeCount: liked ? 3 : 2,
          liked,
          bookmarked: userId === sunny.id,
        },
      ],
    ]);
  },
}));

mock.module("@/db/queries/recipes", () => ({
  loadRecipeListPage: async (scope: {
    source: string;
    query: string;
    userId?: string;
  }) => {
    if (scope.source !== "owned" || scope.userId !== sunny.id) {
      return {
        items: [
          {
            id: 9,
            title: "Other soup",
            imagePath: recipeImage,
          },
        ],
        total: 1,
      };
    }

    return listPage;
  },
}));

const { default: OwnerCookbookPage, generateMetadata } = await import(
  "@/app/cookbook/[userId]/page"
);

beforeEach(() => {
  owner = sunny;
  viewer = null;
  listPage = sunnyRecipes;
});

const pageProps = (
  userId = "user_sunny",
  search: { q?: string; page?: string } = {},
) => ({
  params: Promise.resolve({ userId }),
  searchParams: Promise.resolve(search),
});

test("a cookbook heading and tab title use the owner's display name", async () => {
  const metadata = await generateMetadata(pageProps());
  const html = renderToStaticMarkup(
    await materializeServer(createElement(OwnerCookbookPage, pageProps())),
  );

  assert.deepEqual(metadata.title, { absolute: "Sunny's cookbook" });
  assert.match(html, /<h1\b[^>]*>Sunny&#x27;s cookbook<\/h1>/);
  assert.equal(html.includes("Browse every recipe in this cookbook."), true);
  assert.equal(html.includes("Update"), false);
  assert.equal(html.includes("Delete"), false);
});

test("a cookbook lists the recipes that owner created", async () => {
  const html = renderToStaticMarkup(
    await materializeServer(createElement(OwnerCookbookPage, pageProps())),
  );

  assert.match(html, /Tomato soup/);
  assert.equal(html.includes("Other soup"), false);
});

test("a search with no matches keeps the cookbook no-match message", async () => {
  listPage = { items: [], total: 0 };

  const html = renderToStaticMarkup(
    await materializeServer(
      createElement(OwnerCookbookPage, pageProps("user_sunny", { q: "stew" })),
    ),
  );

  assert.equal(
    html.includes(
      "No recipes match “stew”. Try a different name or a word from the description.",
    ),
    true,
  );
});

test("search and pagination stay on that owner's cookbook", async () => {
  const html = renderToStaticMarkup(
    await materializeServer(createElement(OwnerCookbookPage, pageProps())),
  );

  assert.match(html, /href="\/cookbook\/user_sunny\?page=2"/);
  assert.equal(html.includes('href="/cookbook?page=2"'), false);
  assert.equal(html.includes('href="/recipes?page=2"'), false);

  const searched = renderToStaticMarkup(
    await materializeServer(
      createElement(OwnerCookbookPage, pageProps("user_sunny", { q: "stew" })),
    ),
  );

  assert.match(searched, /href="\/cookbook\/user_sunny\?q=stew&amp;page=2"/);
  assert.equal(searched.includes('href="/cookbook?'), false);
});

test("an existing user with no recipes sees an empty cookbook", async () => {
  listPage = { items: [], total: 0 };

  const html = renderToStaticMarkup(
    await materializeServer(createElement(OwnerCookbookPage, pageProps())),
  );

  assert.equal(html.includes("No recipe added yet."), true);
  assert.equal(html.includes("Add recipe"), false);
  assert.equal(
    html.includes(
      "You have not added a recipe yet. Recipes you save while signed in show up here.",
    ),
    false,
  );
});

test("Add recipe is shown only when the signed-in viewer is that owner", async () => {
  viewer = {
    id: "user_sunny",
    email: "sunny@example.com",
    name: "Sunny",
  };

  const own = renderToStaticMarkup(
    await materializeServer(createElement(OwnerCookbookPage, pageProps())),
  );

  assert.equal(own.includes('href="/recipes/new"'), true);
  assert.equal(own.includes("Add recipe"), true);

  viewer = {
    id: "user_ada",
    email: "ada@example.com",
    name: "Ada",
  };

  const other = renderToStaticMarkup(
    await materializeServer(createElement(OwnerCookbookPage, pageProps())),
  );

  assert.equal(other.includes("Add recipe"), false);
  assert.equal(other.includes('href="/recipes/new"'), false);

  viewer = null;

  const signedOut = renderToStaticMarkup(
    await materializeServer(createElement(OwnerCookbookPage, pageProps())),
  );

  assert.equal(signedOut.includes("Add recipe"), false);
  assert.equal(signedOut.includes('href="/recipes/new"'), false);
});

test("a cookbook card like is the signed-in viewer's and has no bookmark", async () => {
  viewer = {
    id: "user_ada",
    email: "ada@example.com",
    name: "Ada",
  };

  const html = renderToStaticMarkup(
    await materializeServer(createElement(OwnerCookbookPage, pageProps())),
  );

  assert.match(html, /aria-label="Unlike this recipe\. 3 likes"/);
  assert.equal(html.includes("Bookmark this recipe"), false);
  assert.equal(html.includes("Remove bookmark from this recipe"), false);

  viewer = null;

  const signedOut = renderToStaticMarkup(
    await materializeServer(createElement(OwnerCookbookPage, pageProps())),
  );

  assert.match(signedOut, /aria-label="Like this recipe\. 2 likes"/);
  assert.equal(signedOut.includes("Unlike this recipe"), false);
});

test("a user id that does not belong to a user shows Page not found when signed in and when signed out", async () => {
  owner = null;

  const metadata = await generateMetadata(pageProps("user_missing"));

  assert.equal(metadata.title, "Page not found");

  for (const signedIn of [false, true]) {
    viewer = signedIn
      ? {
          id: "user_ada",
          email: "ada@example.com",
          name: "Ada Lovelace",
        }
      : null;

    let rendered = false;

    try {
      renderToStaticMarkup(
        await materializeServer(
          createElement(OwnerCookbookPage, pageProps("user_missing")),
        ),
      );
      rendered = true;
    } catch (error) {
      assert.ok(error instanceof Error);
      assert.equal(error.message, "NEXT_NOT_FOUND");
    }

    assert.equal(rendered, false);
  }

  const { default: CookbookNotFound } = await import("@/app/not-found");
  const html = renderToStaticMarkup(createElement(CookbookNotFound));

  assert.match(html, /<h1\b[^>]*>Page not found<\/h1>/);
  assert.equal(html.includes("That page is not part of Cookery."), true);
  assert.match(html, /href="\/"/);
  assert.match(html, />\s*Back home\s*</);
  assert.equal(html.includes("Cookbook not found"), false);
  assert.equal(html.includes("Recipe not found"), false);
  assert.equal(html.includes("Unknown"), false);
});
