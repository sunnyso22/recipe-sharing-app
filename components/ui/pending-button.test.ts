import assert from "node:assert/strict";

import { beforeEach, describe, mock, test } from "bun:test";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

import type { RecipeFormState } from "@/lib/recipes/form";
import { installHappyDom } from "@/lib/test/install-happy-dom";

const dom = installHappyDom();
const globalRecord = globalThis as Record<string, unknown>;
// React builds a native form payload with the global FormData. Node's FormData
// does not read Happy DOM controls, so a pending action would see blanks.
globalRecord.FormData = dom.FormData;

const unresolved = <State,>() => new Promise<State>(() => {});

mock.module("@/app/recipes/new/actions", () => ({
  createRecipeAction: () => unresolved<{ message: string }>(),
}));

mock.module("@/app/reset-password/actions", () => ({
  updateRecoveredPasswordAction: () => unresolved<{ message: string }>(),
}));

mock.module("@/app/forgot-password/actions", () => ({
  requestPasswordResetAction: () => unresolved<{ message: string }>(),
}));

mock.module("@/app/login/actions", () => ({
  signInAction: () => unresolved<{ message: string }>(),
  signUpAction: () => unresolved<{ message: string }>(),
}));

mock.module("@/app/recipes/[id]/actions", () => ({
  deleteRecipeAction: () => unresolved<{ message: string }>(),
}));

mock.module("@/app/settings/actions", () => ({
  updateNameAction: () => unresolved<{ message: string }>(),
  updatePasswordAction: () => unresolved<{ message: string }>(),
  deleteAccountAction: () => unresolved<{ message: string }>(),
}));

const { AuthForm } = await import("@/components/auth/auth-form");
const { ForgotPasswordForm } = await import(
  "@/components/auth/forgot-password-form"
);
const { ResetPasswordForm } = await import(
  "@/components/auth/reset-password-form"
);
const { DeleteRecipeButton } = await import(
  "@/components/recipes/delete-recipe-button"
);
const { RecipeForm } = await import("@/components/recipes/recipe-form");
const { ProfileForm } = await import("@/components/settings/profile-form");
const { PasswordForm } = await import("@/components/settings/password-form");
const { DeleteAccount } = await import("@/components/settings/delete-account");

let root: Root | null = null;

beforeEach(async () => {
  if (root) {
    await act(async () => {
      root?.unmount();
    });
    root = null;
  }

  document.body.replaceChildren();
});

const render = async (node: ReturnType<typeof createElement>) => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);

  await act(async () => {
    root?.render(node);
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

const submitButton = (label: string) => {
  const action = document.querySelector("[data-slot='alert-dialog-action']");

  if (
    action instanceof HTMLButtonElement &&
    action.textContent?.includes(label)
  ) {
    return action;
  }

  const match = [...document.querySelectorAll("button")].find((button) => {
    return button.type === "submit" && button.textContent?.includes(label);
  });
  assert.ok(match instanceof HTMLButtonElement, label);
  return match;
};

const assertIdle = (button: HTMLButtonElement, label: string) => {
  assert.equal(button.textContent?.includes(label), true);
  const hidden = [...button.querySelectorAll(".invisible")].find((element) =>
    element.textContent?.includes(label),
  );
  assert.equal(hidden, undefined);
};

const assertPending = (button: HTMLButtonElement, label: string) => {
  assert.equal(button.textContent?.includes(label), true);
  const labelled = [...button.querySelectorAll("span")].find(
    (element) => element.textContent?.trim() === label,
  );
  assert.ok(labelled instanceof HTMLElement, label);
  assert.equal(labelled.classList.contains("invisible"), true);
  assert.ok(button.querySelector("[data-slot='spinner']"));
};

const openDialog = async () => {
  const trigger = document.querySelector("[data-slot='alert-dialog-trigger']");
  assert.ok(trigger instanceof HTMLButtonElement);

  await act(async () => {
    trigger.click();
  });
};

const submit = async (button: HTMLButtonElement) => {
  const form = button.closest("form");
  assert.ok(form);

  await act(async () => {
    form.requestSubmit(button);
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  });
};

describe("pending buttons", () => {
  test("a pending Save button keeps its label hidden with the spinner", async () => {
    await render(
      createElement(RecipeForm, {
        savedRecipeImage: { src: "/soup.jpg", alt: "Tomato soup" },
        action: () => unresolved<RecipeFormState>(),
      }),
    );
    const button = submitButton("Save");
    assertIdle(button, "Save");
    fillRecipe();
    await submit(button);
    assertPending(button, "Save");
  });

  test("a pending Update recipe button keeps its label hidden with the spinner", async () => {
    await render(
      createElement(RecipeForm, {
        submitLabel: "Update",
        savedRecipeImage: { src: "/soup.jpg", alt: "Tomato soup" },
        action: () => unresolved<RecipeFormState>(),
      }),
    );
    const button = submitButton("Update");
    assertIdle(button, "Update");
    fillRecipe();
    await submit(button);
    assertPending(button, "Update");
  });

  test("a pending settings Save button keeps its label hidden with the spinner", async () => {
    await render(
      createElement(ProfileForm, {
        name: "Ada Lovelace",
        email: "ada@example.com",
      }),
    );
    const button = submitButton("Save");
    assertIdle(button, "Save");
    await submit(button);
    assertPending(button, "Save");
  });

  test("a pending settings password button keeps Update hidden with the spinner", async () => {
    await render(createElement(PasswordForm));
    const button = submitButton("Update");
    assertIdle(button, "Update");
    await submit(button);
    assertPending(button, "Update");
  });

  test("a pending delete-account confirmation keeps Delete hidden with the spinner", async () => {
    await render(createElement(DeleteAccount));
    await openDialog();
    const button = submitButton("Delete");
    assert.equal(button.getAttribute("data-slot"), "alert-dialog-action");
    assertIdle(button, "Delete");
    await submit(button);
    assertPending(button, "Delete");
  });

  test("a pending Delete recipe confirmation keeps its label hidden with the spinner", async () => {
    await render(createElement(DeleteRecipeButton, { recipeId: 12 }));
    await openDialog();
    const button = submitButton("Delete");
    assert.equal(button.getAttribute("data-slot"), "alert-dialog-action");
    assertIdle(button, "Delete");
    await submit(button);
    assertPending(button, "Delete");
  });

  test("a pending Sign in button keeps its label hidden with the spinner", async () => {
    await render(createElement(AuthForm, { mode: "sign-in" }));
    const button = submitButton("Sign in");
    assertIdle(button, "Sign in");
    await submit(button);
    assertPending(button, "Sign in");
  });

  test("a pending Sign up button keeps its label hidden with the spinner", async () => {
    await render(createElement(AuthForm, { mode: "sign-up" }));
    const button = submitButton("Sign up");
    assertIdle(button, "Sign up");
    await submit(button);
    assertPending(button, "Sign up");
  });

  test("a pending Send reset link button keeps its label hidden with the spinner", async () => {
    await render(createElement(ForgotPasswordForm));
    const button = submitButton("Send reset link");
    assertIdle(button, "Send reset link");
    await submit(button);
    assertPending(button, "Send reset link");
  });

  test("a pending reset-password button keeps Update password hidden with the spinner", async () => {
    await render(createElement(ResetPasswordForm, { token: "reset-token" }));
    const button = submitButton("Update password");
    assertIdle(button, "Update password");
    await submit(button);
    assertPending(button, "Update password");
  });
});
