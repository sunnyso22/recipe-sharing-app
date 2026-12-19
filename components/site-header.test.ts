import assert from "node:assert/strict";

import { beforeEach, describe, mock, test } from "bun:test";
import { act, createElement, Suspense } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";

import { installHappyDom } from "@/lib/test/install-happy-dom";
import { materializeServer } from "@/lib/test/materialize-server";

installHappyDom();

const page: { pathname: string | null; search: string } = {
  pathname: null,
  search: "",
};

let sessionLoading = true;
let signedInName: string | null = null;
let sessionRejected = false;
let signedOut = false;

const addressUnavailable = () => {
  throw new Promise(() => {});
};

mock.module("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  usePathname: () => {
    if (page.pathname === null) {
      addressUnavailable();
    }

    return page.pathname;
  },
  useSearchParams: () => {
    if (page.pathname === null) {
      addressUnavailable();
    }

    return new URLSearchParams(page.search);
  },
}));

mock.module("next/cache", () => ({
  io: async () => {
    if (sessionLoading) {
      await new Promise(() => {});
    }
  },
}));

mock.module("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
    getAll: () => [],
    has: () => false,
  }),
  headers: async () => new Headers(),
}));

const existingRecipes = new Set(["42"]);
const existingCookbooks = new Set(["user_ada", "user_other"]);

mock.module("@/db/queries/recipes", () => ({
  getRecipeByParam: async (id: string) => {
    return existingRecipes.has(id) ? { id: Number(id) } : null;
  },
}));

mock.module("@/db/queries/accounts", () => ({
  getCookbookOwner: async (userId: string) => {
    return existingCookbooks.has(userId)
      ? { id: userId, displayName: "Owner" }
      : null;
  },
}));

mock.module("@/lib/auth/auth", () => ({
  auth: {
    api: {
      getSession: async () => {
        if (sessionRejected) {
          throw new Error("does not match either");
        }

        if (!signedInName) {
          return null;
        }

        return {
          user: {
            id: "user_ada",
            email: "ada@example.com",
            emailVerified: true,
            name: signedInName,
          },
        };
      },
      signInEmail: async () => ({}),
      signOut: async () => {
        signedOut = true;
      },
    },
  },
}));

const { SiteHeader } = await import("@/components/site-header");
const { LoginForm } = await import("@/app/login/page");
const { signInAction, signOutAction } = await import("@/app/login/actions");
const { initialAuthFormState } = await import("@/lib/auth/form");

const headerHtml = () => {
  return renderToStaticMarkup(createElement(SiteHeader));
};

const settledHeader = async () => {
  const stream = await renderToReadableStream(createElement(SiteHeader));
  await stream.allReady;
  return new Response(stream).text();
};

const signInHref = (slot: string) => {
  const href = slot.match(/<a\b[^>]*href="([^"]*)"[^>]*>Sign in<\/a>/)?.[1];
  assert.ok(href);
  return href;
};

const signInSlot = (html: string) => {
  const nav = html.match(
    /<nav aria-label="Main"[^>]*>([\s\S]*?)<\/nav>/,
  )?.[1];
  assert.ok(nav);
  const exploreLabel = ">Explore</a>";
  const exploreAt = nav.lastIndexOf(exploreLabel);
  assert.ok(exploreAt >= 0);
  const anchorAt = nav.lastIndexOf("<a", exploreAt);
  const exploreLink = nav.slice(anchorAt, exploreAt + exploreLabel.length);
  assert.equal(exploreLink.match(/\bhref="([^"]*)"/)?.[1], "/recipes");
  return nav.slice(exploreAt + exploreLabel.length);
};

const loginFormHtml = async (href: string) => {
  const url = new URL(href, "http://localhost");
  const searchParams: Record<string, string> = {};

  for (const [key, value] of url.searchParams) {
    searchParams[key] = value;
  }

  const stream = await renderToReadableStream(
    createElement(
      Suspense,
      null,
      createElement(LoginForm, {
        searchParams: Promise.resolve(searchParams),
      }),
    ),
  );
  await stream.allReady;
  return new Response(stream).text();
};

const hiddenField = (html: string, name: string) => {
  const input = html.match(
    new RegExp(`<input\\b(?=[^>]*\\bname="${name}")[^>]*>`),
  )?.[0];

  if (!input) {
    return null;
  }

  const value = input.match(/\bvalue="([^"]*)"/)?.[1];
  assert.ok(value !== undefined);
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">");
};

const signInFromForm = async (html: string) => {
  const data = new FormData();
  data.set("email", "ada@example.com");
  data.set("password", "longpass");
  const returnPath = hiddenField(html, "next");

  if (returnPath !== null) {
    data.set("next", returnPath);
  }

  try {
    await signInAction(initialAuthFormState, data);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";

    if (message.startsWith("NEXT_REDIRECT:")) {
      return message.slice("NEXT_REDIRECT:".length);
    }

    throw error;
  }

  assert.fail("signing in did not open a page");
};

const signInFromHeader = async () => {
  const href = signInHref(signInSlot(await settledHeader()));
  const form = await loginFormHtml(href);
  const returnPath = hiddenField(form, "next");

  return {
    href,
    returnPath,
    opened: await signInFromForm(form),
  };
};

const pagesWithoutAReturnPath = [
  { pathname: "/", search: "" },
  { pathname: "/login", search: "" },
  { pathname: "/signup", search: "" },
  { pathname: "/forgot-password", search: "" },
  { pathname: "/reset-password", search: "token=abc" },
];

let headerRoot: Root | null = null;

const mountHeader = async () => {
  if (headerRoot) {
    await act(async () => {
      headerRoot?.unmount();
    });
    headerRoot = null;
  }

  document.body.replaceChildren();
  const header = await materializeServer(createElement(SiteHeader));
  const container = document.createElement("div");
  document.body.appendChild(container);
  headerRoot = createRoot(container);

  await act(async () => {
    headerRoot?.render(header);
  });
};

const openAccountMenu = async () => {
  const trigger = document.querySelector("[data-slot='dropdown-menu-trigger']");
  assert.ok(trigger instanceof HTMLButtonElement);

  // Base UI opens this menu on mousedown. Happy DOM's click() does not fire one.
  await act(async () => {
    trigger.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
    );
    trigger.click();
  });
};

// Earlier tests server-render this menu. Opening it in the DOM then warns
// that two renderers touched its context. The href below is still the opened menu.
const withoutRendererWarning = async (run: () => Promise<void>) => {
  const reportError = console.error;
  console.error = (...args: unknown[]) => {
    const message = args.map(String).join(" ");

    if (message.includes("multiple renderers concurrently")) {
      return;
    }

    reportError(...args);
  };

  try {
    await run();
  } finally {
    console.error = reportError;
  }
};

describe("header Sign in", () => {
  beforeEach(async () => {
    page.pathname = null;
    page.search = "";
    sessionLoading = true;
    signedInName = null;
    sessionRejected = false;
    signedOut = false;

    if (headerRoot) {
      await act(async () => {
        headerRoot?.unmount();
      });
      headerRoot = null;
    }

    document.body.replaceChildren();
  });

  test("before the page is known, the header offers no Sign in", () => {
    const slot = signInSlot(headerHtml());

    assert.equal(slot.includes("Sign in"), false);
    assert.equal(/<a\b/.test(slot), false);
    assert.match(slot, /aria-hidden="true"/);
    assert.match(slot, /animate-pulse/);
  });

  test("a signed-out cookbook search links back to that search", async () => {
    page.pathname = "/cookbook";
    page.search = "q=soup";
    sessionLoading = false;

    assert.equal(
      signInHref(signInSlot(await settledHeader())),
      "/login?next=%2Fcookbook%3Fq%3Dsoup",
    );
  });

  test("a signed-out public recipe links back to that recipe", async () => {
    page.pathname = "/recipes/42";
    page.search = "";
    sessionLoading = false;

    assert.equal(
      signInHref(signInSlot(await settledHeader())),
      "/login?next=%2Frecipes%2F42",
    );
  });

  test("home, sign-in, sign-up, forgot password, and reset password open sign-in with no return path", async () => {
    sessionLoading = false;

    for (const current of pagesWithoutAReturnPath) {
      page.pathname = current.pathname;
      page.search = current.search;
      assert.equal(signInHref(signInSlot(await settledHeader())), "/login");
    }
  });

  test("while the session is still loading, Sign in already carries the page", () => {
    page.pathname = "/cookbook";
    page.search = "q=soup";

    assert.equal(
      signInHref(signInSlot(headerHtml())),
      "/login?next=%2Fcookbook%3Fq%3Dsoup",
    );

    page.pathname = "/";
    page.search = "";

    assert.equal(signInHref(signInSlot(headerHtml())), "/login");
  });

  test("signing in from a cookbook search opens that search", async () => {
    page.pathname = "/cookbook";
    page.search = "q=soup";
    sessionLoading = false;

    const { href, returnPath, opened } = await signInFromHeader();
    assert.equal(href, "/login?next=%2Fcookbook%3Fq%3Dsoup");
    assert.equal(returnPath, "/cookbook?q=soup");
    assert.equal(opened, "/cookbook?q=soup");
  });

  test("signing in from a public recipe opens that recipe", async () => {
    page.pathname = "/recipes/42";
    page.search = "";
    sessionLoading = false;

    const { href, returnPath, opened } = await signInFromHeader();
    assert.equal(href, "/login?next=%2Frecipes%2F42");
    assert.equal(returnPath, "/recipes/42");
    assert.equal(opened, "/recipes/42");
  });

  test("signing in from home, sign-in, sign-up, forgot password, or reset password opens home", async () => {
    sessionLoading = false;

    for (const current of pagesWithoutAReturnPath) {
      page.pathname = current.pathname;
      page.search = current.search;

      const { href, returnPath, opened } = await signInFromHeader();
      assert.equal(href, "/login");
      assert.equal(returnPath, null);
      assert.equal(opened, "/");
    }
  });

  test("the sign-in page for a cookbook search keeps that search on the form", async () => {
    page.pathname = "/login";
    page.search = "next=%2Fcookbook%3Fq%3Dsoup";
    sessionLoading = false;

    assert.equal(signInHref(signInSlot(await settledHeader())), "/login");

    const form = await loginFormHtml("/login?next=%2Fcookbook%3Fq%3Dsoup");
    assert.equal(hiddenField(form, "next"), "/cookbook?q=soup");
    assert.equal(await signInFromForm(form), "/cookbook?q=soup");
  });

  test("an address outside Cookery opens home", async () => {
    sessionLoading = false;
    page.pathname = "https://evil.example/steal";
    page.search = "";

    const href = signInHref(signInSlot(await settledHeader()));
    assert.equal(href, "/login");

    const form = await loginFormHtml(href);
    assert.equal(form.includes("evil.example"), false);
    assert.equal(await signInFromForm(form), "/");

    page.pathname = "/login";
    page.search = "next=https%3A%2F%2Fevil.example%2Fsteal";

    assert.equal(signInHref(signInSlot(await settledHeader())), "/login");

    const opened = await loginFormHtml(
      "/login?next=https%3A%2F%2Fevil.example%2Fsteal",
    );
    assert.equal(hiddenField(opened, "next"), "/");
    assert.equal(opened.includes("evil.example"), false);
    assert.equal(await signInFromForm(opened), "/");
  });

  test("a signed-in browser shows the display name", async () => {
    page.pathname = "/";
    page.search = "";
    sessionLoading = false;
    signedInName = "Ada Lovelace";

    const slot = signInSlot(await settledHeader());
    assert.equal(slot.includes("Sign in"), false);
    assert.match(slot, /Ada Lovelace/);
  });

  test("Cookbook in the dropdown opens the signed-in user's cookbook", async () => {
    page.pathname = "/";
    page.search = "";
    sessionLoading = false;
    signedInName = "Ada Lovelace";

    await withoutRendererWarning(async () => {
      await mountHeader();
      await openAccountMenu();
    });

    const cookbook = [...document.querySelectorAll("a")].find((anchor) =>
      anchor.textContent?.includes("Cookbook"),
    );
    assert.ok(cookbook);
    assert.equal(cookbook.getAttribute("href"), "/cookbook/user_ada");
  });

  const signOutFromMenu = async () => {
    await withoutRendererWarning(async () => {
      await mountHeader();
      await openAccountMenu();
    });

    const input = document.querySelector("input[name='from']");
    assert.ok(input instanceof HTMLInputElement);
    const data = new FormData();
    data.set("from", input.value);

    try {
      await signOutAction(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";

      if (message.startsWith("NEXT_REDIRECT:")) {
        return {
          from: input.value,
          opened: message.slice("NEXT_REDIRECT:".length),
        };
      }

      throw error;
    }

    assert.fail("signing out did not open a page");
  };

  test("signing out from a cookbook stays on that cookbook, search and page included", async () => {
    page.pathname = "/cookbook/user_other";
    page.search = "q=soup&page=2";
    sessionLoading = false;
    signedInName = "Ada Lovelace";

    const result = await signOutFromMenu();

    assert.equal(signedOut, true);
    assert.equal(result.from, "/cookbook/user_other?q=soup&page=2");
    assert.equal(result.opened, "/cookbook/user_other?q=soup&page=2");
  });

  test("signing out from the viewer's own cookbook stays on that cookbook", async () => {
    page.pathname = "/cookbook/user_ada";
    page.search = "";
    sessionLoading = false;
    signedInName = "Ada Lovelace";

    const result = await signOutFromMenu();

    assert.equal(signedOut, true);
    assert.equal(result.opened, "/cookbook/user_ada");
  });

  test("signing out from home stays on home, search and page included", async () => {
    page.pathname = "/";
    page.search = "q=soup&page=2";
    sessionLoading = false;
    signedInName = "Ada Lovelace";

    const result = await signOutFromMenu();

    assert.equal(signedOut, true);
    assert.equal(result.from, "/?q=soup&page=2");
    assert.equal(result.opened, "/?q=soup&page=2");
  });

  test("signing out from Explore stays on Explore, search and page included", async () => {
    page.pathname = "/recipes";
    page.search = "q=soup&page=2";
    sessionLoading = false;
    signedInName = "Ada Lovelace";

    const result = await signOutFromMenu();

    assert.equal(signedOut, true);
    assert.equal(result.from, "/recipes?q=soup&page=2");
    assert.equal(result.opened, "/recipes?q=soup&page=2");
  });

  test("signing out from a recipe that exists stays on that recipe", async () => {
    page.pathname = "/recipes/42";
    page.search = "";
    sessionLoading = false;
    signedInName = "Ada Lovelace";

    const result = await signOutFromMenu();

    assert.equal(signedOut, true);
    assert.equal(result.opened, "/recipes/42");
  });

  test("signing out from a missing recipe opens home", async () => {
    page.pathname = "/recipes/99";
    page.search = "";
    sessionLoading = false;
    signedInName = "Ada Lovelace";

    const result = await signOutFromMenu();

    assert.equal(signedOut, true);
    assert.equal(result.opened, "/");
  });

  test("signing out from /cookbook with no user id opens home", async () => {
    page.pathname = "/cookbook";
    page.search = "q=soup";
    sessionLoading = false;
    signedInName = "Ada Lovelace";

    const result = await signOutFromMenu();

    assert.equal(signedOut, true);
    assert.equal(result.opened, "/");
  });

  test("signing out from an unknown address opens home", async () => {
    page.pathname = "/missing-page";
    page.search = "";
    sessionLoading = false;
    signedInName = "Ada Lovelace";

    const result = await signOutFromMenu();

    assert.equal(signedOut, true);
    assert.equal(result.opened, "/");
  });

  test("signing out from an unknown cookbook opens home", async () => {
    page.pathname = "/cookbook/user_missing";
    page.search = "q=soup";
    sessionLoading = false;
    signedInName = "Ada Lovelace";

    const result = await signOutFromMenu();

    assert.equal(signedOut, true);
    assert.equal(result.opened, "/");
  });

  test("signing out from bookmarks, settings, a new recipe, or a recipe edit opens home", async () => {
    sessionLoading = false;
    signedInName = "Ada Lovelace";

    for (const current of [
      { pathname: "/bookmarks", search: "q=soup" },
      { pathname: "/settings", search: "" },
      { pathname: "/recipes/new", search: "" },
      { pathname: "/recipes/42/edit", search: "" },
    ]) {
      page.pathname = current.pathname;
      page.search = current.search;
      signedOut = false;

      const result = await signOutFromMenu();

      assert.equal(signedOut, true);
      assert.equal(result.opened, "/");
    }
  });

  test("a cookie the server rejects keeps Sign in for the page", async () => {
    page.pathname = "/cookbook";
    page.search = "q=soup";
    sessionLoading = false;
    sessionRejected = true;

    assert.equal(
      signInHref(signInSlot(await settledHeader())),
      "/login?next=%2Fcookbook%3Fq%3Dsoup",
    );
  });
});
