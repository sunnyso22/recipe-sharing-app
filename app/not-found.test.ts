import assert from "node:assert/strict";

import { test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const { default: NotFound, metadata } = await import("@/app/not-found");

test("an unknown address shows Page not found with Back home", () => {
  assert.equal(metadata.title, "Page not found");

  const html = renderToStaticMarkup(createElement(NotFound));

  assert.match(html, /<h1\b[^>]*>Page not found<\/h1>/);
  assert.equal(html.includes("That page is not part of Cookery."), true);
  assert.match(html, /href="\/"/);
  assert.match(html, />\s*Back home\s*</);
  assert.equal(html.includes("Recipe not found"), false);
  assert.equal(html.includes("Cookbook not found"), false);
});
