import assert from "node:assert/strict";

import { beforeEach, describe, mock, test } from "bun:test";
import { GlobalWindow } from "happy-dom";
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";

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

const recordingAction = async (
  _state: { message: string },
  values: SubmittedRecipe,
) => {
  submitted.push({
    cuisine: values.cuisine,
    servings: values.servings,
    cookTime: values.cookTime,
  });
  return { message: "" };
};

const markup = () => {
  return renderToStaticMarkup(createElement(RecipeForm));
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
) => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(
      createElement(RecipeForm, {
        action: recordingAction,
        defaultValues,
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

const sixtyCharacters =
  "abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzabcdefgh";
const sixtyOneCharacters =
  "abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzabcdefghi";

describe("recipe form cuisine, servings, and cook time", () => {
  beforeEach(() => {
    submitted.length = 0;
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

  test("blank cuisine, servings, and cook time are rejected and not saved", async () => {
    const root = await renderForm();
    fillRecipe({});
    await submitForm(root);

    assert.match(text(), /Enter the cuisine\./);
    assert.match(text(), /Enter the servings\./);
    assert.match(text(), /Enter the cook time\./);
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
