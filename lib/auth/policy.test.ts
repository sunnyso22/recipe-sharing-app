import { describe, expect, test } from "bun:test";

import {
  confirmedSignInMessage,
  decideAuthPage,
  decideGate,
  expiredResetMessage,
  forgotPasswordPath,
  resolveSignedInUser,
  returnPathFor,
  safeReturnPath,
  type SessionLookup,
  type SignedInUser,
  signInHref,
  signOutDestination,
} from "@/lib/auth/policy";

describe("safeReturnPath", () => {
  test("keeps an internal Cookery path with query and hash", () => {
    expect(safeReturnPath("/cookbook?q=soup&tag=quick#top")).toBe(
      "/cookbook?q=soup&tag=quick#top",
    );
  });

  test("sends missing, empty, non-string, or outside-Cookery addresses home", () => {
    expect(safeReturnPath(null)).toBe("/");
    expect(safeReturnPath(undefined)).toBe("/");
    expect(safeReturnPath(123)).toBe("/");
    expect(safeReturnPath({})).toBe("/");
    expect(safeReturnPath(["/cookbook"])).toBe("/");
    expect(safeReturnPath("")).toBe("/");
    expect(safeReturnPath("   ")).toBe("/");
    expect(safeReturnPath("https://evil.example/steal")).toBe("/");
    expect(safeReturnPath("http://localhost/cookbook")).toBe("/");
    expect(safeReturnPath("//evil.example/steal")).toBe("/");
    expect(safeReturnPath("cookbook")).toBe("/");
  });

  test("rejects backslashes, control characters, credentials, overlong paths, and malformed percent-encoding", () => {
    expect(safeReturnPath("/\\evil.example")).toBe("/");
    expect(safeReturnPath("/cookbook\\extra")).toBe("/");
    expect(safeReturnPath("/%5cevil.example")).toBe("/");
    expect(safeReturnPath("/%2f/evil.example")).toBe("/");
    expect(safeReturnPath("\n/cookbook")).toBe("/");
    expect(safeReturnPath("/cookbook\r\nSet-Cookie: a=b")).toBe("/");
    expect(safeReturnPath("/cookbook\u0000")).toBe("/");
    expect(safeReturnPath("/cookbook\u007F")).toBe("/");
    expect(safeReturnPath("/cookbook%0a")).toBe("/");
    expect(safeReturnPath("//user:pass@localhost/cookbook")).toBe("/");
    expect(safeReturnPath(`/${"a".repeat(2047)}`)).toBe(`/${"a".repeat(2047)}`);
    expect(safeReturnPath(`/${"a".repeat(2048)}`)).toBe("/");
    expect(safeReturnPath("/cookbook/%E0%A4%A")).toBe("/");
    expect(safeReturnPath("/cookbook?q=%E0%A4%A")).toBe("/");
  });

  test("rejects sign-in, sign-up, forgot password, and reset password before and after decoding", () => {
    expect(safeReturnPath("/login")).toBe("/");
    expect(safeReturnPath("/login/")).toBe("/");
    expect(safeReturnPath("/login//")).toBe("/");
    expect(safeReturnPath("/login?next=%2Fcookbook")).toBe("/");
    expect(safeReturnPath("/%6cogin")).toBe("/");
    expect(safeReturnPath("/foo/../login")).toBe("/");
    expect(safeReturnPath("/foo/%2e%2e/login")).toBe("/");
    expect(safeReturnPath("/signup")).toBe("/");
    expect(safeReturnPath("/signup/")).toBe("/");
    expect(safeReturnPath("/%73ignup")).toBe("/");
    expect(safeReturnPath("/forgot-password")).toBe("/");
    expect(safeReturnPath("/forgot-password/")).toBe("/");
    expect(safeReturnPath("/forgot-%70assword")).toBe("/");
    expect(safeReturnPath("/reset-password")).toBe("/");
    expect(safeReturnPath("/reset-password?token=abc")).toBe("/");
    expect(safeReturnPath("/reset-%70assword")).toBe("/");
  });
});

describe("returnPathFor and signInHref", () => {
  test("preserves repeated query keys across string, URLSearchParams-like, and record inputs", () => {
    expect(returnPathFor("/cookbook", "?tag=soup&tag=quick&q=broth")).toBe(
      "/cookbook?tag=soup&tag=quick&q=broth",
    );
    expect(returnPathFor("/cookbook", "tag=soup&tag=quick")).toBe(
      "/cookbook?tag=soup&tag=quick",
    );

    const searchParams = new URLSearchParams([
      ["tag", "soup"],
      ["tag", "quick"],
    ]);
    const readonlyLike: Pick<URLSearchParams, "get" | "toString"> = {
      get: (name) => searchParams.get(name),
      toString: () => searchParams.toString(),
    };
    expect(returnPathFor("/cookbook", readonlyLike)).toBe(
      "/cookbook?tag=soup&tag=quick",
    );

    const record: Record<string, string | readonly string[] | undefined> = {
      tag: ["soup", "quick"] as const,
      q: "broth",
      empty: undefined,
    };
    expect(returnPathFor("/cookbook", record)).toBe(
      "/cookbook?tag=soup&tag=quick&q=broth",
    );
  });

  test("omits the query separator when query is empty and accepts a path that already has a query", () => {
    expect(returnPathFor("/cookbook")).toBe("/cookbook");
    expect(returnPathFor("/cookbook", "")).toBe("/cookbook");
    expect(returnPathFor("/cookbook", "?")).toBe("/cookbook");
    expect(returnPathFor("/cookbook", {})).toBe("/cookbook");
    expect(returnPathFor("/recipes/42?tab=notes")).toBe(
      "/recipes/42?tab=notes",
    );
  });

  test("sanitizes unsafe destinations to home and omits next when opening home", () => {
    expect(returnPathFor("https://evil.example/steal", { q: "1" })).toBe("/");
    expect(returnPathFor("/login", { next: "/cookbook" })).toBe("/");
    expect(signInHref("/")).toBe("/login");
    expect(signInHref("/login")).toBe("/login");
    expect(signInHref("/signup")).toBe("/login");
    expect(signInHref("/forgot-password")).toBe("/login");
    expect(signInHref("/reset-password", "token=abc")).toBe("/login");
    expect(signInHref("https://evil.example/steal")).toBe("/login");
  });

  test("encodes a valid return path with repeated query keys into the sign-in href", () => {
    expect(signInHref("/cookbook", { q: "soup", tag: ["a", "b"] })).toBe(
      "/login?next=%2Fcookbook%3Fq%3Dsoup%26tag%3Da%26tag%3Db",
    );
    expect(signInHref("/recipes/42")).toBe("/login?next=%2Frecipes%2F42");
    expect(signInHref("/", "q=soup")).toBe("/login?next=%2F%3Fq%3Dsoup");
  });
});

describe("resolveSignedInUser", () => {
  test("returns id, email, and display name for a verified user", async () => {
    let seenCookie: string | null = null;
    const lookupSession: SessionLookup = async (headers) => {
      seenCookie = headers.get("cookie");
      return {
        user: {
          id: "user_ada",
          email: "ada@example.com",
          name: "Ada Lovelace",
          emailVerified: true,
        },
      };
    };

    const user = await resolveSignedInUser(
      new Headers({ cookie: "better-auth.session_token=valid" }),
      lookupSession,
    );

    expect(seenCookie).toBe("better-auth.session_token=valid");
    expect(user).toEqual({
      id: "user_ada",
      email: "ada@example.com",
      name: "Ada Lovelace",
    });
  });

  test("treats an unverified user or missing session as signed out", async () => {
    const unverifiedLookup: SessionLookup = async () => ({
      user: {
        id: "user_grace",
        email: "grace@example.com",
        name: "Grace Hopper",
        emailVerified: false,
      },
    });
    const emptyLookup: SessionLookup = async () => null;

    expect(await resolveSignedInUser(new Headers(), unverifiedLookup)).toBeNull();
    expect(await resolveSignedInUser(new Headers(), emptyLookup)).toBeNull();
  });

  test("normalizes cookie signature mismatch errors to signed out", async () => {
    const rejectedLookup: SessionLookup = async () => {
      throw new Error("Cookie signature does not match either secret");
    };

    expect(await resolveSignedInUser(new Headers(), rejectedLookup)).toBeNull();
  });

  test("rethrows unexpected lookup errors", async () => {
    const failure = new Error("database unreachable");
    const brokenLookup: SessionLookup = async () => {
      throw failure;
    };

    await expect(
      resolveSignedInUser(new Headers(), brokenLookup),
    ).rejects.toBe(failure);

    const nonErrorLookup: SessionLookup = async () => {
      throw "does not match either";
    };

    await expect(
      resolveSignedInUser(new Headers(), nonErrorLookup),
    ).rejects.toBe("does not match either");
  });
});

const signedInAda: SignedInUser = {
  id: "user_ada",
  email: "ada@example.com",
  name: "Ada Lovelace",
};

describe("decideAuthPage", () => {
  test("sends a signed-in browser on sign-in to a safe return path or home", () => {
    expect(
      decideAuthPage("/login", signedInAda, { next: "/cookbook?q=soup" }),
    ).toEqual({
      action: "redirect",
      location: "/cookbook?q=soup",
    });
    expect(
      decideAuthPage(
        "/login",
        signedInAda,
        new URLSearchParams("next=%2Fbookmarks%3Ftag%3Dfast%26tag%3Dveg"),
      ),
    ).toEqual({
      action: "redirect",
      location: "/bookmarks?tag=fast&tag=veg",
    });
    expect(
      decideAuthPage("/login", signedInAda, "?next=%2Frecipes%2F42"),
    ).toEqual({
      action: "redirect",
      location: "/recipes/42",
    });
    expect(decideAuthPage("/login", signedInAda)).toEqual({
      action: "redirect",
      location: "/",
    });
    expect(
      decideAuthPage("/login", signedInAda, {
        next: "https://evil.example/steal",
      }),
    ).toEqual({
      action: "redirect",
      location: "/",
    });
  });

  test("renders sign-in for a signed-out browser with undefined when no return path was requested and sanitized string when present", () => {
    expect(decideAuthPage("/login", null)).toEqual({
      action: "render",
      returnPath: undefined,
    });
    expect(decideAuthPage("/login", null, {})).toEqual({
      action: "render",
      returnPath: undefined,
    });
    expect(decideAuthPage("/login", null, { next: "/cookbook?q=soup" })).toEqual(
      {
        action: "render",
        returnPath: "/cookbook?q=soup",
      },
    );
    expect(
      decideAuthPage("/login", null, { next: ["/cookbook", "/bookmarks"] }),
    ).toEqual({
      action: "render",
      returnPath: "/cookbook",
    });
    expect(
      decideAuthPage("/login", null, { next: "https://evil.example/steal" }),
    ).toEqual({
      action: "render",
      returnPath: "/",
    });
    expect(decideAuthPage("/login", null, { next: "" })).toEqual({
      action: "render",
      returnPath: "/",
    });
  });

  test("always sends a signed-in browser on sign-up home and renders sign-up with no return path when signed out", () => {
    expect(
      decideAuthPage("/signup", signedInAda, { next: "/cookbook" }),
    ).toEqual({
      action: "redirect",
      location: "/",
    });
    expect(decideAuthPage("/signup", null, { next: "/cookbook" })).toEqual({
      action: "render",
      returnPath: undefined,
    });
  });

  test("sends a signed-in browser on forgot password home even when a return path is present", () => {
    expect(
      decideAuthPage("/forgot-password", signedInAda, { next: "/cookbook" }),
    ).toEqual({
      action: "redirect",
      location: "/",
    });
  });

  test("sends a signed-in browser on reset password home even when a return path is present", () => {
    expect(
      decideAuthPage("/reset-password", signedInAda, {
        next: "/cookbook",
        token: "live-token",
      }),
    ).toEqual({
      action: "redirect",
      location: "/",
    });
  });
});

const verifiedSessionLookup: SessionLookup = async () => ({
  user: {
    ...signedInAda,
    emailVerified: true,
  },
});

describe("decideGate", () => {
  test("redirects protected paths without calling session lookup when no cookie is present", async () => {
    let lookups = 0;
    const countingLookup: SessionLookup = async () => {
      lookups += 1;
      return null;
    };

    const protectedPaths = [
      {
        pathname: "/cookbook/user_sunny/notes",
        location:
          "/login?next=%2Fcookbook%2Fuser_sunny%2Fnotes%3Ftag%3Dsoup%26tag%3Dquick",
      },
      {
        pathname: "/bookmarks",
        location: "/login?next=%2Fbookmarks%3Ftag%3Dsoup%26tag%3Dquick",
      },
      {
        pathname: "/bookmarks/",
        location: "/login?next=%2Fbookmarks%3Ftag%3Dsoup%26tag%3Dquick",
      },
      {
        pathname: "/bookmarks/saved",
        location: "/login?next=%2Fbookmarks%2Fsaved%3Ftag%3Dsoup%26tag%3Dquick",
      },
      {
        pathname: "/settings",
        location: "/login?next=%2Fsettings%3Ftag%3Dsoup%26tag%3Dquick",
      },
      {
        pathname: "/settings/",
        location: "/login?next=%2Fsettings%3Ftag%3Dsoup%26tag%3Dquick",
      },
      {
        pathname: "/settings/profile",
        location:
          "/login?next=%2Fsettings%2Fprofile%3Ftag%3Dsoup%26tag%3Dquick",
      },
      {
        pathname: "/recipes/new",
        location: "/login?next=%2Frecipes%2Fnew%3Ftag%3Dsoup%26tag%3Dquick",
      },
      {
        pathname: "/recipes/new/",
        location: "/login?next=%2Frecipes%2Fnew%3Ftag%3Dsoup%26tag%3Dquick",
      },
      {
        pathname: "/recipes/42/edit",
        location:
          "/login?next=%2Frecipes%2F42%2Fedit%3Ftag%3Dsoup%26tag%3Dquick",
      },
      {
        pathname: "/recipes/42/edit/",
        location:
          "/login?next=%2Frecipes%2F42%2Fedit%3Ftag%3Dsoup%26tag%3Dquick",
      },
    ];

    for (const { pathname, location } of protectedPaths) {
      const decision = await decideGate(
        {
          pathname,
          search: "?tag=soup&tag=quick",
          headers: new Headers(),
          hasCookie: false,
        },
        countingLookup,
      );

      expect(decision).toEqual({
        action: "redirect",
        location,
      });
    }

    expect(lookups).toBe(0);
  });

  test("allows a cookbook named by a user id without sending a signed-out browser to sign-in", async () => {
    let lookups = 0;
    const countingLookup: SessionLookup = async () => {
      lookups += 1;
      return null;
    };

    for (const pathname of [
      "/cookbook/user_sunny",
      "/cookbook/user_sunny/",
      "/cookbook/drafts",
      "/cookbook/drafts/",
    ]) {
      const decision = await decideGate(
        {
          pathname,
          search: "?q=soup",
          headers: new Headers(),
          hasCookie: false,
        },
        countingLookup,
      );

      expect(decision).toEqual({ action: "allow" });
    }

    expect(lookups).toBe(0);
  });

  test("allows /cookbook with no user id without sending a signed-out browser to sign-in", async () => {
    let lookups = 0;
    const countingLookup: SessionLookup = async () => {
      lookups += 1;
      return null;
    };

    for (const pathname of ["/cookbook", "/cookbook/"]) {
      const decision = await decideGate(
        {
          pathname,
          search: "?q=soup",
          headers: new Headers(),
          hasCookie: false,
        },
        countingLookup,
      );

      expect(decision).toEqual({ action: "allow" });
    }

    const rejectedLookup: SessionLookup = async () => {
      throw new Error("Signature does not match either secret");
    };
    const rejected = await decideGate(
      {
        pathname: "/cookbook/",
        search: "?q=soup&tag=a&tag=b",
        headers: new Headers({ cookie: "session=bad" }),
        hasCookie: true,
      },
      rejectedLookup,
    );

    expect(rejected).toEqual({ action: "allow" });
    expect(lookups).toBe(0);
  });

  test("allows sign-in, sign-up, forgot password, and reset password without calling session lookup when no cookie is present", async () => {
    let lookups = 0;
    const countingLookup: SessionLookup = async () => {
      lookups += 1;
      return null;
    };

    for (const pathname of [
      "/login",
      "/login/",
      "/signup",
      "/signup/",
      "/forgot-password",
      "/forgot-password/",
      "/reset-password",
      "/reset-password/",
    ]) {
      const decision = await decideGate(
        {
          pathname,
          search: "?next=%2Fcookbook",
          headers: new Headers(),
          hasCookie: false,
        },
        countingLookup,
      );

      expect(decision).toEqual({ action: "allow" });
    }

    expect(lookups).toBe(0);
  });

  test("verifies a present cookie on protected paths and sends rejected or unverified browsers to sign-in with query preserved", async () => {
    const allowed = await decideGate(
      {
        pathname: "/recipes/42/edit/",
        search: "?from=cookbook",
        headers: new Headers({ cookie: "session=valid" }),
        hasCookie: true,
      },
      verifiedSessionLookup,
    );
    expect(allowed).toEqual({ action: "allow" });

    const rejectedLookup: SessionLookup = async () => {
      throw new Error("Signature does not match either secret");
    };
    const rejected = await decideGate(
      {
        pathname: "/cookbook/user/extra",
        search: "?q=soup&tag=a&tag=b",
        headers: new Headers({ cookie: "session=bad" }),
        hasCookie: true,
      },
      rejectedLookup,
    );
    expect(rejected).toEqual({
      action: "redirect",
      location:
        "/login?next=%2Fcookbook%2Fuser%2Fextra%3Fq%3Dsoup%26tag%3Da%26tag%3Db",
    });

    const unverifiedLookup: SessionLookup = async () => ({
      user: {
        ...signedInAda,
        emailVerified: false,
      },
    });
    const unverified = await decideGate(
      {
        pathname: "/settings",
        search: "",
        headers: new Headers({ cookie: "session=unverified" }),
        hasCookie: true,
      },
      unverifiedLookup,
    );
    expect(unverified).toEqual({
      action: "redirect",
      location: "/login?next=%2Fsettings",
    });

    const missingSessionLookup: SessionLookup = async () => null;
    const missingSession = await decideGate(
      {
        pathname: "/bookmarks",
        search: "?q=cake",
        headers: new Headers({ cookie: "session=unknown" }),
        hasCookie: true,
      },
      missingSessionLookup,
    );
    expect(missingSession).toEqual({
      action: "redirect",
      location: "/login?next=%2Fbookmarks%3Fq%3Dcake",
    });

    const newRecipeMissingSession = await decideGate(
      {
        pathname: "/recipes/new",
        search: "?draft=1",
        headers: new Headers({ cookie: "session=unknown" }),
        hasCookie: true,
      },
      missingSessionLookup,
    );
    expect(newRecipeMissingSession).toEqual({
      action: "redirect",
      location: "/login?next=%2Frecipes%2Fnew%3Fdraft%3D1",
    });

    const editRecipeRejected = await decideGate(
      {
        pathname: "/recipes/42/edit",
        search: "?from=cookbook",
        headers: new Headers({ cookie: "session=bad" }),
        hasCookie: true,
      },
      rejectedLookup,
    );
    expect(editRecipeRejected).toEqual({
      action: "redirect",
      location: "/login?next=%2Frecipes%2F42%2Fedit%3Ffrom%3Dcookbook",
    });
  });

  test("verifies a present cookie on sign-in, sign-up, forgot password, and reset password", async () => {
    expect(
      await decideGate(
        {
          pathname: "/login/",
          search: "?next=%2Fcookbook%3Fq%3Dsoup",
          headers: new Headers({ cookie: "session=valid" }),
          hasCookie: true,
        },
        verifiedSessionLookup,
      ),
    ).toEqual({
      action: "redirect",
      location: "/cookbook?q=soup",
    });

    expect(
      await decideGate(
        {
          pathname: "/signup/",
          search: "?next=%2Fcookbook",
          headers: new Headers({ cookie: "session=valid" }),
          hasCookie: true,
        },
        verifiedSessionLookup,
      ),
    ).toEqual({
      action: "redirect",
      location: "/",
    });

    expect(
      await decideGate(
        {
          pathname: "/forgot-password",
          search: "",
          headers: new Headers({ cookie: "session=valid" }),
          hasCookie: true,
        },
        verifiedSessionLookup,
      ),
    ).toEqual({
      action: "redirect",
      location: "/",
    });

    expect(
      await decideGate(
        {
          pathname: "/reset-password",
          search: "?token=live-token",
          headers: new Headers({ cookie: "session=valid" }),
          hasCookie: true,
        },
        verifiedSessionLookup,
      ),
    ).toEqual({
      action: "redirect",
      location: "/",
    });

    const rejectedLookup: SessionLookup = async () => {
      throw new Error("does not match either");
    };
    expect(
      await decideGate(
        {
          pathname: "/login",
          search: "?next=%2Fcookbook",
          headers: new Headers({ cookie: "session=bad" }),
          hasCookie: true,
        },
        rejectedLookup,
      ),
    ).toEqual({ action: "allow" });

    expect(
      await decideGate(
        {
          pathname: "/forgot-password",
          search: "",
          headers: new Headers({ cookie: "session=bad" }),
          hasCookie: true,
        },
        rejectedLookup,
      ),
    ).toEqual({ action: "allow" });

    expect(
      await decideGate(
        {
          pathname: "/reset-password",
          search: "?token=live-token",
          headers: new Headers({ cookie: "session=bad" }),
          hasCookie: true,
        },
        rejectedLookup,
      ),
    ).toEqual({ action: "allow" });

    const unverifiedLookup: SessionLookup = async () => ({
      user: {
        ...signedInAda,
        emailVerified: false,
      },
    });
    expect(
      await decideGate(
        {
          pathname: "/forgot-password",
          search: "",
          headers: new Headers({ cookie: "session=unverified" }),
          hasCookie: true,
        },
        unverifiedLookup,
      ),
    ).toEqual({ action: "allow" });
    expect(
      await decideGate(
        {
          pathname: "/reset-password",
          search: "?token=live-token",
          headers: new Headers({ cookie: "session=unverified" }),
          hasCookie: true,
        },
        unverifiedLookup,
      ),
    ).toEqual({ action: "allow" });
  });

  test("allows public non-auth pages without calling session lookup even when a cookie is present", async () => {
    let lookups = 0;
    const countingLookup: SessionLookup = async () => {
      lookups += 1;
      return {
        user: {
          ...signedInAda,
          emailVerified: true,
        },
      };
    };

    const publicPaths = [
      "/",
      "/recipes",
      "/recipes/42",
      "/recipes/42/edit/extra",
      "/cookbook",
      "/cookbook/",
      "/cookbook/user_sunny",
      "/cookbook/user_sunny/",
      "/cookbook/drafts",
      "/cookbook-other",
    ];

    for (const pathname of publicPaths) {
      const decision = await decideGate(
        {
          pathname,
          search: "",
          headers: new Headers({ cookie: "session=valid" }),
          hasCookie: true,
        },
        countingLookup,
      );

      expect(decision).toEqual({ action: "allow" });
    }

    expect(lookups).toBe(0);
  });
});

describe("signOutDestination", () => {
  test("stays on home, including its search and page", () => {
    expect(signOutDestination("/")).toBe("/");
    expect(signOutDestination("/?q=soup&page=2")).toBe("/?q=soup&page=2");
  });

  test("stays on Explore, including its search and page", () => {
    expect(signOutDestination("/recipes")).toBe("/recipes");
    expect(signOutDestination("/recipes?q=soup&page=2")).toBe(
      "/recipes?q=soup&page=2",
    );
  });

  test("stays on a recipe address", () => {
    expect(signOutDestination("/recipes/42")).toBe("/recipes/42");
  });

  test("stays on a cookbook, including its search and page", () => {
    expect(signOutDestination("/cookbook/user_ada?q=soup&page=2")).toBe(
      "/cookbook/user_ada?q=soup&page=2",
    );
    expect(signOutDestination("/cookbook/user_other?q=stew")).toBe(
      "/cookbook/user_other?q=stew",
    );
    expect(signOutDestination("/cookbook/user_ada/")).toBe(
      "/cookbook/user_ada/",
    );
  });

  test("opens home from a session page and any other public page", () => {
    expect(signOutDestination("/bookmarks")).toBe("/");
    expect(signOutDestination("/bookmarks?q=soup")).toBe("/");
    expect(signOutDestination("/settings")).toBe("/");
    expect(signOutDestination("/recipes/new")).toBe("/");
    expect(signOutDestination("/recipes/42/edit")).toBe("/");
    expect(signOutDestination("/cookbook")).toBe("/");
    expect(signOutDestination("/cookbook/")).toBe("/");
    expect(signOutDestination("/cookbook?q=soup")).toBe("/");
    expect(signOutDestination("/cookbook/user/extra")).toBe("/");
    expect(signOutDestination("/missing-page")).toBe("/");
    expect(signOutDestination(null)).toBe("/");
    expect(signOutDestination("https://evil.example/cookbook/user_ada")).toBe(
      "/",
    );
  });
});

describe("policy constants", () => {
  test("exposes live confirmation, reset, and forgot-password values", () => {
    expect(confirmedSignInMessage).toBe("Email confirmed. Sign in to continue.");
    expect(expiredResetMessage).toBe(
      "That reset link is invalid or has expired. Request a new one.",
    );
    expect(forgotPasswordPath).toBe("/forgot-password");
  });
});
