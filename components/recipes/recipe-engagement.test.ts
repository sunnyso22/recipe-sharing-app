import assert from "node:assert/strict";

import { mock, test } from "bun:test";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";

import { installHappyDom } from "@/lib/test/install-happy-dom";

installHappyDom();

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
  loadRecipeListPage: async () => ({
    items: [
      {
        id: 7,
        title: "Tomato soup",
        imagePath: "11111111-1111-4111-8111-111111111111.jpg",
      },
    ],
    total: 13,
  }),
}));

const { RecipeEngagement } = await import(
  "@/components/recipes/recipe-engagement"
);
const { RecipeCard } = await import("@/components/recipes/recipe-card");

const render = async (node: ReturnType<typeof createElement>) => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(node);
  });

  return {
    rerender: async (next: ReturnType<typeof createElement>) => {
      await act(async () => {
        root.render(next);
      });
    },
    unmount: async () => {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    },
  };
};

const buttonFor = (label: string) => {
  const button = document.querySelector(`button[aria-label="${label}"]`);
  assert.ok(button instanceof HTMLButtonElement, label);
  return button;
};

const icon = (button: HTMLButtonElement) => {
  const svg = button.querySelector("svg");
  assert.equal(svg?.localName, "svg", button.getAttribute("aria-label") ?? "");
  assert.ok(svg);
  return svg;
};

const press = async (label: string) => {
  const button = buttonFor(label);

  await act(async () => {
    button.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, cancelable: true }),
    );
    button.dispatchEvent(
      new PointerEvent("pointerup", { bubbles: true, cancelable: true }),
    );
    button.click();
  });
};

const assertIdle = (button: HTMLButtonElement) => {
  assert.equal(button.outerHTML.includes("scale-90"), false);
  assert.equal(icon(button).classList.contains("animate-icon-bounce"), false);
};

const assertBouncing = (button: HTMLButtonElement) => {
  assert.equal(icon(button).classList.contains("animate-icon-bounce"), true);
  assert.equal(
    button.classList.contains("active:*:[svg]:animate-icon-bounce"),
    false,
  );
};

test("like and bookmark icons bounce on the recipe page and on recipe cards", async () => {
  const pageProps = {
    recipeId: 12,
    returnPath: "/recipes/12",
    likeCount: 2,
    liked: false,
    bookmarked: false,
    showBookmark: true,
  };
  const page = await render(createElement(RecipeEngagement, pageProps));

  const like = buttonFor("Like this recipe. 2 likes");
  const bookmark = buttonFor("Bookmark this recipe");
  assertIdle(like);
  assertIdle(bookmark);

  await press("Like this recipe. 2 likes");
  assertBouncing(buttonFor("Like this recipe. 2 likes"));

  await page.rerender(
    createElement(RecipeEngagement, {
      ...pageProps,
      likeCount: 3,
      liked: true,
    }),
  );
  const liked = buttonFor("Unlike this recipe. 3 likes");
  icon(liked).classList.remove("animate-icon-bounce");
  await press("Unlike this recipe. 3 likes");
  assertBouncing(buttonFor("Unlike this recipe. 3 likes"));

  await page.rerender(
    createElement(RecipeEngagement, {
      ...pageProps,
      likeCount: 3,
      liked: true,
      bookmarked: false,
    }),
  );
  await press("Bookmark this recipe");
  assertBouncing(buttonFor("Bookmark this recipe"));

  await page.rerender(
    createElement(RecipeEngagement, {
      ...pageProps,
      likeCount: 3,
      liked: true,
      bookmarked: true,
    }),
  );
  const bookmarked = buttonFor("Remove bookmark from this recipe");
  icon(bookmarked).classList.remove("animate-icon-bounce");
  await press("Remove bookmark from this recipe");
  assertBouncing(buttonFor("Remove bookmark from this recipe"));

  await page.unmount();

  const cardProps = {
    id: 7,
    title: "Tomato soup",
    imagePath: "11111111-1111-4111-8111-111111111111.jpg",
    likeCount: 2,
    liked: false,
    bookmarked: false,
  };
  const card = await render(createElement(RecipeCard, cardProps));
  const cardLike = buttonFor("Like this recipe. 2 likes");
  assertIdle(cardLike);
  await press("Like this recipe. 2 likes");
  assertBouncing(buttonFor("Like this recipe. 2 likes"));

  await card.rerender(
    createElement(RecipeCard, {
      ...cardProps,
      likeCount: 3,
      liked: true,
    }),
  );
  const cardLiked = buttonFor("Unlike this recipe. 3 likes");
  icon(cardLiked).classList.remove("animate-icon-bounce");
  await press("Unlike this recipe. 3 likes");
  assertBouncing(buttonFor("Unlike this recipe. 3 likes"));
  await card.unmount();
});
