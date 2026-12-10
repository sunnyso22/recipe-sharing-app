import assert from "node:assert/strict";

import { beforeEach, describe, mock, test } from "bun:test";
import { createElement, Fragment } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import { installHappyDom } from "@/lib/test/install-happy-dom";

installHappyDom("http://localhost/recipes/new");

let pathname = "/recipes/new";

const queuedCookies: { name: string; value: string }[] = [];

mock.module("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({
    push: () => undefined,
    replace: () => undefined,
    refresh: () => undefined,
  }),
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

const { AppToaster } = await import("@/components/app-toaster");
const { queueToast } = await import("@/lib/toast");
const { usePathname } = await import("next/navigation");
const { toast } = await import("sonner");

const recipeCreated = "Recipe created.";

const Page = () => {
  const path = usePathname();
  return createElement("h1", null, path);
};

let root: Root | null = null;

const renderToaster = async () => {
  if (!root) {
    const container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  }

  await act(async () => {
    root?.render(
      createElement(
        Fragment,
        null,
        createElement(AppToaster),
        createElement(Page),
      ),
    );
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

describe("queued toast on client navigation", () => {
  beforeEach(async () => {
    pathname = "/recipes/new";
    queuedCookies.length = 0;

    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }

    toast.dismiss();
    clearDocumentCookies();
    document.body.replaceChildren();
  });

  test("a toast queued while the page is open appears after the path changes", async () => {
    await renderToaster();
    assert.equal(document.querySelector("h1")?.textContent, "/recipes/new");
    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);

    await queueToast(recipeCreated);
    assert.equal(document.querySelectorAll("[data-sonner-toast]").length, 0);

    pathname = "/recipes/12";
    await renderToaster();
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });

    assert.equal(document.querySelector("h1")?.textContent, "/recipes/12");
    const toasts = document.querySelectorAll("[data-sonner-toast]");
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0]?.textContent?.includes(recipeCreated), true);
  });
});
