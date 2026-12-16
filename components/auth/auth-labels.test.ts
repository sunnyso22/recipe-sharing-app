import assert from "node:assert/strict";

import { mock, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("@/app/reset-password/actions", () => ({
  updateRecoveredPasswordAction: async () => ({
    status: "idle",
    message: "",
    fieldErrors: {},
    values: {},
  }),
}));

mock.module("@/app/login/actions", () => ({
  signInAction: async () => ({
    status: "idle",
    message: "",
    fieldErrors: {},
    values: {},
  }),
  signUpAction: async () => ({
    status: "idle",
    message: "",
    fieldErrors: {},
    values: {},
  }),
}));

const { AuthForm } = await import("@/components/auth/auth-form");
const { ResetPasswordForm } = await import(
  "@/components/auth/reset-password-form"
);

const submitLabel = (html: string) => {
  const submit = html.match(
    /<button\b[^>]*\btype="submit"[^>]*>([\s\S]*?)<\/button>/,
  );
  assert.ok(submit, "submit button");
  return submit[1]?.replace(/<[^>]+>/g, "").trim();
};

test("the sign-up button says Sign up", () => {
  const html = renderToStaticMarkup(
    createElement(AuthForm, { mode: "sign-up" }),
  );

  assert.equal(submitLabel(html), "Sign up");
});

test("the sign-up heading stays Create an account", () => {
  const html = renderToStaticMarkup(
    createElement(AuthForm, { mode: "sign-up" }),
  );

  assert.match(html, /<h1\b[^>]*>Create an account<\/h1>/);
});

test("the sign-in link stays Create an account", () => {
  const html = renderToStaticMarkup(
    createElement(AuthForm, { mode: "sign-in" }),
  );
  const link = html.match(/<a\b[^>]*>Create an account<\/a>/);

  assert.ok(link, "Create an account link");
  assert.match(link[0], /href="\/signup"/);
});

test("the reset-password button stays Update password", () => {
  const html = renderToStaticMarkup(
    createElement(ResetPasswordForm, { token: "reset-token" }),
  );

  assert.equal(submitLabel(html), "Update password");
});
