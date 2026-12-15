import assert from "node:assert/strict";

import { beforeEach, mock, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { materializeServer } from "@/lib/test/materialize-server";

let homeListSource = "";
let listedRecipe = {
  id: 7,
  title: "Tomato soup",
  imagePath: "11111111-1111-4111-8111-111111111111.jpg",
};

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
  loadRecipeListPage: async (scope: { source: string }) => {
    homeListSource = scope.source;

    return {
      items: [listedRecipe],
      total: 13,
    };
  },
}));

const { RecipeCard } = await import("@/components/recipes/recipe-card");
const { default: Home } = await import("@/app/page");
const { CookbookList } = await import("@/app/cookbook/page");
const { BookmarkList } = await import("@/app/bookmarks/page");

beforeEach(() => {
  homeListSource = "";
  listedRecipe = {
    id: 7,
    title: "Tomato soup",
    imagePath: "11111111-1111-4111-8111-111111111111.jpg",
  };
});

test("a recipe card uses a different address after the stored recipe image changes", () => {
  const html = renderToStaticMarkup(
    createElement(RecipeCard, {
      id: 7,
      title: "Tomato soup",
      imagePath: "22222222-2222-4222-8222-222222222222.jpg",
      likeCount: 2,
      liked: false,
      bookmarked: false,
    }),
  );

  assert.ok(
    html.includes(
      'src="/recipes/7/image?v=22222222-2222-4222-8222-222222222222.jpg"',
    ),
  );
  assert.equal(
    html.includes(
      'src="/recipes/7/image?v=11111111-1111-4111-8111-111111111111.jpg"',
    ),
    false,
  );
});

test("an unchanged recipe image keeps the same address on a recipe card", () => {
  const html = renderToStaticMarkup(
    createElement(RecipeCard, {
      id: 7,
      title: "Evening soup",
      imagePath: "11111111-1111-4111-8111-111111111111.jpg",
      likeCount: 2,
      liked: false,
      bookmarked: false,
    }),
  );

  assert.ok(
    html.includes(
      'src="/recipes/7/image?v=11111111-1111-4111-8111-111111111111.jpg"',
    ),
  );
  assert.match(html, /Evening soup/);
});

test("a recipe card addresses the saved recipe image by its stored path", () => {
  const html = renderToStaticMarkup(
    createElement(RecipeCard, {
      id: 7,
      title: "Tomato soup",
      imagePath: "11111111-1111-4111-8111-111111111111.jpg",
      likeCount: 2,
      liked: false,
      bookmarked: false,
    }),
  );

  assert.ok(
    html.includes(
      'src="/recipes/7/image?v=11111111-1111-4111-8111-111111111111.jpg"',
    ),
  );
});

test("a recipe card shows the saved recipe image", () => {
  const html = renderToStaticMarkup(
    createElement(RecipeCard, {
      id: 7,
      title: "Tomato soup",
      imagePath: "11111111-1111-4111-8111-111111111111.jpg",
      likeCount: 2,
      liked: false,
      bookmarked: false,
    }),
  );
  const imageAt = html.indexOf(
    'src="/recipes/7/image?v=11111111-1111-4111-8111-111111111111.jpg"',
  );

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
      imagePath: "11111111-1111-4111-8111-111111111111.jpg",
      likeCount: 2,
      liked: false,
      bookmarked: false,
    }),
  );
  const imageAt = html.indexOf(
    'src="/recipes/7/image?v=11111111-1111-4111-8111-111111111111.jpg"',
  );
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
      imagePath: "11111111-1111-4111-8111-111111111111.jpg",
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
  const imageAt = html.indexOf(
    'src="/recipes/7/image?v=11111111-1111-4111-8111-111111111111.jpg"',
  );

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

test("cookbook shows the saved recipe image address on recipe cards", async () => {
  homeListSource = "";
  const html = renderToStaticMarkup(
    await materializeServer(
      createElement(CookbookList, { searchParams: Promise.resolve({}) }),
    ),
  );

  assert.ok(
    html.includes(
      'src="/recipes/7/image?v=11111111-1111-4111-8111-111111111111.jpg"',
    ),
  );
  assert.equal(homeListSource, "owned");
});

const listPageHtml = async (
  page: ReturnType<typeof createElement>,
) => {
  return renderToStaticMarkup(await materializeServer(page));
};

test("home, cookbook, and bookmarks use a different address after the stored recipe image changes", async () => {
  listedRecipe.imagePath = "22222222-2222-4222-8222-222222222222.jpg";
  const pages = [
    ["home", createElement(Home, { searchParams: Promise.resolve({}) })],
    [
      "cookbook",
      createElement(CookbookList, { searchParams: Promise.resolve({}) }),
    ],
    [
      "bookmarks",
      createElement(BookmarkList, { searchParams: Promise.resolve({}) }),
    ],
  ] as const;

  for (const [name, page] of pages) {
    const html = await listPageHtml(page);

    assert.ok(
      html.includes(
        'src="/recipes/7/image?v=22222222-2222-4222-8222-222222222222.jpg"',
      ),
      name,
    );
    assert.equal(
      html.includes(
        'src="/recipes/7/image?v=11111111-1111-4111-8111-111111111111.jpg"',
      ),
      false,
      name,
    );
  }
});

test("an unchanged recipe image keeps the same address on home, cookbook, and bookmarks", async () => {
  listedRecipe.title = "Evening soup";
  const pages = [
    ["home", createElement(Home, { searchParams: Promise.resolve({}) })],
    [
      "cookbook",
      createElement(CookbookList, { searchParams: Promise.resolve({}) }),
    ],
    [
      "bookmarks",
      createElement(BookmarkList, { searchParams: Promise.resolve({}) }),
    ],
  ] as const;

  for (const [name, page] of pages) {
    const html = await listPageHtml(page);

    assert.ok(
      html.includes(
        'src="/recipes/7/image?v=11111111-1111-4111-8111-111111111111.jpg"',
      ),
      name,
    );
    assert.match(html, /Evening soup/);
  }
});

test("bookmarks shows the saved recipe image address on recipe cards", async () => {
  homeListSource = "";
  const html = renderToStaticMarkup(
    await materializeServer(
      createElement(BookmarkList, { searchParams: Promise.resolve({}) }),
    ),
  );

  assert.ok(
    html.includes(
      'src="/recipes/7/image?v=11111111-1111-4111-8111-111111111111.jpg"',
    ),
  );
  assert.equal(homeListSource, "bookmarked");
});
