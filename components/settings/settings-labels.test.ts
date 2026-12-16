import assert from "node:assert/strict";

import { mock, test } from "bun:test";
import { createElement } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";

import { installHappyDom } from "@/lib/test/install-happy-dom";

installHappyDom();

mock.module("@/app/settings/actions", () => ({
  updateNameAction: async () => ({
    status: "idle",
    message: "",
    values: {},
  }),
  updatePasswordAction: async () => ({
    status: "idle",
    message: "",
    values: {},
  }),
  deleteAccountAction: async () => ({
    status: "idle",
    message: "",
    values: {},
  }),
}));

const { DeleteAccount } = await import("@/components/settings/delete-account");
const { ProfileForm } = await import("@/components/settings/profile-form");
const { PasswordForm } = await import("@/components/settings/password-form");

const buttonText = (html: string) => {
  return html.replace(/<[^>]+>/g, "").trim();
};

const buttons = (html: string) => {
  return [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(
    (match) => ({
      submit: /\btype="submit"/.test(match[1] ?? ""),
      text: buttonText(match[2] ?? ""),
    }),
  );
};

const submitLabel = (html: string) => {
  const submit = buttons(html).find((button) => button.submit);
  assert.ok(submit, "submit button");
  return submit.text;
};

test("the settings display name button says Save", () => {
  const html = renderToStaticMarkup(
    createElement(ProfileForm, {
      name: "Ada Lovelace",
      email: "ada@example.com",
    }),
  );

  assert.equal(submitLabel(html), "Save");
});

test("the settings password button says Update", () => {
  const html = renderToStaticMarkup(createElement(PasswordForm));

  assert.equal(submitLabel(html), "Update");
});

test("the settings delete account buttons say Delete", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(DeleteAccount));
  });

  const trigger = document.querySelector("[data-slot='alert-dialog-trigger']");
  assert.ok(trigger instanceof HTMLElement);
  assert.equal(trigger.textContent?.trim(), "Delete");

  await act(async () => {
    trigger.click();
  });

  const confirm = document.querySelector("[data-slot='alert-dialog-action']");
  assert.ok(confirm instanceof HTMLButtonElement);
  assert.equal(confirm.textContent?.trim(), "Delete");
});

test("the settings heading stays Delete account", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(DeleteAccount));
  });

  assert.equal(document.querySelector("h2")?.textContent, "Delete account");
});
