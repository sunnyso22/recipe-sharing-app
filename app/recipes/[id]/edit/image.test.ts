import assert from "node:assert/strict";

import { beforeEach, describe, mock, test } from "bun:test";
import { act, createElement, Fragment, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

import { chooseRecipeImageFile } from "@/lib/test/choose-recipe-image";
import { installHappyDom } from "@/lib/test/install-happy-dom";

const dom = installHappyDom();
const globalRecord = globalThis as Record<string, unknown>;
globalRecord.FormData = dom.FormData;

const previousImagePath = "11111111-1111-4111-8111-111111111111.jpg";
const replacementImagePath = "22222222-2222-4222-8222-222222222222.jpg";

const recipe = {
  id: 12,
  userId: "user_ada",
  title: "Tomato soup",
  description: "A weeknight pot.",
  cuisine: "Italian",
  servings: 4,
  cookTime: "30 mins",
  imagePath: previousImagePath,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-02T00:00:00Z"),
  ingredients: [{ id: 1, recipeId: 12, name: "Tomatoes", quantity: "4" }],
  instructions: [
    { id: 3, recipeId: 12, stepNumber: 1, description: "Simmer until thick." },
  ],
};

let redirectedTo = "";
let savedFiles: { type: string; size: number }[] = [];
let removedPaths: string[] = [];
const removeAttempts: string[] = [];
let updatedRecipes: { title: string; imagePath?: string }[] = [];
let updateRecipeResult: number | "throw" | null = 12;
let deleteRecipeResult: { id: number; imagePath: string } | null | "throw" = {
  id: 12,
  imagePath: previousImagePath,
};
let deleteRecipeCalls = 0;
let saveRecipeImageResult: "ok" | "throw" = "ok";
let removeRecipeImageFailure = "";
let listedRecipe: typeof recipe | null = recipe;

mock.module("next/navigation", () => ({
  redirect: (url: string) => {
    redirectedTo = url;
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  usePathname: () => "/recipes/12/edit",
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
    get: () => undefined,
    getAll: () => [],
    has: () => false,
    set: () => undefined,
    delete: () => undefined,
  }),
  headers: async () => new Headers(),
}));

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

const removeStoredRecipeImage = async (path: string) => {
  removeAttempts.push(path);

  if (path === removeRecipeImageFailure) {
    throw new Error("Recipe image could not be removed.");
  }

  removedPaths.push(path);
};

const discardStoredRecipeImage = async (path: string) => {
  try {
    await removeStoredRecipeImage(path);
    return true;
  } catch {
    return false;
  }
};

mock.module("@/lib/recipes/image-store", () => ({
  saveRecipeImage: async (file: File) => {
    if (saveRecipeImageResult === "throw") {
      throw new Error("Recipe image upload failed.");
    }

    savedFiles.push({ type: file.type, size: file.size });
    return replacementImagePath;
  },
  removeRecipeImage: removeStoredRecipeImage,
  discardRecipeImage: discardStoredRecipeImage,
  readRecipeImage: async () => {
    throw new Error("Recipe image was not found.");
  },
}));

mock.module("@/db/queries/recipes", () => ({
  getRecipeByParam: async () => listedRecipe,
  getRecipe: async () => recipe,
  createRecipe: async () => 12,
  updateRecipe: async (
    _recipeId: number,
    _actorId: string,
    next: { title: string; imagePath?: string },
  ) => {
    updatedRecipes.push({ title: next.title, imagePath: next.imagePath });

    if (updateRecipeResult === "throw") {
      throw new Error("database unavailable");
    }

    return updateRecipeResult;
  },
  deleteRecipe: async () => {
    deleteRecipeCalls += 1;

    if (deleteRecipeResult === "throw") {
      throw new Error("database unavailable");
    }

    return deleteRecipeResult;
  },
  loadRecipeListPage: async () => ({ items: [], total: 0 }),
}));

mock.module("@/app/recipes/new/actions", () => ({
  createRecipeAction: async () => ({ message: "" }),
}));

const { updateRecipeAction } = await import("@/app/recipes/[id]/edit/actions");
const { EditRecipeForm } = await import("@/app/recipes/[id]/edit/page");
const { DeleteRecipeButton } = await import(
  "@/components/recipes/delete-recipe-button"
);
const { AppToaster } = await import("@/components/app-toaster");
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

const renderEditForm = async () => {
  const form = await EditRecipeForm({
    params: Promise.resolve({ id: "12" }),
    searchParams: Promise.resolve({}),
  });
  await renderNode(form);
};

const control = (id: string) => {
  const element = document.getElementById(id);

  assert.ok(
    element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement,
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

const replacementFile = () => {
  return new File([Uint8Array.from([1, 2, 3, 4])], "evening.jpg", {
    type: "image/jpeg",
  });
};

const submitForm = async () => {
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

const previewImage = () => {
  const image = document.querySelector(
    '[aria-label="Upload a recipe image"] img',
  );
  assert.ok(image instanceof HTMLElement);
  return image;
};

describe("recipe image on edit", () => {
  beforeEach(async () => {
    redirectedTo = "";
    savedFiles = [];
    removedPaths = [];
    removeAttempts.length = 0;
    updatedRecipes = [];
    updateRecipeResult = 12;
    deleteRecipeResult = { id: 12, imagePath: previousImagePath };
    deleteRecipeCalls = 0;
    saveRecipeImageResult = "ok";
    removeRecipeImageFailure = "";
    listedRecipe = recipe;
    recipe.userId = "user_ada";
    toast.dismiss();
    await clearMountedPage();
  });

  test("a replacement is stored only when the edit is saved, and the previous file is deleted", async () => {
    await renderEditForm();
    assert.equal(
      previewImage().getAttribute("src"),
      "/recipes/12/image?path=11111111-1111-4111-8111-111111111111.jpg",
    );
    assert.equal(previewImage().getAttribute("alt"), "Tomato soup");

    setControlValue(control("title"), "Evening soup");
    chooseRecipeImageFile(replacementFile());

    assert.match(previewImage().getAttribute("src") ?? "", /^blob:/);
    assert.deepEqual(savedFiles, []);
    assert.deepEqual(removedPaths, []);
    assert.deepEqual(updatedRecipes, []);

    await submitForm();

    assert.equal(redirectedTo, "/recipes/12");
    assert.deepEqual(savedFiles, [{ type: "image/jpeg", size: 4 }]);
    assert.deepEqual(updatedRecipes, [
      {
        title: "Evening soup",
        imagePath: replacementImagePath,
      },
    ]);
    assert.deepEqual(removedPaths, [previousImagePath]);
  });

  test("an edit without a new file leaves the stored recipe image where it is", async () => {
    await renderEditForm();
    await submitForm();

    assert.equal(redirectedTo, "/recipes/12");
    assert.deepEqual(savedFiles, []);
    assert.deepEqual(removedPaths, []);
    assert.deepEqual(updatedRecipes, [
      { title: "Tomato soup", imagePath: undefined },
    ]);
  });

  test("a preview change that is not saved does not store or delete a recipe image", async () => {
    await renderEditForm();
    chooseRecipeImageFile(replacementFile());
    assert.match(previewImage().getAttribute("src") ?? "", /^blob:/);

    await clearMountedPage();

    assert.deepEqual(savedFiles, []);
    assert.deepEqual(removedPaths, []);
    assert.deepEqual(updatedRecipes, []);
    assert.equal(redirectedTo, "");
  });

  test("a failed update keeps the form and preview, drops the new file, and keeps the stored file", async () => {
    updateRecipeResult = "throw";
    await renderEditForm();
    setControlValue(control("title"), "Evening soup");
    setControlValue(control("cuisine"), "French");
    chooseRecipeImageFile(replacementFile());
    const previewSrc = previewImage().getAttribute("src");
    assert.match(previewSrc ?? "", /^blob:/);

    await submitForm();

    const sentence = "This recipe could not be updated.";
    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes(sentence), true);

    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(form.textContent?.includes(sentence), false);
    assert.equal(
      (document.getElementById("title") as HTMLInputElement | null)?.value,
      "Evening soup",
    );
    assert.equal(
      (document.getElementById("cuisine") as HTMLInputElement | null)?.value,
      "French",
    );
    assert.equal(previewImage().getAttribute("src"), previewSrc);
    assert.deepEqual(savedFiles, [{ type: "image/jpeg", size: 4 }]);
    assert.deepEqual(removedPaths, [replacementImagePath]);
    assert.equal(removedPaths.includes(previousImagePath), false);
    assert.equal(redirectedTo, "");
  });

  test("an update that does not save drops the new file and keeps the stored file", async () => {
    updateRecipeResult = null;
    await renderEditForm();
    chooseRecipeImageFile(replacementFile());
    const previewSrc = previewImage().getAttribute("src");

    await submitForm();

    const sentence = "This recipe could not be updated.";
    assert.equal(
      document
        .querySelector("[data-sonner-toast]")
        ?.textContent?.includes(sentence),
      true,
    );
    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(form.textContent?.includes(sentence), false);
    assert.equal(previewImage().getAttribute("src"), previewSrc);
    assert.deepEqual(removedPaths, [replacementImagePath]);
    assert.equal(redirectedTo, "");
  });

  test("a failed upload keeps the stored file and the preview", async () => {
    saveRecipeImageResult = "throw";
    await renderEditForm();
    setControlValue(control("title"), "Evening soup");
    chooseRecipeImageFile(replacementFile());
    const previewSrc = previewImage().getAttribute("src");

    await submitForm();

    const sentence = "This recipe could not be updated.";
    assert.equal(
      document
        .querySelector("[data-sonner-toast]")
        ?.textContent?.includes(sentence),
      true,
    );
    const form = document.querySelector("form");
    assert.ok(form);
    assert.equal(form.textContent?.includes(sentence), false);
    assert.equal(
      (document.getElementById("title") as HTMLInputElement | null)?.value,
      "Evening soup",
    );
    assert.equal(previewImage().getAttribute("src"), previewSrc);
    assert.deepEqual(savedFiles, []);
    assert.deepEqual(removedPaths, []);
    assert.deepEqual(updatedRecipes, []);
    assert.equal(redirectedTo, "");
  });

  test("the server refuses a file that is not a JPEG, PNG, or WebP, or is over 5 MB", async () => {
    const values = {
      title: "Tomato soup",
      description: "A weeknight pot.",
      cuisine: "Italian",
      servings: "4",
      cookTime: "30 mins",
      ingredients: [{ name: "Tomatoes", quantity: "4" }],
      instructions: [{ description: "Simmer until thick." }],
    };
    const gif = await updateRecipeAction(12, { message: "" }, {
      ...values,
      image: new File([Uint8Array.from([1, 2, 3])], "anim.gif", {
        type: "image/gif",
      }),
    });
    const oversized = await updateRecipeAction(12, { message: "" }, {
      ...values,
      image: new File(
        [new Uint8Array(5 * 1024 * 1024 + 1)],
        "huge.jpg",
        { type: "image/jpeg" },
      ),
    });

    assert.equal(gif.message, "This recipe could not be updated.");
    assert.equal(oversized.message, "This recipe could not be updated.");
    assert.deepEqual(savedFiles, []);
    assert.deepEqual(removedPaths, []);
    assert.deepEqual(updatedRecipes, []);
  });

  test("a saved replacement that cannot delete the previous file restores it", async () => {
    removeRecipeImageFailure = previousImagePath;
    await renderEditForm();
    setControlValue(control("title"), "Evening soup");
    chooseRecipeImageFile(replacementFile());
    await submitForm();

    const sentence = "This recipe could not be updated.";
    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes(sentence), true);
    assert.equal(document.body.textContent?.includes("Recipe updated."), false);
    assert.equal(redirectedTo, "");
    assert.deepEqual(savedFiles, [{ type: "image/jpeg", size: 4 }]);
    assert.deepEqual(updatedRecipes, [
      { title: "Evening soup", imagePath: replacementImagePath },
      { title: "Evening soup", imagePath: previousImagePath },
    ]);
    assert.deepEqual(removeAttempts, [previousImagePath, replacementImagePath]);
    assert.deepEqual(removedPaths, [replacementImagePath]);
  });

  test("deleting a recipe deletes its recipe image file", async () => {
    await renderNode(createElement(DeleteRecipeButton, { recipeId: 12 }));
    await openDeleteDialog();
    await confirmDelete();

    assert.equal(redirectedTo, "/cookbook/user_ada");
    assert.deepEqual(removedPaths, [previousImagePath]);
    assert.deepEqual(savedFiles, []);
  });

  test("a failed delete leaves the stored recipe image file", async () => {
    removeRecipeImageFailure = previousImagePath;
    await renderNode(createElement(DeleteRecipeButton, { recipeId: 12 }));
    await openDeleteDialog();
    await confirmDelete();

    const sentence = "Could not delete this recipe. Try again.";
    assert.equal(
      document.querySelector("[data-sonner-toast]")?.textContent?.includes(sentence),
      true,
    );
    assert.equal(document.body.textContent?.includes("Recipe deleted."), false);
    assert.equal(redirectedTo, "");
    assert.equal(deleteRecipeCalls, 0);
    assert.deepEqual(removeAttempts, [previousImagePath]);
    assert.deepEqual(removedPaths, []);

    removeRecipeImageFailure = "";
    listedRecipe = null;
    removeAttempts.length = 0;
    await renderNode(createElement(DeleteRecipeButton, { recipeId: 12 }));
    await openDeleteDialog();
    await confirmDelete();

    assert.equal(redirectedTo, "");
    assert.equal(deleteRecipeCalls, 0);
    assert.deepEqual(removeAttempts, []);
    assert.deepEqual(removedPaths, []);
  });

  test("deleting another person's recipe does not remove its file", async () => {
    recipe.userId = "user_other";
    await renderNode(createElement(DeleteRecipeButton, { recipeId: 12 }));
    await openDeleteDialog();
    await confirmDelete();

    const sentence = "Could not delete this recipe. Try again.";
    assert.equal(
      document.querySelector("[data-sonner-toast]")?.textContent?.includes(sentence),
      true,
    );
    assert.equal(document.body.textContent?.includes("Recipe deleted."), false);
    assert.equal(redirectedTo, "");
    assert.equal(deleteRecipeCalls, 0);
    assert.deepEqual(removeAttempts, []);
    assert.deepEqual(removedPaths, []);
  });
});
