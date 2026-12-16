import assert from "node:assert/strict";

import { mock, test } from "bun:test";

import { installHappyDom } from "@/lib/test/install-happy-dom";

installHappyDom();

const { act, createElement } = await import("react");
const { createRoot } = await import("react-dom/client");
const { renderToStaticMarkup } = await import("react-dom/server");

const { Button, buttonVariants } = await import("@/components/ui/button");
const { Input } = await import("@/components/ui/input");
const {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} = await import("@/components/ui/dropdown-menu");
const { PaginationLink } = await import("@/components/ui/pagination");
const { Tabs, TabsList, TabsTrigger } = await import("@/components/ui/tabs");
const { Textarea } = await import("@/components/ui/textarea");
const { Toggle, toggleVariants } = await import("@/components/ui/toggle");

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
  loadRecipeListPage: async () => {
    return {
      items: [
        {
          id: 7,
          title: "Tomato soup",
          imagePath: "11111111-1111-4111-8111-111111111111.jpg",
        },
      ],
      total: 13,
    };
  },
}));

const { RecipeCard } = await import("@/components/recipes/recipe-card");

const classTokens = (className: string) => {
  return className.split(/\s+/).filter((token) => token.length > 0);
};

const renderedClassName = (html: string) => {
  return html.match(/class="([^"]*)"/)?.[1] ?? "";
};

test("enabled buttons and pagination links use a pointer cursor", () => {
  assert.ok(classTokens(buttonVariants()).includes("cursor-pointer"));
  assert.ok(
    classTokens(buttonVariants({ variant: "ghost" })).includes("cursor-pointer"),
  );

  const buttonClass = renderedClassName(
    renderToStaticMarkup(createElement(Button, null, "Save")),
  );
  assert.ok(classTokens(buttonClass).includes("cursor-pointer"));

  const pageClass = renderedClassName(
    renderToStaticMarkup(
      createElement(PaginationLink, { href: "/recipes?page=2" }, "2"),
    ),
  );
  assert.ok(classTokens(pageClass).includes("cursor-pointer"));
});

const menuClasses = async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(
      createElement(
        DropdownMenu,
        { open: true },
        createElement(DropdownMenuTrigger, null, "Open"),
        createElement(
          DropdownMenuContent,
          null,
          createElement(DropdownMenuItem, null, "Edit"),
          createElement(DropdownMenuItem, { disabled: true }, "Archive"),
          createElement(DropdownMenuCheckboxItem, null, "Show"),
          createElement(
            DropdownMenuRadioGroup,
            null,
            createElement(DropdownMenuRadioItem, { value: "a" }, "A"),
          ),
          createElement(
            DropdownMenuSub,
            null,
            createElement(DropdownMenuSubTrigger, null, "More"),
          ),
        ),
      ),
    );
  });

  const classNameFor = (slot: string) => {
    const node = document.querySelector(`[data-slot="${slot}"]`);
    assert.ok(node instanceof HTMLElement);
    return node.className;
  };

  const disabledItem = document.querySelector(
    '[data-slot="dropdown-menu-item"][data-disabled]',
  );
  assert.ok(disabledItem instanceof HTMLElement);

  const classes = {
    item: classNameFor("dropdown-menu-item"),
    disabledItem: disabledItem.className,
    checkbox: classNameFor("dropdown-menu-checkbox-item"),
    radio: classNameFor("dropdown-menu-radio-item"),
    subtrigger: classNameFor("dropdown-menu-sub-trigger"),
  };

  await act(async () => {
    root.unmount();
  });
  container.remove();
  return classes;
};

const assertMenuPointer = (className: string) => {
  const tokens = classTokens(className);
  assert.ok(tokens.includes("cursor-pointer"));
  assert.ok(tokens.includes("data-disabled:cursor-not-allowed"));
  assert.equal(tokens.includes("cursor-default"), false);
};

test("menu items use a pointer cursor", async () => {
  const classes = await menuClasses();

  assertMenuPointer(classes.item);
  assertMenuPointer(classes.disabledItem);
  assertMenuPointer(classes.checkbox);
  assertMenuPointer(classes.radio);
  assertMenuPointer(classes.subtrigger);
});

test("tabs use a pointer cursor", () => {
  const html = renderToStaticMarkup(
    createElement(
      Tabs,
      { defaultValue: "explore" },
      createElement(
        TabsList,
        null,
        createElement(TabsTrigger, { value: "explore" }, "Explore"),
        createElement(TabsTrigger, { value: "saved", disabled: true }, "Saved"),
      ),
    ),
  );
  const triggerTags =
    html.match(/<button\b[^>]*data-slot="tabs-trigger"[^>]*>/g) ?? [];

  assert.equal(triggerTags.length, 2);

  for (const tag of triggerTags) {
    const tokens = classTokens(renderedClassName(tag));
    assert.ok(tokens.includes("cursor-pointer"));
    assert.ok(tokens.includes("disabled:cursor-not-allowed"));
  }

  assert.ok(triggerTags.some((tag) => tag.includes('data-disabled=""')));
});

test("like and bookmark toggles use a pointer cursor", () => {
  const tokens = classTokens(toggleVariants());
  assert.ok(tokens.includes("cursor-pointer"));
  assert.ok(tokens.includes("disabled:cursor-not-allowed"));

  const html = renderToStaticMarkup(
    createElement(Toggle, { disabled: true }, "Like"),
  );
  const rendered = classTokens(renderedClassName(html));

  assert.match(html, /<button\b[^>]*\sdisabled=""/);
  assert.ok(rendered.includes("cursor-pointer"));
  assert.ok(rendered.includes("disabled:cursor-not-allowed"));
});

test("a recipe card uses a pointer cursor", () => {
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
  const linkAt = html.indexOf('href="/recipes/7"');
  assert.ok(linkAt >= 0);
  const tagStart = html.lastIndexOf("<a", linkAt);
  const tagEnd = html.indexOf(">", linkAt);
  const tag = html.slice(tagStart, tagEnd + 1);

  assert.ok(classTokens(renderedClassName(tag)).includes("cursor-pointer"));
});

test("text inputs and text areas keep the text cursor", () => {
  const fields = [
    renderToStaticMarkup(
      createElement(Input, { type: "text", "aria-label": "Cuisine" }),
    ),
    renderToStaticMarkup(
      createElement(Textarea, { "aria-label": "Method" }),
    ),
  ];

  for (const html of fields) {
    const tokens = classTokens(renderedClassName(html));
    assert.ok(tokens.includes("cursor-text"));
    assert.equal(tokens.includes("cursor-pointer"), false);
  }
});

test("a disabled button does not use a pointer cursor", () => {
  const html = renderToStaticMarkup(
    createElement(Button, { disabled: true }, "Save"),
  );
  const buttonClass = renderedClassName(html);

  assert.match(html, /<button\b[^>]*\sdisabled=""/);
  assert.ok(classTokens(buttonClass).includes("disabled:cursor-not-allowed"));
});
