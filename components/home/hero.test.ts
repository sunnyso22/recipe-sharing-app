import assert from "node:assert/strict";

import { test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { HomeHero } from "@/components/home/hero";

test("Tonight's table keeps the placeholder picture", () => {
  const html = renderToStaticMarkup(createElement(HomeHero));
  const alt = "A plated dish from the Cookery collection";
  const altAt = html.indexOf(`alt="${alt}"`);

  assert.match(html, /Tonight(?:&#x27;|')s table/);
  assert.ok(altAt >= 0);

  const tagStart = html.lastIndexOf("<img", altAt);
  const tagEnd = html.indexOf(">", altAt);
  const tag = html.slice(tagStart, tagEnd + 1);

  assert.match(tag, /recipe-placeholder\.jpg/);
  assert.equal(/\/recipes\/\d+\/image/.test(html), false);
});
