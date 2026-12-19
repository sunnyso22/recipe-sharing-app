import assert from "node:assert/strict";

import { beforeEach, describe, mock, test } from "bun:test";
import {
  act,
  cloneElement,
  createElement,
  Fragment,
  isValidElement,
  type ReactNode,
} from "react";
import { createRoot, type Root } from "react-dom/client";

import { chooseRecipeImageFile } from "@/lib/test/choose-recipe-image";
import { installHappyDom } from "@/lib/test/install-happy-dom";

const dom = installHappyDom();
const globalRecord = globalThis as Record<string, unknown>;
// React builds a native form payload with the global FormData. Node's FormData
// does not read Happy DOM controls, so a delete or sign-out action would see blanks.
globalRecord.FormData = dom.FormData;

const recipe = {
  id: 12,
  userId: "user_ada",
  title: "Tomato soup",
  description: "A weeknight pot.",
  cuisine: "Italian",
  servings: 4,
  cookTime: "30 mins",
  imagePath: "11111111-1111-4111-8111-111111111111.jpg",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-02T00:00:00Z"),
  ingredients: [{ id: 1, recipeId: 12, name: "Tomatoes", quantity: "4" }],
  instructions: [
    { id: 3, recipeId: 12, stepNumber: 1, description: "Simmer until thick." },
  ],
};

const storageUrl = "https://storage.example.test";
const storageSecret = "test-secret-key";
process.env.SUPABASE_URL = storageUrl;
process.env.SUPABASE_SECRET_KEY = storageSecret;

const keptImages = new Map<string, { type: string; size: number }>();
const uploadedPaths: string[] = [];
const removeAttempts: string[] = [];
const failRemovePaths = new Set<string>();
let storageDeleteStatus = 200;

const originalFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);

  if (!url.startsWith(`${storageUrl}/storage/v1/object/recipe-images`)) {
    return originalFetch(input, init);
  }

  const headers = new Headers(init?.headers);

  if (
    headers.get("Authorization") !== `Bearer ${storageSecret}` ||
    headers.get("apikey") !== storageSecret
  ) {
    return new Response(null, { status: 401 });
  }

  if (init?.method === "POST") {
    const path = decodeURIComponent(url.slice(url.lastIndexOf("/") + 1));
    const body = init.body;
    keptImages.set(path, {
      type: headers.get("Content-Type") ?? "",
      size: body instanceof Blob ? body.size : 0,
    });
    uploadedPaths.push(path);
    return new Response(null, { status: 200 });
  }

  if (init?.method === "DELETE") {
    const payload = JSON.parse(String(init.body)) as { prefixes?: string[] };
    const prefixes = payload.prefixes ?? [];
    removeAttempts.push(...prefixes);

    for (const path of prefixes) {
      recipeSaveEvents.push(`remove:${path}`);
    }
    const failed = prefixes.some((path) => failRemovePaths.has(path));

    if (
      failed ||
      (storageDeleteStatus !== 200 && storageDeleteStatus !== 404)
    ) {
      return new Response(null, {
        status: storageDeleteStatus === 200 ? 500 : storageDeleteStatus,
      });
    }

    if (storageDeleteStatus === 404) {
      return new Response(null, { status: 404 });
    }

    for (const path of prefixes) {
      keptImages.delete(path);
    }

    return new Response(null, { status: 200 });
  }

  return new Response(null, { status: 404 });
};

let redirectedTo = "";
let createRecipeResult: number | "throw" = 12;
let createdRecipe: { imagePath?: string } | null = null;
let updateRecipeResult: number | "throw" | null = 12;
let updatedImagePaths: (string | undefined)[] = [];
let deleteRecipeResult: { id: number } | null | "throw" = { id: 12 };
let deleteRecipeCalls = 0;
let recipeVisible = true;
const recipeSaveEvents: string[] = [];
let signedIn = true;
let bookmarked = false;
let liked = false;
let bookmarkResult: boolean | "throw" = true;
let likeResult: boolean | "throw" = true;

const queuedCookies: { name: string; value: string }[] = [];

const isHookError = (error: unknown) => {
  return (
    error instanceof Error &&
    /Invalid hook call|resolveDispatcher|dispatcher is null|Cannot read properties of null|null is not an object/.test(
      error.message,
    )
  );
};

const withKey = (node: ReactNode, key: string | null) => {
  if (key == null || !isValidElement(node) || node.key === key) {
    return node;
  }

  return cloneElement(node, { key });
};

const materialize = async (node: ReactNode): Promise<ReactNode> => {
  if (
    node == null ||
    typeof node === "boolean" ||
    typeof node === "string" ||
    typeof node === "number" ||
    typeof node === "function"
  ) {
    return node;
  }

  if (Array.isArray(node)) {
    const children: ReactNode[] = [];

    for (let index = 0; index < node.length; index += 1) {
      const next = await materialize(node[index]);
      // Bun's JSX transform does not key static children. Re-assembling the
      // tree for the client makes React treat them as a list, so give them
      // the same positional keys the Next compiler would have added.
      const key = isValidElement(next) ? (next.key ?? `.${index}`) : null;
      children.push(withKey(next, key));
    }

    return children;
  }

  if (
    typeof node === "object" &&
    node !== null &&
    "then" in node &&
    typeof node.then === "function"
  ) {
    return materialize(await node);
  }

  if (!isValidElement(node)) {
    return node;
  }

  const props = node.props as { children?: ReactNode };
  const type = node.type;

  if (typeof type === "function") {
    let rendered: ReactNode;
    const reportError = console.error;
    console.error = (...args: unknown[]) => {
      const message = args.map(String).join(" ");

      if (message.includes("Invalid hook call")) {
        return;
      }

      reportError(...args);
    };

    try {
      rendered = (type as (props: unknown) => ReactNode)(props);
    } catch (error) {
      if (!isHookError(error)) {
        throw error;
      }

      return cloneElement(node, undefined, await materialize(props.children));
    } finally {
      console.error = reportError;
    }

    if (
      rendered &&
      typeof rendered === "object" &&
      "then" in rendered &&
      typeof rendered.then === "function"
    ) {
      rendered = await rendered;
    }

    return materialize(rendered);
  }

  return cloneElement(node, undefined, await materialize(props.children));
};

mock.module("next/navigation", () => ({
  redirect: (url: string) => {
    redirectedTo = url;
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  usePathname: () => "/recipes/12",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({
    push: () => undefined,
    replace: () => undefined,
    refresh: () => undefined,
  }),
}));

mock.module("next/cache", () => ({
  io: async () => undefined,
  revalidatePath: () => undefined,
}));

mock.module("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const found = queuedCookies.find((cookie) => cookie.name === name);
      return found ? { name: found.name, value: found.value } : undefined;
    },
    getAll: () => queuedCookies.map((cookie) => ({ ...cookie })),
    has: (name: string) => queuedCookies.some((cookie) => cookie.name === name),
    set: (
      nameOrCookie: string | { name: string; value: string },
      value?: string,
    ) => {
      const name =
        typeof nameOrCookie === "string" ? nameOrCookie : nameOrCookie.name;
      const cookieValue =
        typeof nameOrCookie === "string" ? (value ?? "") : nameOrCookie.value;
      queuedCookies.push({ name, value: cookieValue });
      document.cookie = `${name}=${encodeURIComponent(cookieValue)}; path=/`;
    },
    delete: (name: string) => {
      for (let index = queuedCookies.length - 1; index >= 0; index -= 1) {
        if (queuedCookies[index]?.name === name) {
          queuedCookies.splice(index, 1);
        }
      }
      document.cookie = `${name}=; path=/; max-age=0`;
    },
  }),
  headers: async () => new Headers(),
}));

mock.module("@/lib/auth/auth", () => ({
  auth: {
    api: {
      getSession: async () => {
        if (!signedIn) {
          return null;
        }

        return {
          user: {
            id: "user_ada",
            email: "ada@example.com",
            emailVerified: true,
            name: "Ada Lovelace",
          },
        };
      },
      signOut: async () => undefined,
    },
  },
}));

mock.module("@/db/queries/recipes", () => ({
  createRecipe: async (_userId: string, recipe: { imagePath?: string }) => {
    createdRecipe = recipe;

    if (createRecipeResult === "throw") {
      throw new Error("database unavailable");
    }

    return createRecipeResult;
  },
  updateRecipe: async (
    _recipeId: number,
    _actorId: string,
    next: { imagePath?: string } = {},
  ) => {
    updatedImagePaths.push(next.imagePath);

    if (updateRecipeResult === "throw") {
      throw new Error("database unavailable");
    }

    return updateRecipeResult;
  },
  deleteRecipe: async () => {
    deleteRecipeCalls += 1;
    recipeSaveEvents.push("delete-row");

    if (deleteRecipeResult === "throw") {
      throw new Error("database unavailable");
    }

    return deleteRecipeResult;
  },
  getRecipeByParam: async () => (recipeVisible ? recipe : null),
  listRecipeImagePaths: async () => [],
  loadRecipeListPage: async () => ({ items: [], total: 0 }),
}));

mock.module("@/db/queries/accounts", () => ({
  getOwnerDisplayName: async () => "Ada Lovelace",
  getCookbookOwner: async () => ({
    id: "user_ada",
    displayName: "Ada Lovelace",
  }),
}));

mock.module("@/db/queries/engagement", () => ({
  getRecipeEngagement: async () => ({
    likeCount: 2,
    liked,
    bookmarked,
  }),
  getEngagementByRecipeIds: async () => new Map(),
  setRecipeBookmark: async () => {
    if (bookmarkResult === "throw") {
      throw new Error("database unavailable");
    }

    return bookmarkResult;
  },
  setRecipeLike: async () => {
    if (likeResult === "throw") {
      throw new Error("database unavailable");
    }

    return likeResult;
  },
}));

const { default: NewRecipePage } = await import("@/app/recipes/new/page");
const { default: EditRecipePage } = await import("@/app/recipes/[id]/edit/page");
const { default: RecipePage } = await import("@/app/recipes/[id]/page");
const { default: OwnerCookbookPage } = await import(
  "@/app/cookbook/[userId]/page"
);
const { default: SettingsPage } = await import("@/app/settings/page");
const { default: HomePage } = await import("@/app/page");
const { AppToaster } = await import("@/components/app-toaster");
const { DeleteRecipeButton } = await import(
  "@/components/recipes/delete-recipe-button"
);
const { RecipeEngagement } = await import(
  "@/components/recipes/recipe-engagement"
);
const { SiteHeader } = await import("@/components/site-header");
const { ThemeProvider } = await import("@/components/theme-provider");
const { toast } = await import("sonner");

let root: Root | null = null;

const clearMountedPage = async () => {
  if (root) {
    await act(async () => {
      root?.unmount();
    });
    root = null;
  }

  document.body.replaceChildren();
};

const renderNode = async (node: ReactNode) => {
  await clearMountedPage();
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);

  await act(async () => {
    root?.render(
      createElement(Fragment, null, createElement(AppToaster), node),
    );
  });
};

const renderPage = async (
  Page: (props: Record<string, unknown>) => ReactNode,
  props: Record<string, unknown>,
) => {
  await clearMountedPage();
  const page = await materialize(createElement(Page, props));
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);

  await act(async () => {
    root?.render(
      createElement(Fragment, null, createElement(AppToaster), page),
    );
  });
};

const flushToaster = async () => {
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  });
};

const control = (id: string) => {
  const element = document.getElementById(id);

  assert.ok(
    element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement,
    id,
  );

  return element;
};

const setControlValue = (
  element: HTMLInputElement | HTMLTextAreaElement,
  value: string,
) => {
  const setter = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(element) as object,
    "value",
  )?.set;
  assert.ok(setter);
  setter.call(element, value);

  // Happy DOM's input event does not reach React's listener. The input's
  // onChange is the same handler a keystroke uses.
  const propsKey = Object.keys(element).find((key) =>
    key.startsWith("__reactProps"),
  );
  const props = propsKey
    ? (
        element as unknown as Record<
          string,
          { onChange?: (event: unknown) => void } | undefined
        >
      )[propsKey]
    : undefined;

  act(() => {
    props?.onChange?.({
      target: element,
      currentTarget: element,
      nativeEvent: new dom.Event("input"),
    });
  });
};

const fillRecipe = () => {
  setControlValue(control("title"), "Tomato soup");
  setControlValue(control("description"), "A weeknight pot.");
  setControlValue(control("cuisine"), "Italian");
  setControlValue(control("servings"), "4");
  setControlValue(control("cookTime"), "30 mins");
  setControlValue(control("ingredients.0.name"), "Tomatoes");
  setControlValue(control("ingredients.0.quantity"), "4");
  setControlValue(control("instructions.0.description"), "Simmer until thick.");
};

const chooseRecipeImage = () => {
  chooseRecipeImageFile(
    new File([Uint8Array.from([0xff, 0xd8, 0xff])], "soup.jpg", {
      type: "image/jpeg",
    }),
  );
};

const submitRecipe = async () => {
  const form = document.querySelector("form");
  assert.ok(form);

  try {
    await act(async () => {
      form.requestSubmit();

      for (let attempt = 0; attempt < 10; attempt += 1) {
        await new Promise((resolve) => {
          setTimeout(resolve, 0);
        });
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";

    if (!message.includes("NEXT_REDIRECT:")) {
      throw error;
    }
  }
};

const fieldError = (id: string) => {
  const container = control(id).closest("[data-slot='field']");
  assert.ok(container, id);
  return (
    container.querySelector("[data-slot='field-error']")?.textContent ?? ""
  );
};

const addListRows = async (which: "ingredients" | "instructions") => {
  for (let count = 0; count < 50; count += 1) {
    const buttons = [...document.querySelectorAll("button")].filter(
      (button) => button.textContent?.trim() === "Add",
    );
    const button = buttons[which === "ingredients" ? 0 : 1];
    assert.ok(button instanceof HTMLButtonElement);

    await act(async () => {
      button.click();
    });
  }
};

const listLine = (sentence: string) => {
  const form = document.querySelector("form");
  assert.ok(form);
  const error = [...form.querySelectorAll("[data-slot='field-error']")].find(
    (element) => element.textContent?.includes(sentence),
  );
  assert.ok(error, sentence);
  assert.equal(error.closest("[data-slot='field']"), null);
  const submit = form.querySelector("button[type='submit']");
  assert.ok(submit);
  assert.ok(
    form.innerHTML.indexOf(sentence) <
      form.innerHTML.indexOf(submit.outerHTML),
  );
  return error;
};

const openDeleteDialog = async () => {
  const trigger = document.querySelector("[data-slot='alert-dialog-trigger']");
  assert.ok(trigger instanceof HTMLButtonElement);

  await act(async () => {
    trigger.click();
  });
};

const confirmDelete = async () => {
  const dialog = document.querySelector("[data-slot='alert-dialog-content']");
  assert.ok(dialog);
  const form = dialog.querySelector("form");
  assert.ok(form);
  const button = dialog.querySelector("[data-slot='alert-dialog-action']");
  assert.ok(button instanceof HTMLButtonElement);

  try {
    await act(async () => {
      form.requestSubmit(button);

      for (let attempt = 0; attempt < 10; attempt += 1) {
        await new Promise((resolve) => {
          setTimeout(resolve, 0);
        });
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";

    if (!message.includes("NEXT_REDIRECT:")) {
      throw error;
    }
  }
};

const pressLabel = async (label: string) => {
  const button = document.querySelector(`[aria-label="${label}"]`);
  assert.ok(button instanceof HTMLButtonElement, label);

  await act(async () => {
    button.click();

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    }
  });
};

const clearDocumentCookies = () => {
  const pieces = document.cookie ? document.cookie.split("; ") : [];

  for (const piece of pieces) {
    const name = piece.split("=")[0];

    if (name) {
      document.cookie = `${name}=; path=/; max-age=0`;
    }
  }
};

describe("recipe toasts", () => {
  beforeEach(async () => {
    redirectedTo = "";
    createRecipeResult = 12;
    createdRecipe = null;
    keptImages.clear();
    uploadedPaths.length = 0;
    removeAttempts.length = 0;
    failRemovePaths.clear();
    storageDeleteStatus = 200;
    updateRecipeResult = 12;
    updatedImagePaths = [];
    deleteRecipeResult = { id: 12 };
    deleteRecipeCalls = 0;
    recipeVisible = true;
    recipeSaveEvents.length = 0;
    signedIn = true;
    bookmarked = false;
    liked = false;
    bookmarkResult = true;
    likeResult = true;
    queuedCookies.length = 0;

    await clearMountedPage();
    toast.dismiss();
    clearDocumentCookies();
    document.body.replaceChildren();
  });

  test("creating a recipe opens that recipe's page with the toast Recipe created.", async () => {
    await renderPage(NewRecipePage, {
      searchParams: Promise.resolve({}),
    });
    fillRecipe();
    chooseRecipeImage();
    await submitRecipe();

    assert.equal(redirectedTo, "/recipes/12");
    assert.match(createdRecipe?.imagePath ?? "", /^[0-9a-f-]{36}\.jpg$/);
    assert.equal(keptImages.get(createdRecipe?.imagePath ?? "")?.type, "image/jpeg");
    assert.equal(keptImages.get(createdRecipe?.imagePath ?? "")?.size, 3);

    await renderPage(RecipePage, {
      params: Promise.resolve({ id: "12" }),
      searchParams: Promise.resolve({}),
    });
    await flushToaster();

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes("Recipe created."), true);
    assert.match(document.body.textContent ?? "", /Tomato soup/);
  });

  test("a failed create toasts that the recipe could not be saved, and the form line is gone", async () => {
    createRecipeResult = "throw";
    await renderPage(NewRecipePage, {
      searchParams: Promise.resolve({}),
    });
    fillRecipe();
    chooseRecipeImage();
    await submitRecipe();

    const sentence = "Could not save this recipe. Try again.";
    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes(sentence), true);

    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(form.textContent?.includes(sentence), false);
    assert.equal(
      (document.getElementById("title") as HTMLInputElement | null)?.value,
      "Tomato soup",
    );
    const preview = document.querySelector(
      '[aria-label="Upload a recipe image"] img',
    );
    assert.ok(preview instanceof HTMLElement);
    assert.match(preview.getAttribute("src") ?? "", /^blob:/);
    assert.match(createdRecipe?.imagePath ?? "", /^[0-9a-f-]{36}\.jpg$/);
    assert.equal(uploadedPaths.includes(createdRecipe?.imagePath ?? ""), true);
    assert.equal(keptImages.has(createdRecipe?.imagePath ?? ""), false);
    assert.equal(redirectedTo, "");
  });

  test("a create without recipe image storage says the recipe could not be saved", async () => {
    const previousUrl = process.env.SUPABASE_URL;
    const previousKey = process.env.SUPABASE_SECRET_KEY;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SECRET_KEY;

    try {
      await renderPage(NewRecipePage, {
        searchParams: Promise.resolve({}),
      });
      fillRecipe();
      chooseRecipeImage();
      await submitRecipe();

      const sentence = "Could not save this recipe. Try again.";
      const toasts = document.querySelectorAll("[data-sonner-toast]");
      assert.equal(toasts.length, 1);
      assert.equal(toasts[0]?.textContent?.includes(sentence), true);
      const form = document.querySelector("form");
      assert.ok(form);
      assert.equal(form.textContent?.includes(sentence), false);
      assert.equal(createdRecipe, null);
      assert.deepEqual(uploadedPaths, []);
      assert.equal(redirectedTo, "");
      assert.ok(
        document.querySelector('[aria-label="Upload a recipe image"] img'),
      );
    } finally {
      process.env.SUPABASE_URL = previousUrl;
      process.env.SUPABASE_SECRET_KEY = previousKey;
    }
  });

  test("the server refuses a file that is not a JPEG, PNG, or WebP", async () => {
    const { createRecipeAction } = await import("@/app/recipes/new/actions");
    const result = await createRecipeAction(
      { message: "" },
      {
        title: "Tomato soup",
        description: "A weeknight pot.",
        cuisine: "Italian",
        servings: "4",
        cookTime: "30 mins",
        ingredients: [{ name: "Tomatoes", quantity: "4" }],
        instructions: [{ description: "Simmer until thick." }],
        image: new File([Uint8Array.from([1, 2, 3])], "anim.gif", {
          type: "image/gif",
        }),
      },
    );

    assert.equal(result.message, "Could not save this recipe. Try again.");
    assert.equal(createdRecipe, null);
    assert.deepEqual(uploadedPaths, []);
  });

  test("an empty preview blocks save in the preview and is not a toast", async () => {
    await renderPage(NewRecipePage, {
      searchParams: Promise.resolve({}),
    });
    fillRecipe();
    await submitRecipe();

    const sentence = "Add a recipe image.";
    const preview = document.querySelector('[aria-label="Upload a recipe image"]');
    assert.ok(preview instanceof HTMLElement);
    assert.equal(preview.textContent?.includes(sentence), true);
    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);
    assert.equal(redirectedTo, "");
  });

  test("updating a recipe opens that recipe's page with the toast Recipe updated.", async () => {
    await renderPage(EditRecipePage, {
      params: Promise.resolve({ id: "12" }),
      searchParams: Promise.resolve({}),
    });
    await submitRecipe();

    assert.equal(redirectedTo, "/recipes/12");

    await renderPage(RecipePage, {
      params: Promise.resolve({ id: "12" }),
      searchParams: Promise.resolve({}),
    });
    await flushToaster();

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes("Recipe updated."), true);
    assert.match(document.body.textContent ?? "", /Tomato soup/);
  });

  test("a failed update toasts that the recipe could not be updated, and the form line is gone", async () => {
    updateRecipeResult = "throw";
    await renderPage(EditRecipePage, {
      params: Promise.resolve({ id: "12" }),
      searchParams: Promise.resolve({}),
    });
    await submitRecipe();

    const sentence = "This recipe could not be updated.";
    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes(sentence), true);

    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(form.textContent?.includes(sentence), false);
    assert.equal(redirectedTo, "");
  });

  test("a missing title stays under that field and is not a toast", async () => {
    await renderPage(NewRecipePage, {
      searchParams: Promise.resolve({}),
    });
    await submitRecipe();

    assert.equal(fieldError("title"), "Enter a title.");
    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);
    assert.equal(redirectedTo, "");
  });

  test("the ingredient list line stays above the submit button and is not a toast", async () => {
    await renderPage(NewRecipePage, {
      searchParams: Promise.resolve({}),
    });
    await addListRows("ingredients");
    await submitRecipe();

    listLine("Add 50 ingredients or fewer.");
    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);
    assert.equal(redirectedTo, "");
  });

  test("the instruction list line stays above the submit button and is not a toast", async () => {
    await renderPage(NewRecipePage, {
      searchParams: Promise.resolve({}),
    });
    await addListRows("instructions");
    await submitRecipe();

    listLine("Add 50 steps or fewer.");
    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);
    assert.equal(redirectedTo, "");
  });

  test("deleting a recipe opens the cookbook with the toast Recipe deleted.", async () => {
    await renderPage(RecipePage, {
      params: Promise.resolve({ id: "12" }),
      searchParams: Promise.resolve({}),
    });
    await openDeleteDialog();
    await confirmDelete();

    assert.equal(redirectedTo, "/cookbook/user_ada");
    assert.deepEqual(recipeSaveEvents, [
      `remove:${recipe.imagePath}`,
      "delete-row",
    ]);

    await renderPage(OwnerCookbookPage, {
      params: Promise.resolve({ userId: "user_ada" }),
      searchParams: Promise.resolve({}),
    });
    await flushToaster();

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes("Recipe deleted."), true);
    assert.match(document.body.textContent ?? "", /Ada Lovelace's cookbook/);
  });

  test("a failed delete toasts that the recipe could not be deleted, the dialog stays open, and the toast sits above it", async () => {
    deleteRecipeResult = "throw";
    await renderPage(RecipePage, {
      params: Promise.resolve({ id: "12" }),
      searchParams: Promise.resolve({}),
    });
    await openDeleteDialog();
    await confirmDelete();

    const sentence = "Could not delete this recipe. Try again.";
    const dialog = document.querySelector("[data-slot='alert-dialog-content']");
    assert.ok(dialog);
    assert.match(dialog.textContent ?? "", /Delete this recipe\?/);
    assert.equal(dialog.textContent?.includes(sentence), false);
    assert.equal(
      dialog.textContent?.includes("This recipe could not be deleted."),
      false,
    );

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes(sentence), true);
    assert.equal(dialog.contains(toasts[0] ?? null), false);

    const toaster = document.querySelector("[data-sonner-toaster]");
    assert.ok(toaster instanceof HTMLElement);
    const zIndex = Number.parseInt(getComputedStyle(toaster).zIndex, 10);
    assert.ok(zIndex > 50);
    assert.equal(redirectedTo, "");
    assert.deepEqual(recipeSaveEvents, [
      `remove:${recipe.imagePath}`,
      "delete-row",
    ]);
    assert.equal(document.body.textContent?.includes("Recipe deleted."), false);
  });

  test("a missing recipe toasts the same delete failure and keeps the dialog open", async () => {
    await renderPage(RecipePage, {
      params: Promise.resolve({ id: "12" }),
      searchParams: Promise.resolve({}),
    });
    await openDeleteDialog();
    recipeVisible = false;
    await confirmDelete();

    const sentence = "Could not delete this recipe. Try again.";
    const dialog = document.querySelector("[data-slot='alert-dialog-content']");
    assert.ok(dialog);
    assert.match(dialog.textContent ?? "", /Delete this recipe\?/);
    assert.equal(dialog.textContent?.includes(sentence), false);
    assert.equal(
      document.body.textContent?.includes("This recipe could not be deleted."),
      false,
    );
    assert.equal(
      document.querySelector("[data-sonner-toast]")?.textContent?.includes(sentence),
      true,
    );
    assert.equal(redirectedTo, "");
    assert.equal(deleteRecipeCalls, 0);
    assert.deepEqual(removeAttempts, []);
  });

  test("a signed-out delete toasts the same failure and keeps the dialog open", async () => {
    await renderPage(RecipePage, {
      params: Promise.resolve({ id: "12" }),
      searchParams: Promise.resolve({}),
    });
    signedIn = false;
    await openDeleteDialog();
    await confirmDelete();

    const sentence = "Could not delete this recipe. Try again.";
    const dialog = document.querySelector("[data-slot='alert-dialog-content']");
    assert.ok(dialog);
    assert.match(dialog.textContent ?? "", /Delete this recipe\?/);
    assert.equal(
      document.body.textContent?.includes("This recipe could not be deleted."),
      false,
    );
    assert.equal(
      document.querySelector("[data-sonner-toast]")?.textContent?.includes(sentence),
      true,
    );
    assert.equal(redirectedTo, "");
    assert.equal(deleteRecipeCalls, 0);
    assert.deepEqual(removeAttempts, []);
  });

  test("a delete with a bad id toasts the same failure and keeps the dialog open", async () => {
    await renderNode(createElement(DeleteRecipeButton, { recipeId: 0 }));
    await openDeleteDialog();
    await confirmDelete();

    const sentence = "Could not delete this recipe. Try again.";
    const dialog = document.querySelector("[data-slot='alert-dialog-content']");
    assert.ok(dialog);
    assert.match(dialog.textContent ?? "", /Delete this recipe\?/);
    assert.equal(
      document.body.textContent?.includes("This recipe could not be deleted."),
      false,
    );
    assert.equal(
      document.querySelector("[data-sonner-toast]")?.textContent?.includes(sentence),
      true,
    );
    assert.equal(redirectedTo, "");
    assert.equal(deleteRecipeCalls, 0);
    assert.deepEqual(removeAttempts, []);
  });

  test("a recipe image that is already gone can still be deleted", async () => {
    storageDeleteStatus = 404;
    await renderPage(RecipePage, {
      params: Promise.resolve({ id: "12" }),
      searchParams: Promise.resolve({}),
    });
    await openDeleteDialog();
    await confirmDelete();

    assert.equal(redirectedTo, "/cookbook/user_ada");
    assert.deepEqual(recipeSaveEvents, [
      `remove:${recipe.imagePath}`,
      "delete-row",
    ]);

    await renderPage(OwnerCookbookPage, {
      params: Promise.resolve({ userId: "user_ada" }),
      searchParams: Promise.resolve({}),
    });
    await flushToaster();
    assert.equal(
      document.querySelector("[data-sonner-toast]")?.textContent?.includes("Recipe deleted."),
      true,
    );
  });

  test("a recipe image that cannot be removed leaves the recipe in place", async () => {
    storageDeleteStatus = 500;
    keptImages.set(recipe.imagePath, { type: "image/jpeg", size: 4 });
    await renderPage(RecipePage, {
      params: Promise.resolve({ id: "12" }),
      searchParams: Promise.resolve({}),
    });
    await openDeleteDialog();
    await confirmDelete();

    const sentence = "Could not delete this recipe. Try again.";
    const dialog = document.querySelector("[data-slot='alert-dialog-content']");
    assert.ok(dialog);
    assert.match(dialog.textContent ?? "", /Delete this recipe\?/);
    assert.equal(dialog.textContent?.includes(sentence), false);
    assert.equal(
      document.querySelector("[data-sonner-toast]")?.textContent?.includes(sentence),
      true,
    );
    assert.equal(document.body.textContent?.includes("Recipe deleted."), false);
    assert.equal(redirectedTo, "");
    assert.equal(deleteRecipeCalls, 0);
    assert.deepEqual(removeAttempts, [recipe.imagePath]);
    assert.equal(keptImages.has(recipe.imagePath), true);
  });

  test("a saved replacement that cannot delete the previous file is not saved as updated", async () => {
    failRemovePaths.add(recipe.imagePath);
    await renderPage(EditRecipePage, {
      params: Promise.resolve({ id: "12" }),
      searchParams: Promise.resolve({}),
    });
    chooseRecipeImage();
    await submitRecipe();

    const sentence = "This recipe could not be updated.";
    assert.equal(
      document.querySelector("[data-sonner-toast]")?.textContent?.includes(sentence),
      true,
    );
    assert.equal(document.body.textContent?.includes("Recipe updated."), false);
    assert.equal(redirectedTo, "");
    assert.equal(updatedImagePaths.length, 2);
    assert.match(updatedImagePaths[0] ?? "", /^[0-9a-f-]{36}\.jpg$/);
    assert.equal(updatedImagePaths[1], recipe.imagePath);
    assert.equal(keptImages.has(updatedImagePaths[0] ?? ""), false);
    assert.deepEqual(removeAttempts, [recipe.imagePath, updatedImagePaths[0]]);
  });

  test("a saved replacement whose previous file is already gone still updates the recipe", async () => {
    storageDeleteStatus = 404;
    await renderPage(EditRecipePage, {
      params: Promise.resolve({ id: "12" }),
      searchParams: Promise.resolve({}),
    });
    chooseRecipeImage();
    await submitRecipe();

    assert.equal(redirectedTo, "/recipes/12");
    assert.equal(updatedImagePaths.length, 1);
    assert.match(updatedImagePaths[0] ?? "", /^[0-9a-f-]{36}\.jpg$/);
    assert.equal(keptImages.has(updatedImagePaths[0] ?? ""), true);
    assert.deepEqual(removeAttempts, [recipe.imagePath]);

    await renderPage(RecipePage, {
      params: Promise.resolve({ id: "12" }),
      searchParams: Promise.resolve({}),
    });
    await flushToaster();
    assert.equal(
      document.querySelector("[data-sonner-toast]")?.textContent?.includes("Recipe updated."),
      true,
    );
  });

  test("a failed create still says the recipe could not be saved when the new file cannot be removed", async () => {
    createRecipeResult = "throw";
    storageDeleteStatus = 500;
    await renderPage(NewRecipePage, {
      searchParams: Promise.resolve({}),
    });
    fillRecipe();
    chooseRecipeImage();
    await submitRecipe();

    const sentence = "Could not save this recipe. Try again.";
    assert.equal(
      document.querySelector("[data-sonner-toast]")?.textContent?.includes(sentence),
      true,
    );
    assert.equal(document.body.textContent?.includes("Recipe created."), false);
    assert.equal(redirectedTo, "");
    assert.match(createdRecipe?.imagePath ?? "", /^[0-9a-f-]{36}\.jpg$/);
    assert.equal(keptImages.has(createdRecipe?.imagePath ?? ""), true);
    assert.deepEqual(removeAttempts, [createdRecipe?.imagePath]);
  });

  test("bookmarking a recipe toasts Recipe bookmarked.", async () => {
    await renderPage(RecipePage, {
      params: Promise.resolve({ id: "12" }),
      searchParams: Promise.resolve({}),
    });
    await pressLabel("Bookmark this recipe");

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes("Recipe bookmarked."), true);
    assert.equal(document.querySelector("[role='alert']"), null);
  });

  test("removing a bookmark toasts Bookmark removed.", async () => {
    bookmarked = true;
    await renderPage(RecipePage, {
      params: Promise.resolve({ id: "12" }),
      searchParams: Promise.resolve({}),
    });
    await pressLabel("Remove bookmark from this recipe");

    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes("Bookmark removed."), true);
    assert.equal(document.querySelector("[role='alert']"), null);
  });

  test("a bookmark that cannot be saved toasts the bookmark failure and not the red line", async () => {
    bookmarkResult = false;
    await renderPage(RecipePage, {
      params: Promise.resolve({ id: "12" }),
      searchParams: Promise.resolve({}),
    });
    await pressLabel("Bookmark this recipe");

    const sentence = "Could not update your bookmark. Try again.";
    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes(sentence), true);
    assert.equal(
      document.body.textContent?.includes("This recipe could not be updated."),
      false,
    );
    assert.equal(document.querySelector("[role='alert']"), null);
  });

  test("a bookmark save that throws toasts the bookmark failure and not the red line", async () => {
    bookmarkResult = "throw";
    await renderPage(RecipePage, {
      params: Promise.resolve({ id: "12" }),
      searchParams: Promise.resolve({}),
    });
    await pressLabel("Bookmark this recipe");

    const sentence = "Could not update your bookmark. Try again.";
    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes(sentence), true);
    assert.equal(document.querySelector("[role='alert']"), null);
  });

  test("a bookmark for a recipe that cannot be found toasts the bookmark failure and not the red line", async () => {
    await renderNode(
      createElement(RecipeEngagement, {
        recipeId: 0,
        returnPath: "/recipes/12",
        likeCount: 0,
        liked: false,
        bookmarked: false,
      }),
    );
    await pressLabel("Bookmark this recipe");

    const sentence = "Could not update your bookmark. Try again.";
    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes(sentence), true);
    assert.equal(
      document.body.textContent?.includes("This recipe could not be updated."),
      false,
    );
    assert.equal(document.querySelector("[role='alert']"), null);
  });

  test("liking a recipe shows no toast", async () => {
    await renderPage(RecipePage, {
      params: Promise.resolve({ id: "12" }),
      searchParams: Promise.resolve({}),
    });
    await pressLabel("Like this recipe. 2 likes");

    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);
    assert.equal(document.querySelector("[role='alert']"), null);
  });

  test("a like that cannot be saved keeps the red line and shows no toast", async () => {
    likeResult = false;
    await renderPage(RecipePage, {
      params: Promise.resolve({ id: "12" }),
      searchParams: Promise.resolve({}),
    });
    await pressLabel("Like this recipe. 2 likes");

    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);
    assert.equal(
      document.querySelector("[role='alert']")?.textContent,
      "This recipe could not be updated.",
    );
  });

  test("a like save that throws keeps the red line and shows no toast", async () => {
    likeResult = "throw";
    await renderPage(RecipePage, {
      params: Promise.resolve({ id: "12" }),
      searchParams: Promise.resolve({}),
    });
    await pressLabel("Like this recipe. 2 likes");

    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);
    assert.equal(
      document.querySelector("[role='alert']")?.textContent,
      "Could not update your like. Try again.",
    );
  });

  test("signing out shows no toast", async () => {
    await renderNode(await materialize(createElement(SiteHeader)));
    const trigger = document.querySelector("[data-slot='dropdown-menu-trigger']");
    assert.ok(trigger instanceof HTMLElement);

    await act(async () => {
      trigger.click();
    });

    const form = [...document.querySelectorAll("form")].find((item) =>
      item.textContent?.includes("Sign out"),
    );
    assert.ok(form);
    const button = form.querySelector("button");
    assert.ok(button instanceof HTMLButtonElement);

    try {
      await act(async () => {
        form.requestSubmit(button);

        for (let attempt = 0; attempt < 10; attempt += 1) {
          await new Promise((resolve) => {
            setTimeout(resolve, 0);
          });
        }
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";

      if (!message.includes("NEXT_REDIRECT:")) {
        throw error;
      }
    }

    assert.equal(redirectedTo, "/recipes/12");
    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);
    assert.deepEqual(queuedCookies, []);

    await renderPage(HomePage, {});
    await flushToaster();
    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);
  });

  test("changing appearance shows no toast", async () => {
    const settings = await materialize(
      createElement(SettingsPage, {
        searchParams: Promise.resolve({}),
      }),
    );
    await renderNode(
      createElement(
        ThemeProvider,
        {
          attribute: "class",
          defaultTheme: "system",
          enableSystem: true,
          disableTransitionOnChange: true,
        },
        settings,
      ),
    );

    const appearance = [...document.querySelectorAll("button")].find(
      (button) => button.textContent?.trim() === "Appearance",
    );
    assert.ok(appearance instanceof HTMLButtonElement);

    await act(async () => {
      appearance.click();
    });

    const dark = [...document.querySelectorAll("button")].find(
      (button) => button.textContent?.trim() === "Dark",
    );
    assert.ok(dark instanceof HTMLButtonElement);

    await act(async () => {
      dark.click();
    });

    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);
    assert.equal(queuedCookies.length, 0);
  });

  test("the person can close a recipe toast early", async () => {
    createRecipeResult = "throw";
    await renderPage(NewRecipePage, {
      searchParams: Promise.resolve({}),
    });
    fillRecipe();
    chooseRecipeImage();
    await submitRecipe();

    const close = document.querySelector("[data-close-button]");
    assert.ok(close instanceof HTMLButtonElement);

    await act(async () => {
      close.click();
      await new Promise((resolve) => {
        setTimeout(resolve, 250);
      });
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          resolve();
        });
      });
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          resolve();
        });
      });
    });

    assert.equal(
      document.body.textContent?.includes("Could not save this recipe. Try again."),
      false,
    );

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    });
  });

  test(
    "a recipe toast closes on its own after a few seconds",
    async () => {
      createRecipeResult = "throw";
      await renderPage(NewRecipePage, {
        searchParams: Promise.resolve({}),
      });
      fillRecipe();
      chooseRecipeImage();
      await submitRecipe();

      const sentence = "Could not save this recipe. Try again.";
      assert.equal(document.body.textContent?.includes(sentence), true);

      await act(async () => {
        await new Promise((resolve) => {
          setTimeout(resolve, 3900);
        });
      });
      assert.equal(document.body.textContent?.includes(sentence), true);

      await act(async () => {
        await new Promise((resolve) => {
          setTimeout(resolve, 400);
        });
      });
      assert.equal(document.body.textContent?.includes(sentence), false);

      await act(async () => {
        await new Promise((resolve) => {
          setTimeout(resolve, 50);
        });
      });
    },
    15000,
  );
});
