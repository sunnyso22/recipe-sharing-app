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

const { RecipeForm } = await import("@/components/recipes/recipe-form");

type SubmittedRecipe = {
  servings: string;
  cookTimeMinutes: string;
};

const submitted: SubmittedRecipe[] = [];

const recordingAction = async (
  _state: { message: string },
  values: SubmittedRecipe,
) => {
  submitted.push({
    servings: values.servings,
    cookTimeMinutes: values.cookTimeMinutes,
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
  servings?: string;
  cookTimeMinutes?: string;
}) => {
  setControlValue(control("title"), "Tomato soup");
  setControlValue(control("description"), "A weeknight pot.");
  setControlValue(control("ingredients.0.name"), "Tomatoes");
  setControlValue(control("ingredients.0.quantity"), "4");
  setControlValue(control("instructions.0.description"), "Simmer until thick.");

  if (values.servings !== undefined) {
    setControlValue(control("servings"), values.servings);
  }

  if (values.cookTimeMinutes !== undefined) {
    setControlValue(control("cookTimeMinutes"), values.cookTimeMinutes);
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

describe("recipe form servings and cook time", () => {
  beforeEach(() => {
    submitted.length = 0;
    document.body.replaceChildren();
  });

  test("servings and cook time sit under the description, two-up from sm, on a numeric keypad", () => {
    const html = markup();
    const descriptionAt = html.indexOf('id="description"');
    const servingsAt = html.indexOf('id="servings"');
    const cookTimeAt = html.indexOf('id="cookTimeMinutes"');

    assert.ok(descriptionAt >= 0);
    assert.ok(servingsAt > descriptionAt);
    assert.ok(cookTimeAt > servingsAt);
    assert.match(html, /for="servings"[^>]*>Servings</);
    assert.match(html, /for="cookTimeMinutes"[^>]*>Cook time \(minutes\)</);
    assert.match(
      html,
      /sm:grid-cols-2[\s\S]*id="servings"[\s\S]*id="cookTimeMinutes"/,
    );
    assert.match(html, /<input\b[^>]*id="servings"[^>]*inputMode="numeric"/);
    assert.match(
      html,
      /<input\b[^>]*id="cookTimeMinutes"[^>]*inputMode="numeric"/,
    );
  });

  test("a recipe has one ingredients list and no seasonings list", () => {
    const html = markup();

    assert.match(html, />Ingredients</);
    assert.equal(html.includes("Seasonings"), false);
    assert.equal(html.includes("seasonings"), false);
  });

  test("blank servings and cook time are rejected and not saved", async () => {
    const root = await renderForm();
    fillRecipe({});
    await submitForm(root);

    assert.match(text(), /Enter the servings\./);
    assert.match(text(), /Enter the cook time\./);
    assert.deepEqual(submitted, []);
  });

  test("zero, negatives, fractions, and text are rejected", async () => {
    const rejected = [
      { servings: "0", cookTimeMinutes: "30", message: "Enter a whole number from 1 to 99." },
      { servings: "-1", cookTimeMinutes: "30", message: "Enter a whole number from 1 to 99." },
      { servings: "1.5", cookTimeMinutes: "30", message: "Enter a whole number from 1 to 99." },
      { servings: "two", cookTimeMinutes: "30", message: "Enter a whole number from 1 to 99." },
      { servings: "00", cookTimeMinutes: "30", message: "Enter a whole number from 1 to 99." },
      { servings: "4", cookTimeMinutes: "0", message: "Enter a whole number from 1 to 999." },
      { servings: "4", cookTimeMinutes: "-5", message: "Enter a whole number from 1 to 999." },
      { servings: "4", cookTimeMinutes: "30.5", message: "Enter a whole number from 1 to 999." },
      { servings: "4", cookTimeMinutes: "soon", message: "Enter a whole number from 1 to 999." },
    ];

    for (const attempt of rejected) {
      submitted.length = 0;
      document.body.replaceChildren();
      const root = await renderForm();
      fillRecipe(attempt);
      await submitForm(root);

      assert.match(text(), new RegExp(attempt.message.replaceAll(".", "\\.")));
      assert.deepEqual(submitted, []);
    }
  });

  test("servings above 99 and cook time above 999 are rejected", async () => {
    const root = await renderForm();
    fillRecipe({ servings: "100", cookTimeMinutes: "1000" });
    await submitForm(root);

    assert.match(text(), /Enter a whole number from 1 to 99\./);
    assert.match(text(), /Enter a whole number from 1 to 999\./);
    assert.deepEqual(submitted, []);
  });

  test("whole numbers at the bounds are saved", async () => {
    const root = await renderForm();
    fillRecipe({ servings: " 99 ", cookTimeMinutes: "999" });
    await submitForm(root);

    assert.deepEqual(submitted, [{ servings: "99", cookTimeMinutes: "999" }]);
  });

  test("a leading zero is saved as the whole number", async () => {
    const root = await renderForm();
    fillRecipe({ servings: "01", cookTimeMinutes: "009" });
    await submitForm(root);

    assert.deepEqual(submitted, [{ servings: "1", cookTimeMinutes: "9" }]);
  });

  test("a blank ingredient row asks for an ingredient and is not saved", async () => {
    const root = await renderForm();
    fillRecipe({ servings: "4", cookTimeMinutes: "30" });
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
      servings: "4",
      cookTimeMinutes: "30",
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
      servings: "4",
      cookTimeMinutes: "30",
      ingredients,
      instructions: [{ description: "Simmer until thick." }],
    });
    await submitForm(root);

    assert.match(text(), /Add 50 ingredients or fewer\./);
    assert.deepEqual(submitted, []);
  });
});
