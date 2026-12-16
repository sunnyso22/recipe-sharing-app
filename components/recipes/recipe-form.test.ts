import assert from "node:assert/strict";

import { beforeEach, describe, mock, test } from "bun:test";
import { GlobalWindow } from "happy-dom";
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";

import { chooseRecipeImageFile } from "@/lib/test/choose-recipe-image";

const dom = new GlobalWindow();
const domRecord = dom as unknown as Record<string, unknown>;
const globalRecord = globalThis as Record<string, unknown>;

for (const key of [
  "window",
  "document",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLTextAreaElement",
  "HTMLFormElement",
  "HTMLButtonElement",
  "Node",
  "Element",
  "Event",
  "InputEvent",
  "KeyboardEvent",
  "MouseEvent",
  "FocusEvent",
  "MutationObserver",
  "DocumentFragment",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
]) {
  if (globalRecord[key] === undefined) {
    globalRecord[key] = key === "window" ? dom : domRecord[key];
  }
}

globalRecord.IS_REACT_ACT_ENVIRONMENT = true;

mock.module("@/app/recipes/new/actions", () => ({
  createRecipeAction: async () => ({ message: "" }),
}));

const { RecipeForm, RecipeFormSkeleton } = await import(
  "@/components/recipes/recipe-form"
);

type SubmittedRecipe = {
  cuisine: string;
  servings: string;
  cookTime: string;
};

const submitted: SubmittedRecipe[] = [];

type SubmittedImage = {
  name: string;
  type: string;
  size: number;
};

const submittedImages: Array<SubmittedImage | null> = [];

const recordingAction = async (
  _state: { message: string },
  values: SubmittedRecipe & { image?: File | null },
) => {
  submitted.push({
    cuisine: values.cuisine,
    servings: values.servings,
    cookTime: values.cookTime,
  });
  submittedImages.push(
    values.image
      ? {
          name: values.image.name,
          type: values.image.type,
          size: values.image.size,
        }
      : null,
  );
  return { message: "" };
};

const markup = () => {
  return renderToStaticMarkup(createElement(RecipeForm));
};

const editRecipeValues = (cuisine: string) => {
  return {
    title: "Tomato soup",
    description: "A weeknight pot.",
    cuisine,
    servings: "4",
    cookTime: "30 mins",
    ingredients: [{ name: "Tomatoes", quantity: "4" }],
    instructions: [{ description: "Simmer until thick." }],
  };
};

const cuisineInputTag = (html: string) => {
  const input = html.match(/<input\b(?=[^>]*\bid="cuisine")[^>]*>/);
  assert.ok(input);
  return input[0];
};

const inputAttribute = (tag: string, name: string) => {
  const match = tag.match(new RegExp(`\\b${name}="([^"]*)"`));
  return match?.[1] ?? "";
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

const fillRecipe = (values: {
  cuisine?: string;
  servings?: string;
  cookTime?: string;
}) => {
  setControlValue(control("title"), "Tomato soup");
  setControlValue(control("description"), "A weeknight pot.");
  setControlValue(control("ingredients.0.name"), "Tomatoes");
  setControlValue(control("ingredients.0.quantity"), "4");
  setControlValue(control("instructions.0.description"), "Simmer until thick.");

  if (values.cuisine !== undefined) {
    setControlValue(control("cuisine"), values.cuisine);
  }

  if (values.servings !== undefined) {
    setControlValue(control("servings"), values.servings);
  }

  if (values.cookTime !== undefined) {
    setControlValue(control("cookTime"), values.cookTime);
  }
};

const renderForm = async (
  defaultValues?: Parameters<typeof RecipeForm>[0]["defaultValues"],
  options?: { savedRecipeImage?: { src: string; alt: string } },
) => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(
      createElement(RecipeForm, {
        action: recordingAction,
        defaultValues,
        savedRecipeImage: options?.savedRecipeImage,
      }),
    );
  });

  return root;
};

const submitForm = async (root: Root) => {
  const form = document.querySelector("form");
  assert.ok(form);

  await act(async () => {
    form.requestSubmit();
  });

  await act(async () => {
    await Promise.resolve();
  });

  return root;
};

const text = () => document.body.textContent ?? "";

const recipeImagePreview = () => {
  const preview = document.querySelector('[aria-label="Upload a recipe image"]');
  assert.ok(preview instanceof HTMLButtonElement);
  return preview;
};

const recipeImagePreviewBox = () => {
  const box = recipeImagePreview().closest("[data-slot='card']");
  assert.ok(box instanceof HTMLElement);
  return box;
};

const sixtyCharacters =
  "abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzabcdefgh";
const sixtyOneCharacters =
  "abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzabcdefghi";

describe("recipe form cuisine, servings, and cook time", () => {
  beforeEach(() => {
    submitted.length = 0;
    submittedImages.length = 0;
    document.body.replaceChildren();
  });

  test("overview sits on the left of ingredients, with cuisine, servings, and cook time stacked", () => {
    const html = markup();
    const descriptionAt = html.indexOf('id="description"');
    const overviewAt = html.indexOf(">Overview<");
    const cuisineAt = html.indexOf('id="cuisine"');
    const servingsAt = html.indexOf('id="servings"');
    const cookTimeAt = html.indexOf('id="cookTime"');
    const ingredientsAt = html.indexOf(">Ingredients<");
    const instructionsAt = html.indexOf(">Instructions<");

    assert.ok(descriptionAt >= 0);
    assert.ok(overviewAt > descriptionAt);
    assert.ok(cuisineAt > overviewAt);
    assert.ok(servingsAt > cuisineAt);
    assert.ok(cookTimeAt > servingsAt);
    assert.ok(ingredientsAt > cookTimeAt);
    assert.ok(instructionsAt > ingredientsAt);
    assert.match(html, /for="cuisine"[^>]*>Cuisine</);
    assert.match(html, /for="servings"[^>]*>Servings</);
    assert.match(html, /for="cookTime"[^>]*>Cook time</);
    assert.equal(html.includes("Cook time (minutes)"), false);
    assert.match(html, /id="cookTime"[^>]*placeholder="30 mins"/);
    assert.equal(/id="cookTime"[^>]*inputMode="numeric"/.test(html), false);
    assert.match(html, /<input\b[^>]*id="servings"[^>]*inputMode="numeric"/);
    assert.match(
      html,
      /lg:grid-cols-\[1fr_2fr\][\s\S]*Overview[\s\S]*Ingredients/,
    );
    assert.equal(
      /sm:grid-cols-2[\s\S]*id="servings"[\s\S]*id="cookTime"/.test(html),
      false,
    );
  });

  test("the loading form keeps overview beside ingredients on a wide screen", () => {
    const html = renderToStaticMarkup(createElement(RecipeFormSkeleton));

    assert.match(html, /class="grid gap-8 lg:grid-cols-\[1\.15fr_0\.85fr\]"/);
    assert.match(html, /lg:grid-cols-\[1fr_2fr\]/);
    assert.equal(/sm:grid-cols-2/.test(html), false);
    assert.equal((html.match(/data-slot="card"/g) ?? []).length, 5);
    assert.match(html, /class="flex justify-end"/);
    assert.match(html, /aria-hidden="true"/);
  });

  test("a recipe has one ingredients list and no seasonings list", () => {
    const html = markup();

    assert.match(html, />Ingredients</);
    assert.equal(html.includes("Seasonings"), false);
    assert.equal(html.includes("seasonings"), false);
  });

  test("the create form shows Italian as the cuisine placeholder", () => {
    const html = markup();

    assert.match(html, /id="cuisine"[^>]*placeholder="Italian"/);
  });

  test("the edit form shows Italian as the cuisine placeholder when cuisine is empty", () => {
    const html = renderToStaticMarkup(
      createElement(RecipeForm, {
        defaultValues: editRecipeValues(""),
      }),
    );

    assert.equal(inputAttribute(cuisineInputTag(html), "placeholder"), "Italian");
  });

  test("the edit form keeps a saved cuisine instead of the Italian placeholder", () => {
    const html = renderToStaticMarkup(
      createElement(RecipeForm, {
        defaultValues: editRecipeValues("Thai"),
      }),
    );
    const cuisine = cuisineInputTag(html);

    assert.equal(inputAttribute(cuisine, "value"), "Thai");
    assert.notEqual(inputAttribute(cuisine, "value"), "Italian");
  });

  test("blank cuisine, servings, and cook time are rejected and not saved", async () => {
    const root = await renderForm();
    fillRecipe({});
    await submitForm(root);

    assert.match(text(), /Enter the cuisine\./);
    assert.match(text(), /Enter the servings\./);
    assert.match(text(), /Enter the cook time\./);
    assert.deepEqual(submitted, []);
  });

  test("a blank cuisine is not saved as Italian", async () => {
    const root = await renderForm();
    fillRecipe({ servings: "4", cookTime: "30 mins" });
    chooseRecipeImageFile(
      new File([Uint8Array.from([0xff, 0xd8, 0xff])], "soup.jpg", {
        type: "image/jpeg",
      }),
    );
    await submitForm(root);

    assert.match(text(), /Enter the cuisine\./);
    assert.equal(control("cuisine").value, "");
    assert.deepEqual(submitted, []);
  });

  test("whitespace-only cuisine and cook time are rejected and not saved", async () => {
    const root = await renderForm();
    fillRecipe({ cuisine: "   ", servings: "4", cookTime: " \t " });
    await submitForm(root);

    assert.match(text(), /Enter the cuisine\./);
    assert.match(text(), /Enter the cook time\./);
    assert.deepEqual(submitted, []);
  });

  test("zero, negatives, fractions, and text servings are rejected", async () => {
    const rejected = ["0", "-1", "1.5", "two", "00", "100"];

    for (const servings of rejected) {
      submitted.length = 0;
      document.body.replaceChildren();
      const root = await renderForm();
      fillRecipe({ cuisine: "Italian", servings, cookTime: "30 mins" });
      await submitForm(root);

      assert.match(text(), /Enter a whole number from 1 to 99\./);
      assert.deepEqual(submitted, []);
    }
  });

  test("cuisine and cook time over 60 characters are rejected", async () => {
    const root = await renderForm();
    fillRecipe({
      cuisine: sixtyOneCharacters,
      servings: "4",
      cookTime: "30 mins",
    });
    await submitForm(root);

    assert.match(text(), /Use 60 characters or fewer\./);
    assert.deepEqual(submitted, []);

    submitted.length = 0;
    document.body.replaceChildren();
    const cookTimeRoot = await renderForm();
    fillRecipe({
      cuisine: "Italian",
      servings: "4",
      cookTime: sixtyOneCharacters,
    });
    await submitForm(cookTimeRoot);

    assert.match(text(), /Use 60 characters or fewer\./);
    assert.deepEqual(submitted, []);
  });

  test("written cook times are saved after trim, without becoming minutes", async () => {
    const saved = [
      {
        cuisine: "  Italian  ",
        cookTime: "  1 hour  ",
        expectedCuisine: "Italian",
        expectedCookTime: "1 hour",
      },
      {
        cuisine: "Cantonese",
        cookTime: " 1.5 hours ",
        expectedCuisine: "Cantonese",
        expectedCookTime: "1.5 hours",
      },
      {
        cuisine: " Hong Kong ",
        cookTime: "  1 hours 30 mins  ",
        expectedCuisine: "Hong Kong",
        expectedCookTime: "1 hours 30 mins",
      },
    ];

    for (const attempt of saved) {
      submitted.length = 0;
      document.body.replaceChildren();
      const root = await renderForm();
      fillRecipe({
        cuisine: attempt.cuisine,
        servings: "4",
        cookTime: attempt.cookTime,
      });
      chooseRecipeImageFile(
        new File([Uint8Array.from([0xff, 0xd8, 0xff])], "soup.jpg", {
          type: "image/jpeg",
        }),
      );
      await submitForm(root);

      assert.deepEqual(submitted, [
        {
          cuisine: attempt.expectedCuisine,
          servings: "4",
          cookTime: attempt.expectedCookTime,
        },
      ]);
    }
  });

  test("a 60 character cuisine and cook time are saved", async () => {
    const root = await renderForm();
    fillRecipe({
      cuisine: sixtyCharacters,
      servings: " 99 ",
      cookTime: sixtyCharacters,
    });
    chooseRecipeImageFile(
      new File([Uint8Array.from([0xff, 0xd8, 0xff])], "soup.jpg", {
        type: "image/jpeg",
      }),
    );
    await submitForm(root);

    assert.deepEqual(submitted, [
      {
        cuisine: sixtyCharacters,
        servings: "99",
        cookTime: sixtyCharacters,
      },
    ]);
  });

  test("servings drops a leading zero and cook time keeps one", async () => {
    const root = await renderForm();
    fillRecipe({ cuisine: "Italian", servings: "01", cookTime: "009" });
    chooseRecipeImageFile(
      new File([Uint8Array.from([0xff, 0xd8, 0xff])], "soup.jpg", {
        type: "image/jpeg",
      }),
    );
    await submitForm(root);

    assert.deepEqual(submitted, [
      { cuisine: "Italian", servings: "1", cookTime: "009" },
    ]);
  });

  test("a blank ingredient row asks for an ingredient and is not saved", async () => {
    const root = await renderForm();
    fillRecipe({ cuisine: "Italian", servings: "4", cookTime: "30 mins" });
    setControlValue(control("ingredients.0.name"), "");
    await submitForm(root);

    assert.match(text(), /Enter an ingredient\./);
    assert.equal(text().includes("Enter a ingredient."), false);
    assert.deepEqual(submitted, []);
  });

  test("an empty ingredients list asks for an ingredient and is not saved", async () => {
    const root = await renderForm({
      title: "Tomato soup",
      description: "A weeknight pot.",
      cuisine: "Italian",
      servings: "4",
      cookTime: "30 mins",
      ingredients: [],
      instructions: [{ description: "Simmer until thick." }],
    });
    await submitForm(root);

    assert.match(text(), /Enter an ingredient\./);
    assert.equal(text().includes("Add at least one ingredient."), false);
    assert.deepEqual(submitted, []);
  });

  test("the empty create preview asks for a recipe image and opens the file picker", async () => {
    await renderForm();
    const preview = document.querySelector(
      '[aria-label="Upload a recipe image"]',
    );
    const input = document.querySelector('input[type="file"]');

    assert.ok(preview instanceof HTMLButtonElement);
    assert.equal(preview.type, "button");
    assert.equal(preview.textContent?.includes("Upload a recipe image"), true);
    assert.equal(preview.textContent?.includes("Image upload coming soon"), false);
    assert.equal(preview.innerHTML.includes("recipe-placeholder"), false);
    assert.equal(preview.querySelector("img"), null);
    assert.equal(document.body.textContent?.includes("Remove image"), false);
    assert.equal(document.body.textContent?.includes("Remove recipe image"), false);

    assert.ok(input instanceof HTMLInputElement);
    assert.equal(input.multiple, false);
    let opened = 0;
    input.click = () => {
      opened += 1;
    };

    await act(async () => {
      preview.click();
    });
    assert.equal(opened, 1);

    const dropped = new File(["gif"], "anim.gif", { type: "image/gif" });
    await act(async () => {
      preview.dispatchEvent(
        Object.assign(new dom.Event("drop", { bubbles: true }), {
          dataTransfer: { files: [dropped] },
        }),
      );
    });

    assert.equal(preview.querySelector("img"), null);
    assert.equal(preview.textContent?.includes("Upload a recipe image"), true);
    assert.equal(opened, 1);
    assert.deepEqual(submitted, []);
  });

  test("choosing a JPEG shows it in the preview and does not save it yet", async () => {
    await renderForm();
    const file = new File([Uint8Array.from([0xff, 0xd8, 0xff])], "soup.jpg", {
      type: "image/jpeg",
    });
    chooseRecipeImageFile(file);

    const preview = recipeImagePreview();
    const image = preview.querySelector("img");
    assert.ok(image instanceof HTMLElement);
    assert.equal(image.tagName, "IMG");
    assert.match(image.getAttribute("src") ?? "", /^blob:/);
    assert.match(image.className, /object-cover/);
    assert.match(preview.className, /aspect-3\/2/);
    assert.match(preview.className, /overflow-hidden/);
    assert.equal(preview.textContent?.includes("Upload a recipe image"), false);
    assert.equal(image.getAttribute("src")?.includes("recipe-placeholder"), false);

    const input = document.querySelector('input[type="file"]');
    assert.ok(input instanceof HTMLInputElement);
    let opened = 0;
    input.click = () => {
      opened += 1;
    };
    await act(async () => {
      preview.click();
    });

    assert.equal(opened, 1);
    assert.deepEqual(submitted, []);
  });

  test("JPEG, PNG, and WebP up to 5 MB show in the preview, and any other file leaves it unchanged", async () => {
    await renderForm();
    const fiveMegabytes = 5 * 1024 * 1024;
    const imageFile = (name: string, type: string, size: number) => {
      return new File([new Uint8Array(size)], name, { type });
    };
    const previewSrc = () => {
      return recipeImagePreview().querySelector("img")?.getAttribute("src") ?? "";
    };

    chooseRecipeImageFile(imageFile("anim.gif", "image/gif", 32));
    assert.equal(previewSrc(), "");
    assert.match(recipeImagePreview().textContent ?? "", /Upload a recipe image/);
    assert.match(
      recipeImagePreview().textContent ?? "",
      /Use a JPEG, PNG, or WebP image\./,
    );
    assert.equal(
      recipeImagePreview().textContent?.includes("Use an image of 5 MB or smaller."),
      false,
    );

    chooseRecipeImageFile(imageFile("soup.png", "image/png", 16));
    const pngSrc = previewSrc();
    assert.match(pngSrc, /^blob:/);
    assert.equal(
      recipeImagePreview().textContent?.includes("Use a JPEG, PNG, or WebP image."),
      false,
    );

    chooseRecipeImageFile(imageFile("notes.txt", "text/plain", 8));
    assert.equal(previewSrc(), pngSrc);
    assert.match(
      recipeImagePreview().textContent ?? "",
      /Use a JPEG, PNG, or WebP image\./,
    );

    chooseRecipeImageFile(imageFile("soup.webp", "image/webp", 16));
    const webpSrc = previewSrc();
    assert.match(webpSrc, /^blob:/);
    assert.notEqual(webpSrc, pngSrc);
    assert.equal(
      recipeImagePreview().textContent?.includes("Use a JPEG, PNG, or WebP image."),
      false,
    );

    chooseRecipeImageFile(imageFile("full.jpg", "image/jpeg", fiveMegabytes));
    const fullSrc = previewSrc();
    assert.match(fullSrc, /^blob:/);
    assert.notEqual(fullSrc, webpSrc);

    chooseRecipeImageFile(imageFile("huge.jpg", "image/jpeg", fiveMegabytes + 1));
    assert.equal(previewSrc(), fullSrc);
    assert.match(
      recipeImagePreview().textContent ?? "",
      /Use an image of 5 MB or smaller\./,
    );
    assert.equal(
      recipeImagePreview().textContent?.includes("Use a JPEG, PNG, or WebP image."),
      false,
    );

    chooseRecipeImageFile(imageFile("also.png", "image/png", fiveMegabytes));
    assert.match(previewSrc(), /^blob:/);
    assert.notEqual(previewSrc(), fullSrc);
    assert.equal(
      recipeImagePreview().textContent?.includes("Use an image of 5 MB or smaller."),
      false,
    );
    assert.deepEqual(submitted, []);
  });

  test("saving with an empty preview is blocked and the preview asks for a recipe image", async () => {
    const root = await renderForm();
    fillRecipe({ cuisine: "Italian", servings: "4", cookTime: "30 mins" });
    await submitForm(root);

    assert.match(recipeImagePreview().textContent ?? "", /Add a recipe image\./);
    assert.equal(
      recipeImagePreview().textContent?.includes(
        "Could not save this recipe. Try again.",
      ),
      false,
    );
    assert.equal(
      recipeImagePreview().textContent?.includes(
        "This recipe could not be updated.",
      ),
      false,
    );
    assert.equal(document.body.textContent?.includes("Upload a recipe image"), true);
    assert.deepEqual(submitted, []);

    document.body.replaceChildren();
    const blank = await renderForm();
    await submitForm(blank);

    assert.match(recipeImagePreview().textContent ?? "", /Add a recipe image\./);
    assert.match(text(), /Enter a title\./);
    assert.deepEqual(submitted, []);
  });

  test("an empty create preview shows the red error ring with Add a recipe image", async () => {
    const root = await renderForm();
    fillRecipe({ cuisine: "Italian", servings: "4", cookTime: "30 mins" });
    await submitForm(root);

    const box = recipeImagePreviewBox();

    assert.match(recipeImagePreview().textContent ?? "", /Add a recipe image\./);
    assert.equal(box.getAttribute("aria-invalid"), "true");
    assert.equal(box.classList.contains("aria-invalid:border-destructive"), true);
    assert.equal(box.classList.contains("aria-invalid:ring-3"), true);
    assert.equal(
      box.classList.contains("aria-invalid:ring-destructive/20"),
      true,
    );
    assert.equal(
      box.classList.contains("dark:aria-invalid:border-destructive/50"),
      true,
    );
    assert.equal(
      box.classList.contains("dark:aria-invalid:ring-destructive/40"),
      true,
    );
    assert.deepEqual(submitted, []);
  });

  test("a valid recipe image clears the missing-image sentence and the red ring", async () => {
    const root = await renderForm();
    fillRecipe({ cuisine: "Italian", servings: "4", cookTime: "30 mins" });
    await submitForm(root);

    assert.match(recipeImagePreview().textContent ?? "", /Add a recipe image\./);
    assert.equal(recipeImagePreviewBox().getAttribute("aria-invalid"), "true");

    chooseRecipeImageFile(
      new File([Uint8Array.from([0xff, 0xd8, 0xff])], "soup.jpg", {
        type: "image/jpeg",
      }),
    );

    const image = recipeImagePreview().querySelector("img");
    assert.ok(image instanceof HTMLElement);
    assert.match(image.getAttribute("src") ?? "", /^blob:/);
    assert.equal(
      recipeImagePreview().textContent?.includes("Add a recipe image."),
      false,
    );
    assert.notEqual(
      recipeImagePreviewBox().getAttribute("aria-invalid"),
      "true",
    );
    assert.deepEqual(submitted, []);
  });

  test("an edit preview does not show the missing recipe image ring", async () => {
    const root = await renderForm(
      {
        title: "Tomato soup",
        description: "A weeknight pot.",
        cuisine: "Italian",
        servings: "4",
        cookTime: "30 mins",
        ingredients: [{ name: "Tomatoes", quantity: "4" }],
        instructions: [{ description: "Simmer until thick." }],
      },
      {
        savedRecipeImage: {
          src: "/recipes/7/image",
          alt: "Tomato soup",
        },
      },
    );

    assert.equal(
      recipeImagePreview().querySelector("img")?.getAttribute("src"),
      "/recipes/7/image",
    );
    assert.equal(
      recipeImagePreview().textContent?.includes("Add a recipe image."),
      false,
    );
    assert.notEqual(
      recipeImagePreviewBox().getAttribute("aria-invalid"),
      "true",
    );

    await submitForm(root);

    assert.equal(
      recipeImagePreview().querySelector("img")?.getAttribute("src"),
      "/recipes/7/image",
    );
    assert.equal(
      recipeImagePreview().textContent?.includes("Add a recipe image."),
      false,
    );
    assert.notEqual(
      recipeImagePreviewBox().getAttribute("aria-invalid"),
      "true",
    );
    assert.deepEqual(submitted, [
      { cuisine: "Italian", servings: "4", cookTime: "30 mins" },
    ]);
  });

  test("a rejected file type or an image over 5 MB keeps its sentence without the red ring", async () => {
    const root = await renderForm();
    fillRecipe({ cuisine: "Italian", servings: "4", cookTime: "30 mins" });
    await submitForm(root);

    assert.match(recipeImagePreview().textContent ?? "", /Add a recipe image\./);
    assert.equal(recipeImagePreviewBox().getAttribute("aria-invalid"), "true");

    chooseRecipeImageFile(
      new File([new Uint8Array(32)], "anim.gif", { type: "image/gif" }),
    );

    assert.match(
      recipeImagePreview().textContent ?? "",
      /Use a JPEG, PNG, or WebP image\./,
    );
    assert.equal(
      recipeImagePreview().textContent?.includes("Add a recipe image."),
      false,
    );
    assert.equal(
      recipeImagePreview().textContent?.includes(
        "Use an image of 5 MB or smaller.",
      ),
      false,
    );
    assert.equal(recipeImagePreview().querySelector("img"), null);
    assert.notEqual(
      recipeImagePreviewBox().getAttribute("aria-invalid"),
      "true",
    );

    chooseRecipeImageFile(
      new File([new Uint8Array(5 * 1024 * 1024 + 1)], "huge.jpg", {
        type: "image/jpeg",
      }),
    );

    assert.match(
      recipeImagePreview().textContent ?? "",
      /Use an image of 5 MB or smaller\./,
    );
    assert.equal(
      recipeImagePreview().textContent?.includes(
        "Use a JPEG, PNG, or WebP image.",
      ),
      false,
    );
    assert.equal(recipeImagePreview().querySelector("img"), null);
    assert.notEqual(
      recipeImagePreviewBox().getAttribute("aria-invalid"),
      "true",
    );
    assert.deepEqual(submitted, []);
  });

  test("a new recipe button says Save", () => {
    const html = markup();
    const submit = html.match(
      /<button\b[^>]*\btype="submit"[^>]*>([\s\S]*?)<\/button>/,
    );

    assert.ok(submit, "submit button");
    assert.equal(submit[1]?.replace(/<[^>]+>/g, "").trim(), "Save");
  });

  test("a chosen recipe image is saved only when Save is submitted", async () => {
    const root = await renderForm();
    const submit = [...document.querySelectorAll("button")].find(
      (button) => button.getAttribute("type") === "submit",
    );

    assert.ok(submit instanceof HTMLButtonElement);
    assert.equal(submit.textContent?.trim(), "Save");

    const file = new File([Uint8Array.from([1, 2, 3, 4])], "soup.jpg", {
      type: "image/jpeg",
    });
    fillRecipe({ cuisine: "Italian", servings: "4", cookTime: "30 mins" });
    chooseRecipeImageFile(file);

    assert.deepEqual(submitted, []);
    assert.deepEqual(submittedImages, []);

    await submitForm(root);

    assert.deepEqual(submitted, [
      { cuisine: "Italian", servings: "4", cookTime: "30 mins" },
    ]);
    assert.deepEqual(submittedImages, [
      { name: "soup.jpg", type: "image/jpeg", size: 4 },
    ]);
    assert.equal(
      recipeImagePreview().textContent?.includes("Add a recipe image."),
      false,
    );
  });

  test("an edit shows the saved recipe image and can be saved without choosing a new one", async () => {
    const root = await renderForm(
      {
        title: "Tomato soup",
        description: "A weeknight pot.",
        cuisine: "Italian",
        servings: "4",
        cookTime: "30 mins",
        ingredients: [{ name: "Tomatoes", quantity: "4" }],
        instructions: [{ description: "Simmer until thick." }],
      },
      {
        savedRecipeImage: {
          src: "/recipes/7/image",
          alt: "Tomato soup",
        },
      },
    );
    const image = recipeImagePreview().querySelector("img");

    assert.ok(image instanceof HTMLElement);
    assert.equal(image.getAttribute("src"), "/recipes/7/image");
    assert.equal(image.getAttribute("alt"), "Tomato soup");
    assert.match(image.className, /object-cover/);
    assert.match(recipeImagePreview().className, /aspect-3\/2/);
    assert.match(recipeImagePreview().className, /overflow-hidden/);
    assert.equal(
      recipeImagePreview().textContent?.includes("Upload a recipe image"),
      false,
    );
    assert.equal(
      recipeImagePreview().innerHTML.includes("recipe-placeholder"),
      false,
    );

    await submitForm(root);

    assert.equal(
      recipeImagePreview().textContent?.includes("Add a recipe image."),
      false,
    );
    assert.deepEqual(submitted, [
      { cuisine: "Italian", servings: "4", cookTime: "30 mins" },
    ]);
    assert.deepEqual(submittedImages, [null]);
  });

  test("clicking the saved recipe image opens the file picker and an accepted file replaces the preview only", async () => {
    const root = await renderForm(
      {
        title: "Tomato soup",
        description: "A weeknight pot.",
        cuisine: "Italian",
        servings: "4",
        cookTime: "30 mins",
        ingredients: [{ name: "Tomatoes", quantity: "4" }],
        instructions: [{ description: "Simmer until thick." }],
      },
      {
        savedRecipeImage: {
          src: "/recipes/7/image",
          alt: "Tomato soup",
        },
      },
    );
    const preview = recipeImagePreview();
    const input = document.querySelector('input[type="file"]');
    assert.ok(input instanceof HTMLInputElement);
    let opened = 0;
    input.click = () => {
      opened += 1;
    };

    await act(async () => {
      preview.click();
    });
    assert.equal(opened, 1);

    const file = new File([Uint8Array.from([1, 2, 3, 4])], "soup.jpg", {
      type: "image/jpeg",
    });
    chooseRecipeImageFile(file);

    const image = preview.querySelector("img");
    assert.ok(image instanceof HTMLElement);
    assert.match(image.getAttribute("src") ?? "", /^blob:/);
    assert.notEqual(image.getAttribute("src"), "/recipes/7/image");
    assert.equal(image.getAttribute("alt"), "");
    assert.deepEqual(submitted, []);
    assert.deepEqual(submittedImages, []);

    await act(async () => {
      preview.click();
    });
    assert.equal(opened, 2);

    await submitForm(root);

    assert.deepEqual(submittedImages, [
      { name: "soup.jpg", type: "image/jpeg", size: 4 },
    ]);
    assert.match(
      preview.querySelector("img")?.getAttribute("src") ?? "",
      /^blob:/,
    );
  });

  test("a rejected file on edit leaves the recipe image and shows the same sentences", async () => {
    await renderForm(
      {
        title: "Tomato soup",
        description: "A weeknight pot.",
        cuisine: "Italian",
        servings: "4",
        cookTime: "30 mins",
        ingredients: [{ name: "Tomatoes", quantity: "4" }],
        instructions: [{ description: "Simmer until thick." }],
      },
      {
        savedRecipeImage: {
          src: "/recipes/7/image",
          alt: "Tomato soup",
        },
      },
    );
    const fiveMegabytes = 5 * 1024 * 1024;
    const imageFile = (name: string, type: string, size: number) => {
      return new File([new Uint8Array(size)], name, { type });
    };
    const previewSrc = () => {
      return recipeImagePreview().querySelector("img")?.getAttribute("src") ?? "";
    };

    chooseRecipeImageFile(imageFile("anim.gif", "image/gif", 32));
    assert.equal(previewSrc(), "/recipes/7/image");
    assert.equal(
      recipeImagePreview().querySelector("img")?.getAttribute("alt"),
      "Tomato soup",
    );
    assert.match(
      recipeImagePreview().textContent ?? "",
      /Use a JPEG, PNG, or WebP image\./,
    );
    assert.equal(
      recipeImagePreview().textContent?.includes("Use an image of 5 MB or smaller."),
      false,
    );

    chooseRecipeImageFile(imageFile("full.jpg", "image/jpeg", fiveMegabytes));
    const fullSrc = previewSrc();
    assert.match(fullSrc, /^blob:/);
    assert.equal(
      recipeImagePreview().textContent?.includes("Use a JPEG, PNG, or WebP image."),
      false,
    );

    chooseRecipeImageFile(imageFile("notes.txt", "text/plain", 8));
    assert.equal(previewSrc(), fullSrc);
    assert.match(
      recipeImagePreview().textContent ?? "",
      /Use a JPEG, PNG, or WebP image\./,
    );

    chooseRecipeImageFile(imageFile("huge.jpg", "image/jpeg", fiveMegabytes + 1));
    assert.equal(previewSrc(), fullSrc);
    assert.match(
      recipeImagePreview().textContent ?? "",
      /Use an image of 5 MB or smaller\./,
    );

    chooseRecipeImageFile(imageFile("soup.png", "image/png", 16));
    const pngSrc = previewSrc();
    assert.match(pngSrc, /^blob:/);
    assert.notEqual(pngSrc, fullSrc);
    assert.equal(
      recipeImagePreview().textContent?.includes("Use an image of 5 MB or smaller."),
      false,
    );

    chooseRecipeImageFile(imageFile("soup.webp", "image/webp", fiveMegabytes));
    assert.match(previewSrc(), /^blob:/);
    assert.notEqual(previewSrc(), pngSrc);
    assert.equal(
      recipeImagePreview().textContent?.includes("Use a JPEG, PNG, or WebP image."),
      false,
    );
    assert.deepEqual(submitted, []);
  });

  test("an edit has no way to clear the recipe image, including drag and drop", async () => {
    await renderForm(
      {
        title: "Tomato soup",
        description: "A weeknight pot.",
        cuisine: "Italian",
        servings: "4",
        cookTime: "30 mins",
        ingredients: [{ name: "Tomatoes", quantity: "4" }],
        instructions: [{ description: "Simmer until thick." }],
      },
      {
        savedRecipeImage: {
          src: "/recipes/7/image",
          alt: "Tomato soup",
        },
      },
    );
    const preview = recipeImagePreview();
    const labels = [...document.querySelectorAll("button")].map((button) => {
      return button.getAttribute("aria-label") ?? button.textContent ?? "";
    });

    assert.equal(document.body.textContent?.includes("Remove image"), false);
    assert.equal(document.body.textContent?.includes("Remove recipe image"), false);
    assert.equal(
      labels.some((label) => /remove/i.test(label) && /image/i.test(label)),
      false,
    );

    const dropped = new File([Uint8Array.from([1])], "other.jpg", {
      type: "image/jpeg",
    });
    await act(async () => {
      preview.dispatchEvent(
        Object.assign(new dom.Event("drop", { bubbles: true }), {
          dataTransfer: { files: [dropped] },
        }),
      );
    });

    assert.equal(
      preview.querySelector("img")?.getAttribute("src"),
      "/recipes/7/image",
    );

    const input = document.querySelector('input[type="file"]');
    assert.ok(input instanceof HTMLInputElement);
    Object.defineProperty(input, "files", {
      configurable: true,
      value: { length: 0, item: () => null },
    });
    const propsKey = Object.keys(input).find((key) =>
      key.startsWith("__reactProps"),
    );
    const props = propsKey
      ? (
          input as unknown as Record<
            string,
            { onChange?: (event: unknown) => void } | undefined
          >
        )[propsKey]
      : undefined;

    act(() => {
      props?.onChange?.({
        target: input,
        currentTarget: input,
      });
    });

    assert.equal(
      preview.querySelector("img")?.getAttribute("src"),
      "/recipes/7/image",
    );
    assert.deepEqual(submitted, []);
    assert.deepEqual(submittedImages, []);
  });

  test("more than 50 ingredients is rejected", async () => {
    const ingredients = Array.from({ length: 51 }, (_, index) => ({
      name: `Item ${index + 1}`,
      quantity: "1",
    }));
    const root = await renderForm({
      title: "Tomato soup",
      description: "A weeknight pot.",
      cuisine: "Italian",
      servings: "4",
      cookTime: "30 mins",
      ingredients,
      instructions: [{ description: "Simmer until thick." }],
    });
    await submitForm(root);

    assert.match(text(), /Add 50 ingredients or fewer\./);
    assert.deepEqual(submitted, []);
  });
});
