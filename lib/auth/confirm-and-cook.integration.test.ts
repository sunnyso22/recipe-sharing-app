import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, beforeEach, describe, mock, test } from "bun:test";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { NextRequest } from "next/server";
import postgres, { type Sql } from "postgres";

const browsers = new Map<string, Map<string, string>>();
let activeBrowser = "one";
const browserLocation = { pathname: "/", search: "" };

const jar = () => {
  const current = browsers.get(activeBrowser) ?? new Map<string, string>();
  browsers.set(activeBrowser, current);
  return current;
};

const cookieHeader = () => {
  return [...jar()]
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
};

const headerState = () => {
  const host = process.env.TEST_HOST ?? "localhost:3000";
  const headers = new Headers({
    host,
    origin: `http://${host}`,
  });
  const cookie = cookieHeader();

  if (cookie) {
    headers.set("cookie", cookie);
  }

  return headers;
};

const rememberCookie = (name: string, value: string) => {
  if (value.length === 0) {
    jar().delete(name);
    return;
  }

  jar().set(name, value);
};

const nextHeaders = () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = jar().get(name);
      return value === undefined ? undefined : { name, value };
    },
    getAll: () => {
      return [...jar()].map(([name, value]) => ({ name, value }));
    },
    has: (name: string) => jar().has(name),
    set: (name: string, value: string) => {
      rememberCookie(name, value);
    },
    delete: (name: string) => {
      jar().delete(name);
    },
  }),
  headers: async () => headerState(),
});

mock.module("next/headers", nextHeaders);
mock.module("next/headers.js", nextHeaders);

mock.module("next/cache", () => ({
  io: async () => {},
  revalidatePath: () => {},
  revalidateTag: () => {},
  cacheLife: () => {},
  cacheTag: () => {},
}));

mock.module("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  usePathname: () => browserLocation.pathname,
  useRouter: () => ({
    replace: () => {},
  }),
  useSearchParams: () => new URLSearchParams(browserLocation.search),
}));

const postgresBin = () => {
  try {
    const versions = readdirSync("/usr/lib/postgresql").sort().reverse();
    return versions[0]
      ? path.join("/usr/lib/postgresql", versions[0], "bin")
      : null;
  } catch {
    return null;
  }
};

const quoteIdent = (value: string) => {
  return `"${value.replaceAll('"', '""')}"`;
};

const freePort = async () => {
  const server = createServer();
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  return port;
};

const checkYourEmail =
  "Check your email for a link to confirm it and sign in.";

const recipeInput = (title: string) => ({
  title,
  description: "Warm soup",
  ingredients: [{ name: "Onion", quantity: "1" }],
  seasonings: [{ name: "Salt", quantity: "1 tsp" }],
  instructions: [{ description: "Simmer" }],
});

describe("confirm and cook", () => {
  const bin = postgresBin();
  let admin: Sql | null = null;
  let databaseUrl = "";
  let dockerName = "";
  let dataDir = "";
  const stopLocal = () => {
    if (!bin || !dataDir) {
      return;
    }

    execFileSync(path.join(bin, "pg_ctl"), [
      "-D",
      dataDir,
      "-m",
      "immediate",
      "stop",
    ]);
  };

  const useBrowser = (name: string) => {
    activeBrowser = name;
    if (!browsers.has(name)) {
      browsers.set(name, new Map());
    }
  };

  const load = async () => {
    const actions = await import("@/app/login/actions");
    const recipes = await import("@/app/recipes/new/actions");
    const edits = await import("@/app/recipes/[id]/edit/actions");
    const engagement = await import("@/app/recipes/[id]/actions");
    const settings = await import("@/app/settings/actions");
    const confirmRoute = await import("@/app/api/auth/[...all]/route");
    const session = await import("@/lib/auth/session");
    const queries = await import("@/db/queries/recipes");
    const accounts = await import("@/db/queries/accounts");
    const marks = await import("@/db/queries/engagement");
    const mailbox = await import("@/lib/mail/mailbox");
    const gate = await import("@/lib/auth/gate");
    const cookbook = await import("@/app/cookbook/page");
    const recipePage = await import("@/app/recipes/[id]/page");
    const bookmarks = await import("@/app/bookmarks/page");
    const settingsPage = await import("@/app/settings/page");
    const newRecipe = await import("@/app/recipes/new/page");
    const editRecipe = await import("@/app/recipes/[id]/edit/page");
    const authModule = await import("@/lib/auth/auth");
    const form = await import("@/lib/auth/form");
    const resetRequest = await import("@/app/forgot-password/actions");
    const resetPassword = await import("@/app/reset-password/actions");
    const resetPage = await import("@/app/reset-password/page");
    const loginPage = await import("@/app/login/page");
    const signupPage = await import("@/app/signup/page");
    const forgotPage = await import("@/app/forgot-password/page");
    const header = await import("@/components/auth/auth-nav");
    const signInLink = await import("@/components/auth/sign-in-link");

    return {
      ...actions,
      ...recipes,
      ...edits,
      ...engagement,
      ...settings,
      ...confirmRoute,
      ...session,
      ...queries,
      ...accounts,
      ...marks,
      ...mailbox,
      ...gate,
      CookbookList: cookbook.CookbookList,
      RecipeActions: recipePage.RecipeActions,
      BookmarkList: bookmarks.BookmarkList,
      SettingsForms: settingsPage.SettingsForms,
      NewRecipeForm: newRecipe.NewRecipeForm,
      EditRecipeForm: editRecipe.EditRecipeForm,
      ...authModule,
      ...form,
      ...resetRequest,
      ...resetPassword,
      ResetPasswordRequest: resetPage.ResetPasswordRequest,
      LoginForm: loginPage.LoginForm,
      SignupForm: signupPage.SignupForm,
      ForgotPasswordRequest: forgotPage.ForgotPasswordRequest,
      HeaderAccount: header.HeaderAccount,
      HeaderSignIn: signInLink.HeaderSignIn,
    };
  };

  const formData = (fields: Record<string, string>) => {
    const data = new FormData();

    for (const [key, value] of Object.entries(fields)) {
      data.set(key, value);
    }

    return data;
  };

  const redirected = async (run: () => Promise<unknown>) => {
    try {
      return { result: await run(), path: null as string | null };
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("NEXT_REDIRECT:")) {
        return {
          result: null,
          path: error.message.slice("NEXT_REDIRECT:".length),
        };
      }

      throw error;
    }
  };

  const storeResponseCookies = (response: Response) => {
    const cookies =
      typeof response.headers.getSetCookie === "function"
        ? response.headers.getSetCookie()
        : [];

    for (const cookie of cookies) {
      const [pair] = cookie.split(";");
      const separator = pair.indexOf("=");

      if (separator > 0) {
        rememberCookie(pair.slice(0, separator), pair.slice(separator + 1));
      }
    }
  };

  const sessionCookie = () => {
    return [...jar().keys()].find((name) => name.includes("session_token"));
  };

  beforeAll(async () => {
    process.env.BETTER_AUTH_SECRET =
      "cookery-test-secret-0123456789abcdef";
    delete process.env.VERCEL_ENV;
    delete process.env.VERCEL_URL;
    delete process.env.RESEND_API_KEY;

    if (bin) {
      dataDir = mkdtempSync(path.join(tmpdir(), "cookery-auth-"));
      const socketDir = mkdtempSync(path.join(tmpdir(), "cookery-auth-socket-"));
      const port = await freePort();
      execFileSync(path.join(bin, "initdb"), [
        "-D",
        dataDir,
        "--username=postgres",
        "--auth=trust",
        "--no-instructions",
      ]);
      execFileSync(path.join(bin, "pg_ctl"), [
        "-D",
        dataDir,
        "-l",
        path.join(dataDir, "server.log"),
        "-w",
        "start",
        "-o",
        `-p ${port} -k ${socketDir} -c listen_addresses=`,
      ]);
      databaseUrl = `postgres://postgres@/postgres?host=${socketDir}&port=${port}`;
    } else {
      dockerName = `cookery-auth-${process.pid}`;
      execFileSync("docker", ["rm", "-f", dockerName], { stdio: "ignore" });
      execFileSync("docker", [
        "run",
        "-d",
        "--name",
        dockerName,
        "-e",
        "POSTGRES_HOST_AUTH_METHOD=trust",
        "-e",
        "POSTGRES_USER=postgres",
        "-p",
        "127.0.0.1::5432",
        "postgres:17-alpine",
      ]);
      const mapping = execFileSync("docker", ["port", dockerName, "5432"], {
        encoding: "utf8",
      });
      const port = mapping.trim().split(":").pop();
      databaseUrl = `postgres://postgres@127.0.0.1:${port}/postgres`;
    }

    admin = postgres(databaseUrl, { max: 1 });

    for (let attempt = 0; attempt < 40; attempt += 1) {
      try {
        await admin`select 1`;
        break;
      } catch (error) {
        if (attempt === 39) {
          throw error;
        }

        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }

    await admin.unsafe(`
      do $$
      begin
        begin create role anon nologin; exception when duplicate_object then null; end;
        begin create role authenticated nologin; exception when duplicate_object then null; end;
        begin create role authenticator noinherit login; exception when duplicate_object then null; end;
        begin create role service_role nologin; exception when duplicate_object then null; end;
      end $$;
    `);
    await admin.unsafe("grant anon to authenticator");
    await admin.unsafe("grant authenticated to authenticator");
    await admin.unsafe(`create database ${quoteIdent("cookery_confirm")}`);
    const setup = postgres(databaseUrl.replace(/\/postgres(\?|$)/, "/cookery_confirm$1"), {
      max: 1,
    });

    try {
      await setup.unsafe(`
        create schema auth;
        create table auth.users (id uuid primary key);
        create function auth.uid()
        returns uuid
        language sql
        stable
        as $$
          select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
        $$;
      `);
      await migrate(drizzle({ client: setup }), {
        migrationsFolder: path.join(import.meta.dir, "../../drizzle"),
      });
    } finally {
      await setup.end();
    }

    databaseUrl = databaseUrl.replace(/\/postgres(\?|$)/, "/cookery_confirm$1");
    process.env.DATABASE_URL = databaseUrl;
  }, 120_000);

  beforeEach(() => {
    browsers.clear();
    useBrowser("one");
    browserLocation.pathname = "/";
    browserLocation.search = "";
    delete process.env.VERCEL_ENV;
    delete process.env.VERCEL_URL;
    process.env.TEST_HOST = "localhost:3000";
  });

  afterAll(async () => {
    await admin?.end();

    if (dockerName) {
      execFileSync("docker", ["rm", "-f", dockerName], { stdio: "ignore" });
    }

    stopLocal();

    if (dataDir) {
      rmSync(dataDir, { recursive: true, force: true });
    }
  });

  const signUpFields = (
    email: string,
    name = "Ada Lovelace",
    password = "longpass",
  ) => {
    return formData({
      name,
      email,
      password,
      confirmPassword: password,
    });
  };

  const idleSettings = {
    status: "idle" as const,
    message: "",
    values: {},
  };

  const confirmLatest = async (
    app: Awaited<ReturnType<typeof load>>,
    messages: { text: string }[],
  ) => {
    const link = messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
    storeResponseCookies(await app.GET(new Request(link)));
  };

  test("sign-up creates no session and shows one check-your-email screen", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "ada@example.com";
    const state = await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email),
    );

    assert.equal(state.status, "success");
    assert.equal(state.message, checkYourEmail);
    assert.equal(sessionCookie(), undefined);
    assert.equal(await app.getAuthUser(), null);
    assert.equal(mailbox.messages.length, 1);
    assert.equal(mailbox.messages[0]?.to, email);
    mailbox.stop();
  }, 20_000);

  test("rejects an empty display name and a short password", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const emptyName = await app.signUpAction(
      app.initialAuthFormState,
      signUpFields("empty-name@example.com", "  "),
    );
    const shortPassword = await app.signUpAction(
      app.initialAuthFormState,
      signUpFields("short@example.com", "Ada Lovelace", "short"),
    );

    assert.equal(emptyName.status, "error");
    assert.equal(emptyName.message, "Enter a display name.");
    assert.equal(shortPassword.status, "error");
    assert.equal(shortPassword.message, "Use at least 8 characters.");
    assert.equal(mailbox.messages.length, 0);
    mailbox.stop();
  }, 20_000);

  test("keeps one screen and the first password when sign-up is repeated", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "repeat@example.com";
    const first = await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, "Ada Lovelace", "firstpass"),
    );
    const live = await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, "Grace Hopper", "otherpass"),
    );

    assert.equal(first.message, checkYourEmail);
    assert.equal(live.message, checkYourEmail);
    assert.equal(mailbox.messages.length, 1);
    assert.equal(sessionCookie(), undefined);

    const link = mailbox.messages[0]?.text.match(/https?:\/\/\S+/)?.[0];
    assert.ok(link);
    const opened = await app.GET(new Request(link));
    storeResponseCookies(opened);
    assert.equal(opened.status, 302);
    assert.equal(new URL(opened.headers.get("location") ?? "", link).pathname, "/");
    assert.ok(sessionCookie());
    assert.equal((await app.getAuthUser())?.name, "Ada Lovelace");

    await redirected(() => app.signOutAction());
    const original = await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email, password: "firstpass" }),
      ),
    );
    const replaced = await app.signInAction(
      app.initialAuthFormState,
      formData({ email, password: "otherpass" }),
    );

    assert.equal(original.path, "/");
    assert.equal(replaced.message, "Email or password is incorrect.");
    mailbox.stop();
  }, 20_000);

  test("sends a new confirmation only after the previous link expires", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "expired@example.com";
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, "Ada Lovelace", "firstpass"),
    );
    const stale = mailbox.messages[0]?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
    const sql = postgres(databaseUrl, { max: 1 });

    try {
      const [person] = await sql`select id from "user" where email = ${email}`;
      await sql`
        update verification
        set expires_at = timestamp '2000-01-01'
        where identifier = ${`confirm:${person?.id}`}
      `;
    } finally {
      await sql.end();
    }

    const expiredResponse = await app.GET(new Request(stale));
    assert.equal(
      new URL(expiredResponse.headers.get("location") ?? "", stale).pathname,
      "/login",
    );
    assert.equal(sessionCookie(), undefined);

    await new Promise((resolve) => setTimeout(resolve, 1100));
    const again = await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, "Grace Hopper", "otherpass"),
    );

    assert.equal(again.message, checkYourEmail);
    assert.equal(mailbox.messages.length, 2);
    const verified = await app.signUpAction(
      app.initialAuthFormState,
      signUpFields("verified-later@example.com"),
    );
    assert.equal(verified.message, checkYourEmail);
    assert.equal(mailbox.messages.length, 3);
    const fresh = mailbox.messages[1]?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
    assert.notEqual(fresh, stale);
    const staleResponse = await app.GET(new Request(stale));
    assert.equal(
      new URL(staleResponse.headers.get("location") ?? "", stale).pathname,
      "/login",
    );
    assert.equal(sessionCookie(), undefined);

    const freshResponse = await app.GET(new Request(fresh));
    storeResponseCookies(freshResponse);
    assert.equal((await app.getAuthUser())?.name, "Ada Lovelace");
    await redirected(() => app.signOutAction());
    const signedIn = await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email, password: "firstpass" }),
      ),
    );
    assert.equal(signedIn.path, "/");

    const before = mailbox.messages.length;
    const repeatVerified = await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, "Changed", "thirdpass"),
    );
    assert.equal(repeatVerified.message, checkYourEmail);
    assert.equal(mailbox.messages.length, before);
    mailbox.stop();
  }, 30_000);

  test("a failed send leaves no live link and the next sign-up can send", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "failed-send@example.com";
    mailbox.failNextSend();
    const failed = await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, "Ada Lovelace", "firstpass"),
    );
    const sent = await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, "Grace Hopper", "otherpass"),
    );
    const link = mailbox.messages[0]?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
    const opened = await app.GET(new Request(link));
    storeResponseCookies(opened);

    assert.equal(failed.message, checkYourEmail);
    assert.equal(sent.message, checkYourEmail);
    assert.equal(mailbox.messages.length, 1);
    assert.equal((await app.getAuthUser())?.name, "Ada Lovelace");
    await redirected(() => app.signOutAction());
    const original = await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email, password: "firstpass" }),
      ),
    );
    assert.equal(original.path, "/");
    mailbox.stop();
  }, 20_000);

  test("writes the Cookery confirmation and points the link at this environment", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields("local@example.com", "Ada Lovelace"),
    );
    const local = mailbox.messages[0];
    assert.ok(local);
    assert.equal(local.from, "Cookery <noreply@cookery.sunnyso22.dev>");
    assert.equal(local.replyTo, local.from);
    assert.equal(local.subject, "Confirm your email for Cookery");
    assert.equal(local.openTracking, false);
    assert.equal(local.clickTracking, false);
    assert.equal(local.html.includes("<img"), false);
    assert.match(local.html, /Cookery/);
    assert.match(local.html, /#f6f1ea/);
    assert.match(local.html, /#f3eadc/);
    assert.match(local.html, /#44403c/);
    assert.match(local.html, /#8c4a2f/);
    assert.match(local.html, /Hello Ada Lovelace,/);
    assert.match(
      local.html,
      /Verify your email to sign in to Cookery\. This link lasts 10 minutes\./,
    );
    assert.match(local.html, /Confirm and sign in/);
    assert.match(local.text, /Hello Ada Lovelace,/);
    assert.match(
      local.text,
      /Verify your email to sign in to Cookery\. This link lasts 10 minutes\./,
    );
    assert.match(local.text, /^http:\/\/localhost:3000\/api\/auth\/verify-email/m);

    process.env.VERCEL_ENV = "preview";
    process.env.VERCEL_URL = "preview-cookery.vercel.app";
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields("preview@example.com"),
    );
    assert.match(
      mailbox.messages[1]?.text ?? "",
      /^https:\/\/preview-cookery\.vercel\.app\/api\/auth\/verify-email/m,
    );

    process.env.VERCEL_ENV = "production";
    process.env.TEST_HOST = "evil.example";
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields("production@example.com"),
    );
    assert.match(
      mailbox.messages[2]?.text ?? "",
      /^https:\/\/cookery\.sunnyso22\.dev\/api\/auth\/verify-email/m,
    );
    mailbox.stop();
  }, 20_000);

  test("sign-in creates a session only for a verified user and sends no message", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "signin@example.com";
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, "Ada Lovelace", "longpass"),
    );
    const unverified = await app.signInAction(
      app.initialAuthFormState,
      formData({ email, password: "longpass" }),
    );
    const unknown = await app.signInAction(
      app.initialAuthFormState,
      formData({ email: "missing@example.com", password: "longpass" }),
    );

    assert.equal(unverified.message, "Email or password is incorrect.");
    assert.equal(unknown.message, "Email or password is incorrect.");
    assert.equal(mailbox.messages.length, 1);
    assert.equal(sessionCookie(), undefined);

    const link = mailbox.messages[0]?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
    storeResponseCookies(await app.GET(new Request(link)));
    await redirected(() => app.signOutAction());
    const wrong = await app.signInAction(
      app.initialAuthFormState,
      formData({ email, password: "wrongpass" }),
    );
    const right = await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email, password: "longpass" }),
      ),
    );

    assert.equal(wrong.message, "Email or password is incorrect.");
    assert.equal(right.path, "/");
    assert.equal(mailbox.messages.length, 1);
    assert.ok(sessionCookie());
    mailbox.stop();
  }, 20_000);

  test("sign-out ends one browser and a used session lasts seven days", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "sessions@example.com";
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email),
    );
    const link = mailbox.messages[0]?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
    storeResponseCookies(await app.GET(new Request(link)));
    const first = await app.auth.api.getSession({ headers: headerState() });
    const expiresAt = new Date(first?.session.expiresAt ?? 0).getTime();
    assert.ok(
      Math.abs(expiresAt - Date.now() - 7 * 24 * 60 * 60 * 1000) < 120_000,
    );

    useBrowser("two");
    await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email, password: "longpass" }),
      ),
    );
    assert.ok(sessionCookie());
    useBrowser("one");
    await redirected(() => app.signOutAction());
    assert.equal(await app.getAuthUser(), null);
    useBrowser("two");
    assert.equal((await app.getAuthUser())?.email, email);

    const sql = postgres(databaseUrl, { max: 1 });

    try {
      await sql`
        update session
        set
          updated_at = now() - interval '2 days',
          expires_at = now() + interval '4 days'
        where user_id = (select id from "user" where email = ${email})
      `;
    } finally {
      await sql.end();
    }

    const extended = await app.auth.api.getSession({ headers: headerState() });
    const nextExpiry = new Date(extended?.session.expiresAt ?? 0).getTime();
    assert.ok(nextExpiry - Date.now() > 6 * 24 * 60 * 60 * 1000);
    mailbox.stop();
  }, 20_000);

  test("a used confirmation link leaves the browser signed out", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "used-link@example.com";
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, "Ada Lovelace", "longpass"),
    );
    const link = mailbox.messages[0]?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
    storeResponseCookies(await app.GET(new Request(link)));
    await redirected(() => app.signOutAction());
    useBrowser("fresh");
    const again = await app.GET(new Request(link));

    assert.equal(again.status, 302);
    assert.equal(
      new URL(again.headers.get("location") ?? "", link).search,
      "?error=confirm",
    );
    assert.equal(sessionCookie(), undefined);
    const signedIn = await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email, password: "longpass" }),
      ),
    );
    assert.equal(signedIn.path, "/");
    mailbox.stop();
  }, 20_000);

  test("signed-out visitors can read a recipe and only a session can change it", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const ownerEmail = "owner@example.com";
    const otherEmail = "other@example.com";
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(ownerEmail, "Ada Lovelace"),
    );
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(otherEmail, "Ada Lovelace"),
    );
    storeResponseCookies(
      await app.GET(
        new Request(mailbox.messages[0]?.text.match(/https?:\/\/\S+/)?.[0] ?? ""),
      ),
    );

    const created = await redirected(() =>
      app.createRecipeAction({ message: "" }, recipeInput("Soup")),
    );
    const recipeId = Number(created.path?.split("/").pop());
    const recipe = await app.getRecipeByParam(String(recipeId));
    assert.ok(recipe);
    assert.equal(await app.getRecipeAuthorName(recipe.userId), "Ada Lovelace");

    useBrowser("visitor");
    assert.equal(await app.getAuthUser(), null);
    assert.ok(await app.getRecipeByParam(String(recipeId)));
    assert.equal(
      await app.RecipeActions({
        params: Promise.resolve({ id: String(recipeId) }),
      }),
      null,
    );
    assert.equal(
      (await app.getRecipeEngagement(recipeId)).likeCount,
      0,
    );
    const blocked = await redirected(() =>
      app.createRecipeAction({ message: "" }, recipeInput("Nope")),
    );
    const blockedAt = new URL(blocked.path ?? "", "http://localhost:3000");
    assert.equal(blockedAt.pathname, "/login");
    assert.equal(blockedAt.searchParams.get("next"), "/recipes/new");

    useBrowser("one");
    await app.setRecipeLikeAction(recipeId, true);
    await app.setRecipeBookmarkAction(recipeId, true);
    useBrowser("visitor");
    const counted = await app.getRecipeEngagement(recipeId);
    assert.equal(counted.likeCount, 1);
    assert.equal(counted.liked, false);

    useBrowser("other");
    storeResponseCookies(
      await app.GET(
        new Request(mailbox.messages[1]?.text.match(/https?:\/\/\S+/)?.[0] ?? ""),
      ),
    );
    const foreignUpdate = await app.updateRecipeAction(
      recipeId,
      { message: "" },
      recipeInput("Stolen"),
    );
    const foreignDelete = await app.deleteRecipeAction(
      { message: "" },
      formData({ recipeId: String(recipeId) }),
    );
    await app.setRecipeLikeAction(recipeId, false);
    assert.equal(foreignUpdate.message, "This recipe could not be updated.");
    assert.equal(foreignDelete.message, "This recipe could not be deleted.");
    assert.equal((await app.getRecipeEngagement(recipeId)).likeCount, 1);
    assert.equal((await app.getRecipeByParam(String(recipeId)))?.title, "Soup");

    const secondBrowser = "owner-two";
    useBrowser(secondBrowser);
    await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email: ownerEmail, password: "longpass" }),
      ),
    );
    const edited = await redirected(() =>
      app.updateRecipeAction(recipeId, { message: "" }, recipeInput("Stew")),
    );
    assert.equal(edited.path, `/recipes/${recipeId}`);
    assert.equal((await app.getRecipeByParam(String(recipeId)))?.title, "Stew");

    useBrowser("visitor");
    const signedOutDelete = await app.deleteRecipeAction(
      { message: "" },
      formData({ recipeId: String(recipeId), next: "/recipes?q=soup" }),
    );
    assert.equal(signedOutDelete.message, "This recipe could not be deleted.");
    assert.equal((await app.getRecipeByParam(String(recipeId)))?.title, "Stew");

    useBrowser("one");
    await app.setRecipeLikeAction(recipeId, false);
    assert.equal((await app.getRecipeEngagement(recipeId)).likeCount, 0);
    const removed = await redirected(() =>
      app.deleteRecipeAction(
        { message: "" },
        formData({ recipeId: String(recipeId), next: "/recipes?q=soup" }),
      ),
    );
    const opened = new URL(removed.path ?? "", "http://localhost:3000");
    assert.equal(opened.pathname, "/cookbook");
    assert.equal(opened.search, "");
    assert.equal(await app.getRecipeByParam(String(recipeId)), null);
    const openedCookbook = await app.CookbookList({
      searchParams: Promise.resolve({}),
    });
    assert.ok(openedCookbook);
    const owner = await app.getAuthUser();
    assert.ok(owner);
    const cookbook = await app.loadRecipeListPage(
      { source: "owned", query: "", userId: owner.id },
      null,
    );
    assert.equal(cookbook.total, 0);

    useBrowser("visitor");
    for (const pathname of [
      "/cookbook",
      "/bookmarks",
      "/settings",
      "/recipes/new",
      `/recipes/${recipeId}/edit`,
    ]) {
      const response = await app.gateRequest(
        new NextRequest(`http://localhost:3000${pathname}`),
      );
      const sentTo = new URL(
        response.headers.get("location") ?? "",
        "http://localhost:3000",
      );
      assert.equal(sentTo.pathname, "/login");
      assert.equal(sentTo.searchParams.get("next"), pathname);
    }

    useBrowser("one");
    const allowed = await app.gateRequest(
      new NextRequest("http://localhost:3000/cookbook", {
        headers: { cookie: cookieHeader() },
      }),
    );
    assert.equal(allowed.headers.get("location"), null);
    mailbox.stop();
  }, 30_000);

  test("deleting a user deletes that user's recipes and the Data API cannot read them", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "delete-me@example.com";
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, "Ada Lovelace", "longpass"),
    );
    storeResponseCookies(
      await app.GET(
        new Request(mailbox.messages[0]?.text.match(/https?:\/\/\S+/)?.[0] ?? ""),
      ),
    );
    const created = await redirected(() =>
      app.createRecipeAction({ message: "" }, recipeInput("Gone")),
    );
    const recipeId = Number(created.path?.split("/").pop());
    await app.setRecipeLikeAction(recipeId, true);
    await app.setRecipeBookmarkAction(recipeId, true);
    await redirected(() =>
      app.deleteAccountAction(
        { status: "idle", message: "", values: {} },
        formData({ password: "longpass" }),
      ),
    );

    assert.equal(await app.getRecipeByParam(String(recipeId)), null);
    assert.equal(await app.getAuthUser(), null);

    const sql = postgres(databaseUrl, { max: 1 });

    try {
      const denied = await sql.begin(async (tx) => {
        await tx`set local role service_role`;
        return tx`select id from "user"`;
      }).catch((error: Error) => error.message);
      assert.match(String(denied), /permission denied/);

      const anon = await sql.begin(async (tx) => {
        await tx`set local role anon`;
        return tx`select id from recipes`;
      }).catch((error: Error) => error.message);
      assert.match(String(anon), /permission denied/);
    } finally {
      await sql.end();
    }

    mailbox.stop();
  }, 20_000);

  test("changing the password ends other sessions and keeps this browser", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "password-change@example.com";
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, "Ada Lovelace", "longpass"),
    );
    await confirmLatest(app, mailbox.messages);
    useBrowser("other");
    await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email, password: "longpass" }),
      ),
    );

    useBrowser("one");
    const changed = await app.updatePasswordAction(
      idleSettings,
      formData({
        currentPassword: "longpass",
        password: "newpass1",
        confirmPassword: "newpass1",
      }),
    );

    assert.equal(changed.status, "success");
    assert.equal(changed.message, "Password updated.");
    assert.equal((await app.getAuthUser())?.email, email);
    useBrowser("other");
    assert.equal(await app.getAuthUser(), null);
    const oldPassword = await app.signInAction(
      app.initialAuthFormState,
      formData({ email, password: "longpass" }),
    );
    const nextSession = await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email, password: "newpass1" }),
      ),
    );

    assert.equal(oldPassword.message, "Email or password is incorrect.");
    assert.equal(nextSession.path, "/");
    assert.equal((await app.getAuthUser())?.email, email);
    useBrowser("one");
    assert.equal((await app.getAuthUser())?.email, email);
    mailbox.stop();
  }, 30_000);

  test("a signed-in user can change their display name without a password", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "rename@example.com";
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, "Ada Lovelace", "longpass"),
    );
    await confirmLatest(app, mailbox.messages);
    const created = await redirected(() =>
      app.createRecipeAction({ message: "" }, recipeInput("Named soup")),
    );
    const recipeId = Number(created.path?.split("/").pop());

    const renamed = await app.updateNameAction(
      idleSettings,
      formData({
        name: "Grace Hopper",
        email: "someone-else@example.com",
      }),
    );

    assert.equal(renamed.status, "success");
    assert.equal(renamed.message, "Display name updated.");
    assert.equal((await app.getAuthUser())?.name, "Grace Hopper");
    assert.equal((await app.getAuthUser())?.email, email);
    const recipe = await app.getRecipeByParam(String(recipeId));
    assert.ok(recipe);
    assert.equal(await app.getRecipeAuthorName(recipe.userId), "Grace Hopper");
    mailbox.stop();
  }, 30_000);

  test("an empty display name is rejected and the email stays fixed", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "blank-name@example.com";
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, "Ada Lovelace", "longpass"),
    );
    await confirmLatest(app, mailbox.messages);
    const created = await redirected(() =>
      app.createRecipeAction({ message: "" }, recipeInput("Still Ada")),
    );
    const recipeId = Number(created.path?.split("/").pop());

    const rejected = await app.updateNameAction(
      idleSettings,
      formData({ name: "   ", email: "someone-else@example.com" }),
    );
    const recipe = await app.getRecipeByParam(String(recipeId));

    assert.equal(rejected.status, "error");
    assert.equal(rejected.message, "Enter a display name.");
    assert.equal((await app.getAuthUser())?.name, "Ada Lovelace");
    assert.equal((await app.getAuthUser())?.email, email);
    assert.ok(recipe);
    assert.equal(await app.getRecipeAuthorName(recipe.userId), "Ada Lovelace");
    mailbox.stop();
  }, 30_000);

  test("a wrong current password leaves the password and other sessions unchanged", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "wrong-password@example.com";
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, "Ada Lovelace", "longpass"),
    );
    await confirmLatest(app, mailbox.messages);
    useBrowser("other");
    await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email, password: "longpass" }),
      ),
    );

    useBrowser("one");
    const missing = await app.updatePasswordAction(
      idleSettings,
      formData({
        currentPassword: "",
        password: "newpass1",
        confirmPassword: "newpass1",
      }),
    );
    const rejected = await app.updatePasswordAction(
      idleSettings,
      formData({
        currentPassword: "wrongpass",
        password: "newpass1",
        confirmPassword: "newpass1",
      }),
    );

    assert.equal(missing.status, "error");
    assert.equal(missing.message, "Enter your current password.");
    assert.equal(rejected.status, "error");
    assert.equal(rejected.message, "Current password is incorrect.");
    assert.equal((await app.getAuthUser())?.email, email);
    useBrowser("other");
    assert.equal((await app.getAuthUser())?.email, email);
    useBrowser("fresh");
    const changedPassword = await app.signInAction(
      app.initialAuthFormState,
      formData({ email, password: "newpass1" }),
    );
    const samePassword = await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email, password: "longpass" }),
      ),
    );

    assert.equal(changedPassword.message, "Email or password is incorrect.");
    assert.equal(samePassword.path, "/");
    useBrowser("one");
    assert.equal((await app.getAuthUser())?.email, email);
    useBrowser("other");
    assert.equal((await app.getAuthUser())?.email, email);
    mailbox.stop();
  }, 30_000);

  test("a wrong password on delete leaves the user, the sessions, and the recipes", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "keep-me@example.com";
    const readerEmail = "reader-keep@example.com";
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, "Ada Lovelace", "longpass"),
    );
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(readerEmail, "Grace Hopper", "longpass"),
    );
    storeResponseCookies(
      await app.GET(
        new Request(mailbox.messages[0]?.text.match(/https?:\/\/\S+/)?.[0] ?? ""),
      ),
    );
    const created = await redirected(() =>
      app.createRecipeAction({ message: "" }, recipeInput("Kept soup")),
    );
    const recipeId = Number(created.path?.split("/").pop());
    await app.setRecipeLikeAction(recipeId, true);
    await app.setRecipeBookmarkAction(recipeId, true);
    useBrowser("other");
    await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email, password: "longpass" }),
      ),
    );
    useBrowser("reader");
    storeResponseCookies(
      await app.GET(
        new Request(mailbox.messages[1]?.text.match(/https?:\/\/\S+/)?.[0] ?? ""),
      ),
    );

    useBrowser("one");
    const missing = await app.deleteAccountAction(
      idleSettings,
      formData({ password: "" }),
    );
    const rejected = await app.deleteAccountAction(
      idleSettings,
      formData({ password: "wrongpass" }),
    );

    assert.equal(missing.status, "error");
    assert.equal(missing.message, "Enter your password.");
    assert.equal(rejected.status, "error");
    assert.equal(rejected.message, "Password is incorrect.");
    assert.equal((await app.getAuthUser())?.email, email);
    useBrowser("other");
    assert.equal((await app.getAuthUser())?.email, email);
    useBrowser("reader");
    const recipe = await app.getRecipeByParam(String(recipeId));
    assert.ok(recipe);
    assert.equal(recipe.title, "Kept soup");
    assert.equal(await app.getRecipeAuthorName(recipe.userId), "Ada Lovelace");
    const engagement = await app.getRecipeEngagement(recipeId);
    assert.equal(engagement.likeCount, 1);
    const bookmarks = await app.loadRecipeListPage(
      { source: "bookmarked", query: "", userId: recipe.userId },
      1,
    );
    assert.equal(bookmarks.total, 1);
    mailbox.stop();
  }, 30_000);

  test("deleting a user ends every session and removes their recipes, likes, and bookmarks", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "erase-me@example.com";
    const readerEmail = "reader-erase@example.com";
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, "Ada Lovelace", "longpass"),
    );
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(readerEmail, "Grace Hopper", "longpass"),
    );
    storeResponseCookies(
      await app.GET(
        new Request(mailbox.messages[0]?.text.match(/https?:\/\/\S+/)?.[0] ?? ""),
      ),
    );
    const ada = await app.getAuthUser();
    assert.ok(ada);
    const owned = await redirected(() =>
      app.createRecipeAction({ message: "" }, recipeInput("Ada soup")),
    );
    const ownedId = Number(owned.path?.split("/").pop());
    await app.setRecipeLikeAction(ownedId, true);
    await app.setRecipeBookmarkAction(ownedId, true);
    useBrowser("other");
    await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email, password: "longpass" }),
      ),
    );
    useBrowser("reader");
    storeResponseCookies(
      await app.GET(
        new Request(mailbox.messages[1]?.text.match(/https?:\/\/\S+/)?.[0] ?? ""),
      ),
    );
    const grace = await app.getAuthUser();
    assert.ok(grace);
    const shared = await redirected(() =>
      app.createRecipeAction({ message: "" }, recipeInput("Grace stew")),
    );
    const sharedId = Number(shared.path?.split("/").pop());
    useBrowser("one");
    await app.setRecipeLikeAction(sharedId, true);
    await app.setRecipeBookmarkAction(sharedId, true);

    const removed = await redirected(() =>
      app.deleteAccountAction(
        idleSettings,
        formData({ password: "longpass" }),
      ),
    );

    assert.equal(removed.path, "/");
    assert.equal(await app.getAuthUser(), null);
    useBrowser("other");
    assert.equal(await app.getAuthUser(), null);
    useBrowser("reader");
    assert.equal((await app.getAuthUser())?.email, readerEmail);
    assert.equal(await app.getRecipeByParam(String(ownedId)), null);
    const catalog = await app.loadRecipeListPage(
      { source: "all", query: "Ada soup" },
      1,
    );
    assert.equal(catalog.total, 0);
    const stew = await app.getRecipeEngagement(sharedId, grace.id);
    assert.equal(stew.likeCount, 0);
    assert.equal(stew.bookmarked, false);
    const adaBookmarks = await app.loadRecipeListPage(
      { source: "bookmarked", query: "", userId: ada.id },
      1,
    );
    assert.equal(adaBookmarks.total, 0);
    assert.equal((await app.getRecipeByParam(String(sharedId)))?.title, "Grace stew");
    mailbox.stop();
  }, 30_000);

  const checkResetEmail =
    "Check your email for a link to choose a new password.";
  const expiredReset =
    "That reset link is invalid or has expired. Request a new one.";
  const resetWords =
    "Choose a new password for Cookery. This link lasts 10 minutes. Cookery signs you in after you submit the new password.";

  const resetLink = (text: string | undefined) => {
    return text?.match(/https?:\/\/\S+/)?.[0] ?? "";
  };

  const resetToken = (text: string | undefined) => {
    return new URL(resetLink(text)).searchParams.get("token") ?? "";
  };

  const verifyAndSignOut = async (
    app: Awaited<ReturnType<typeof load>>,
    mailbox: { messages: { text: string }[] },
    email: string,
    name = "Ada Lovelace",
    password = "longpass",
  ) => {
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, name, password),
    );
    storeResponseCookies(
      await app.GET(new Request(resetLink(mailbox.messages.at(-1)?.text))),
    );
    await redirected(() => app.signOutAction());
  };

  const liveResetCount = async () => {
    const sql = postgres(databaseUrl, { max: 1 });

    try {
      const [row] = await sql`
        select count(*)::int as count
        from verification
        where identifier like 'reset-password:%'
          and expires_at > now()
      `;
      return Number(row?.count ?? 0);
    } finally {
      await sql.end();
    }
  };

  const resetView = async (
    app: Awaited<ReturnType<typeof load>>,
    token: string,
  ) => {
    const element = await app.ResetPasswordRequest({
      searchParams: Promise.resolve({ token }),
    });

    return {
      name: typeof element.type === "function" ? element.type.name : "",
      token: element.props.token as string | undefined,
    };
  };

  test("a verified user can ask for a reset and everyone else sees the same screen", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "reset-ask@example.com";
    await verifyAndSignOut(app, mailbox, email);
    const asked = await app.requestPasswordResetAction(
      app.initialAuthFormState,
      formData({ email }),
    );
    const afterVerified = mailbox.messages.length;
    const missing = await app.requestPasswordResetAction(
      app.initialAuthFormState,
      formData({ email: "nobody-reset@example.com" }),
    );
    assert.equal(mailbox.messages.length, afterVerified);
    const unverifiedEmail = "unverified-reset@example.com";
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(unverifiedEmail),
    );
    const beforeUnverified = mailbox.messages.length;
    const unverified = await app.requestPasswordResetAction(
      app.initialAuthFormState,
      formData({ email: unverifiedEmail }),
    );
    const invalid = await app.requestPasswordResetAction(
      app.initialAuthFormState,
      formData({ email: "not-an-email" }),
    );

    assert.equal(asked.status, "success");
    assert.equal(asked.message, checkResetEmail);
    assert.equal(missing.status, "success");
    assert.equal(missing.message, checkResetEmail);
    assert.equal(unverified.status, "success");
    assert.equal(unverified.message, checkResetEmail);
    assert.equal(invalid.status, "error");
    assert.equal(mailbox.messages.length, beforeUnverified);
    assert.equal(mailbox.messages[1]?.to, email);
    assert.equal(mailbox.messages[1]?.subject, "Reset your Cookery password");
    assert.equal(sessionCookie(), undefined);
    mailbox.stop();
  }, 30_000);

  test("writes the Cookery reset message and points the link at this environment", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    await verifyAndSignOut(app, mailbox, "local-reset@example.com");
    await app.requestPasswordResetAction(
      app.initialAuthFormState,
      formData({ email: "local-reset@example.com" }),
    );
    const local = mailbox.messages.at(-1);
    assert.ok(local);
    assert.equal(local.from, "Cookery <noreply@cookery.sunnyso22.dev>");
    assert.equal(local.replyTo, local.from);
    assert.equal(local.to, "local-reset@example.com");
    assert.equal(local.subject, "Reset your Cookery password");
    assert.equal(local.openTracking, false);
    assert.equal(local.clickTracking, false);
    assert.equal(local.html.includes("<img"), false);
    assert.match(local.html, /Cookery/);
    assert.match(local.html, /#f6f1ea/);
    assert.match(local.html, /#f3eadc/);
    assert.match(local.html, /#44403c/);
    assert.match(local.html, /#8c4a2f/);
    assert.match(local.html, /Hello Ada Lovelace,/);
    assert.match(local.html, /Choose a new password for Cookery\. This link lasts 10 minutes\. Cookery signs you in after you submit the new password\./);
    assert.match(local.html, /Choose a new password/);
    assert.match(local.html, /http:\/\/localhost:3000\/reset-password\?token=/);
    assert.match(local.text, /Hello Ada Lovelace,/);
    assert.match(local.text, new RegExp(resetWords.replaceAll(".", "\\.")));
    assert.match(local.text, /^http:\/\/localhost:3000\/reset-password\?token=/m);

    process.env.VERCEL_ENV = "preview";
    process.env.VERCEL_URL = "preview-cookery.vercel.app";
    await verifyAndSignOut(app, mailbox, "preview-reset@example.com");
    await app.requestPasswordResetAction(
      app.initialAuthFormState,
      formData({ email: "preview-reset@example.com" }),
    );
    assert.match(
      mailbox.messages.at(-1)?.text ?? "",
      /^https:\/\/preview-cookery\.vercel\.app\/reset-password\?token=/m,
    );

    process.env.VERCEL_ENV = "production";
    process.env.TEST_HOST = "evil.example";
    await verifyAndSignOut(app, mailbox, "production-reset@example.com");
    await app.requestPasswordResetAction(
      app.initialAuthFormState,
      formData({ email: "production-reset@example.com" }),
    );
    assert.match(
      mailbox.messages.at(-1)?.text ?? "",
      /^https:\/\/cookery\.sunnyso22\.dev\/reset-password\?token=/m,
    );
    mailbox.stop();
  }, 30_000);

  test("opening a reset link shows a new password form and does not sign the person in", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "open-reset@example.com";
    await verifyAndSignOut(app, mailbox, email);
    await app.requestPasswordResetAction(
      app.initialAuthFormState,
      formData({ email }),
    );
    const token = resetToken(mailbox.messages.at(-1)?.text);
    const form = await resetView(app, token);
    const expired = await resetView(app, "missing-token");

    assert.equal(form.name, "ResetPasswordForm");
    assert.equal(form.token, token);
    assert.equal(expired.name, "ResetLinkExpired");
    assert.equal(expired.token, undefined);
    assert.equal(await app.getAuthUser(), null);
    assert.equal(sessionCookie(), undefined);
    const stillOld = await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email, password: "longpass" }),
      ),
    );
    assert.equal(stillOld.path, "/");
    mailbox.stop();
  }, 30_000);

  test("submitting a valid reset link signs this browser in and ends other sessions", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "submit-reset@example.com";
    await verifyAndSignOut(app, mailbox, email);
    await app.requestPasswordResetAction(
      app.initialAuthFormState,
      formData({ email }),
    );
    const token = resetToken(mailbox.messages.at(-1)?.text);
    useBrowser("other");
    await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email, password: "longpass" }),
      ),
    );
    assert.equal((await app.getAuthUser())?.email, email);
    useBrowser("one");
    const rejected = await app.updateRecoveredPasswordAction(
      app.initialAuthFormState,
      formData({
        password: "short",
        confirmPassword: "short",
        token,
      }),
    );
    assert.equal(rejected.status, "error");
    assert.equal(sessionCookie(), undefined);

    const finished = await redirected(() =>
      app.updateRecoveredPasswordAction(
        app.initialAuthFormState,
        formData({
          password: "newpass1",
          confirmPassword: "newpass1",
          token,
        }),
      ),
    );
    assert.equal(finished.path, "/");
    assert.equal((await app.getAuthUser())?.email, email);
    useBrowser("other");
    assert.equal(await app.getAuthUser(), null);
    useBrowser("fresh");
    const oldPassword = await app.signInAction(
      app.initialAuthFormState,
      formData({ email, password: "longpass" }),
    );
    const newPassword = await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email, password: "newpass1" }),
      ),
    );
    assert.equal(oldPassword.message, "Email or password is incorrect.");
    assert.equal(newPassword.path, "/");
    mailbox.stop();
  }, 30_000);

  test("a used or expired reset link leaves the person signed out", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "spent-reset@example.com";
    await verifyAndSignOut(app, mailbox, email);
    await app.requestPasswordResetAction(
      app.initialAuthFormState,
      formData({ email }),
    );
    const token = resetToken(mailbox.messages.at(-1)?.text);
    const sql = postgres(databaseUrl, { max: 1 });

    try {
      const [row] = await sql`
        select expires_at
        from verification
        where identifier = ${`reset-password:${token}`}
      `;
      const expiresAt = new Date(row?.expires_at ?? 0).getTime();
      assert.ok(Math.abs(expiresAt - Date.now() - 10 * 60 * 1000) < 60_000);
      await sql`
        update verification
        set expires_at = timestamp '2000-01-01'
        where identifier = ${`reset-password:${token}`}
      `;
    } finally {
      await sql.end();
    }

    const expiredPage = await resetView(app, token);
    const expiredSubmit = await app.updateRecoveredPasswordAction(
      app.initialAuthFormState,
      formData({
        password: "otherpass",
        confirmPassword: "otherpass",
        token,
      }),
    );
    assert.equal(expiredPage.name, "ResetLinkExpired");
    assert.equal(expiredSubmit.message, expiredReset);
    assert.equal(sessionCookie(), undefined);
    const unchanged = await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email, password: "longpass" }),
      ),
    );
    assert.equal(unchanged.path, "/");
    await redirected(() => app.signOutAction());

    await app.requestPasswordResetAction(
      app.initialAuthFormState,
      formData({ email }),
    );
    const once = resetToken(mailbox.messages.at(-1)?.text);
    const first = await redirected(() =>
      app.updateRecoveredPasswordAction(
        app.initialAuthFormState,
        formData({
          password: "newpass1",
          confirmPassword: "newpass1",
          token: once,
        }),
      ),
    );
    assert.equal(first.path, "/");
    await redirected(() => app.signOutAction());
    useBrowser("again");
    const second = await app.updateRecoveredPasswordAction(
      app.initialAuthFormState,
      formData({
        password: "thirdpass",
        confirmPassword: "thirdpass",
        token: once,
      }),
    );
    assert.equal(second.message, expiredReset);
    assert.equal(sessionCookie(), undefined);
    const kept = await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email, password: "newpass1" }),
      ),
    );
    const replaced = await app.signInAction(
      app.initialAuthFormState,
      formData({ email, password: "thirdpass" }),
    );
    assert.equal(kept.path, "/");
    assert.equal(replaced.message, "Email or password is incorrect.");
    mailbox.stop();
  }, 30_000);

  test("a failed reset send leaves no live link and the next request can send", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "failed-reset@example.com";
    await verifyAndSignOut(app, mailbox, email);
    const messagesBefore = mailbox.messages.length;
    const linksBefore = await liveResetCount();
    mailbox.failNextSend();
    const failed = await app.requestPasswordResetAction(
      app.initialAuthFormState,
      formData({ email }),
    );
    const sent = await app.requestPasswordResetAction(
      app.initialAuthFormState,
      formData({ email }),
    );
    const token = resetToken(mailbox.messages.at(-1)?.text);
    const finished = await redirected(() =>
      app.updateRecoveredPasswordAction(
        app.initialAuthFormState,
        formData({
          password: "newpass1",
          confirmPassword: "newpass1",
          token,
        }),
      ),
    );

    assert.equal(failed.message, checkResetEmail);
    assert.equal(sent.message, checkResetEmail);
    assert.equal(mailbox.messages.length, messagesBefore + 1);
    assert.equal(await liveResetCount(), linksBefore);
    assert.equal(finished.path, "/");
    assert.equal((await app.getAuthUser())?.email, email);
    mailbox.stop();
  }, 30_000);

  test("a reset link on a browser that already has a session becomes the user from the link", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const ada = "ada-reset@example.com";
    const grace = "grace-reset@example.com";
    await verifyAndSignOut(app, mailbox, ada, "Ada Lovelace");
    await verifyAndSignOut(app, mailbox, grace, "Grace Hopper");
    await app.requestPasswordResetAction(
      app.initialAuthFormState,
      formData({ email: grace }),
    );
    const token = resetToken(mailbox.messages.at(-1)?.text);
    useBrowser("ada-other");
    await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email: ada, password: "longpass" }),
      ),
    );
    useBrowser("grace-other");
    await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email: grace, password: "longpass" }),
      ),
    );
    useBrowser("one");
    await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email: ada, password: "longpass" }),
      ),
    );
    const opened = await resetView(app, token);
    assert.equal(opened.name, "ResetPasswordForm");
    assert.equal(opened.token, token);
    assert.equal((await app.getAuthUser())?.email, ada);

    const finished = await redirected(() =>
      app.updateRecoveredPasswordAction(
        app.initialAuthFormState,
        formData({
          password: "newpass1",
          confirmPassword: "newpass1",
          token,
        }),
      ),
    );
    assert.equal(finished.path, "/");
    assert.equal((await app.getAuthUser())?.name, "Grace Hopper");
    useBrowser("ada-other");
    assert.equal((await app.getAuthUser())?.email, ada);
    useBrowser("grace-other");
    assert.equal(await app.getAuthUser(), null);
    mailbox.stop();
  }, 30_000);

  test("an unverified user can reset only after the confirmation link", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "later-reset@example.com";
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, "Ada Lovelace", "longpass"),
    );
    const before = mailbox.messages.length;
    const blocked = await app.requestPasswordResetAction(
      app.initialAuthFormState,
      formData({ email }),
    );
    assert.equal(blocked.message, checkResetEmail);
    assert.equal(mailbox.messages.length, before);
    storeResponseCookies(
      await app.GET(new Request(resetLink(mailbox.messages[0]?.text))),
    );
    assert.equal((await app.getAuthUser())?.email, email);
    await redirected(() => app.signOutAction());
    const asked = await app.requestPasswordResetAction(
      app.initialAuthFormState,
      formData({ email }),
    );
    assert.equal(asked.message, checkResetEmail);
    assert.equal(mailbox.messages.length, before + 1);
    assert.equal(mailbox.messages.at(-1)?.subject, "Reset your Cookery password");
    mailbox.stop();
  }, 30_000);

  test("sign-in returns to the recipe edit page that asked for it", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "return-edit@example.com";
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, "Ada Lovelace", "longpass"),
    );
    await confirmLatest(app, mailbox.messages);
    await redirected(() => app.signOutAction());

    const editPath = "/recipes/42/edit";
    const sent = await app.gateRequest(
      new NextRequest(`http://localhost:3000${editPath}`),
    );
    const sentTo = new URL(
      sent.headers.get("location") ?? "",
      "http://localhost:3000",
    );

    assert.equal(sentTo.pathname, "/login");
    assert.equal(sentTo.searchParams.get("next"), editPath);

    const signedIn = await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({
          email,
          password: "longpass",
          next: sentTo.searchParams.get("next") ?? "",
        }),
      ),
    );

    assert.equal(signedIn.path, editPath);
    assert.ok(sessionCookie());
    assert.equal((await app.getAuthUser())?.email, email);
    mailbox.stop();
  }, 20_000);

  test("a signed-out cookbook, including a search, comes back after sign-in", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "cookbook-return@example.com";
    await verifyAndSignOut(app, mailbox, email);

    const loginFor = async (pathname: string) => {
      const response = await app.gateRequest(
        new NextRequest(`http://localhost:3000${pathname}`),
      );

      return new URL(
        response.headers.get("location") ?? "",
        "http://localhost:3000",
      );
    };

    const cookbook = await loginFor("/cookbook");
    assert.equal(cookbook.pathname, "/login");
    assert.equal(cookbook.searchParams.get("next"), "/cookbook");

    const signedIn = await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({
          email,
          password: "longpass",
          next: cookbook.searchParams.get("next") ?? "",
        }),
      ),
    );
    assert.equal(signedIn.path, "/cookbook");
    assert.equal((await app.getAuthUser())?.email, email);
    await redirected(() => app.signOutAction());

    const search = await loginFor("/cookbook?q=soup");
    assert.equal(search.pathname, "/login");
    assert.equal(search.searchParams.get("next"), "/cookbook?q=soup");

    const searched = await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({
          email,
          password: "longpass",
          next: search.searchParams.get("next") ?? "",
        }),
      ),
    );
    assert.equal(searched.path, "/cookbook?q=soup");
    await redirected(() => app.signOutAction());

    for (const pathname of ["/", "/recipes", "/recipes/42"]) {
      const response = await app.gateRequest(
        new NextRequest(`http://localhost:3000${pathname}`),
      );
      assert.equal(response.headers.get("location"), null);
    }

    rememberCookie("better-auth.session_token", "rejected");
    const rejected = await redirected(() =>
      app.CookbookList({
        searchParams: Promise.resolve({ q: "soup" }),
      }),
    );
    const rejectedAt = new URL(rejected.path ?? "", "http://localhost:3000");
    assert.equal(rejectedAt.pathname, "/login");
    assert.equal(rejectedAt.searchParams.get("next"), "/cookbook?q=soup");
    const followed = await app.gateRequest(
      new NextRequest(rejectedAt, {
        headers: { cookie: "better-auth.session_token=rejected" },
      }),
    );
    assert.equal(followed.headers.get("location"), null);
    assert.equal(rejectedAt.searchParams.get("next"), "/cookbook?q=soup");
    mailbox.stop();
  }, 30_000);

  test("bookmarks, settings, and a new recipe come back after sign-in", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "return-pages@example.com";
    await verifyAndSignOut(app, mailbox, email);

    const loginFor = async (pathname: string) => {
      const response = await app.gateRequest(
        new NextRequest(`http://localhost:3000${pathname}`),
      );

      return new URL(
        response.headers.get("location") ?? "",
        "http://localhost:3000",
      );
    };

    const comeBack = async (pathname: string) => {
      const sent = await loginFor(pathname);
      assert.equal(sent.pathname, "/login");
      assert.equal(sent.searchParams.get("next"), pathname);

      const signedIn = await redirected(() =>
        app.signInAction(
          app.initialAuthFormState,
          formData({
            email,
            password: "longpass",
            next: sent.searchParams.get("next") ?? "",
          }),
        ),
      );
      assert.equal(signedIn.path, pathname);
      assert.equal((await app.getAuthUser())?.email, email);
      await redirected(() => app.signOutAction());
    };

    await comeBack("/bookmarks");
    await comeBack("/bookmarks?q=soup");
    await comeBack("/settings");
    await comeBack("/settings?q=soup");
    await comeBack("/recipes/new");
    await comeBack("/recipes/new?q=soup");

    useBrowser("visitor");

    const saveSent = async (
      run: () => Promise<unknown>,
      returnPath: string,
    ) => {
      const sent = await redirected(run);
      const url = new URL(sent.path ?? "", "http://localhost:3000");
      assert.equal(url.pathname, "/login");
      assert.equal(url.searchParams.get("next"), returnPath);
    };

    await saveSent(
      () => app.createRecipeAction({ message: "" }, recipeInput("Draft")),
      "/recipes/new",
    );
    await saveSent(
      () =>
        app.updateNameAction(idleSettings, formData({ name: "Grace Hopper" })),
      "/settings",
    );
    await saveSent(
      () =>
        app.updatePasswordAction(
          idleSettings,
          formData({
            currentPassword: "longpass",
            password: "newpass1",
            confirmPassword: "newpass1",
          }),
        ),
      "/settings",
    );
    await saveSent(
      () =>
        app.deleteAccountAction(
          idleSettings,
          formData({ password: "longpass" }),
        ),
      "/settings",
    );

    const rejectedSent = async (
      run: () => Promise<unknown>,
      returnPath: string,
    ) => {
      const sent = await redirected(run);
      const url = new URL(sent.path ?? "", "http://localhost:3000");
      assert.equal(url.pathname, "/login");
      assert.equal(url.searchParams.get("next"), returnPath);
    };

    rememberCookie("better-auth.session_token", "rejected");
    await rejectedSent(
      () =>
        app.BookmarkList({
          searchParams: Promise.resolve({}),
        }),
      "/bookmarks",
    );
    await rejectedSent(
      () =>
        app.BookmarkList({
          searchParams: Promise.resolve({ q: "soup" }),
        }),
      "/bookmarks?q=soup",
    );
    await rejectedSent(
      () =>
        app.SettingsForms({
          searchParams: Promise.resolve({}),
        }),
      "/settings",
    );
    await rejectedSent(
      () =>
        app.SettingsForms({
          searchParams: Promise.resolve({ q: "soup" }),
        }),
      "/settings?q=soup",
    );
    await rejectedSent(
      () =>
        app.NewRecipeForm({
          searchParams: Promise.resolve({}),
        }),
      "/recipes/new",
    );
    await rejectedSent(
      () =>
        app.NewRecipeForm({
          searchParams: Promise.resolve({ q: "soup" }),
        }),
      "/recipes/new?q=soup",
    );

    mailbox.stop();
  }, 45_000);

  test("like and bookmark come back to the recipe", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "like-return@example.com";
    await verifyAndSignOut(app, mailbox, email);
    await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email, password: "longpass" }),
      ),
    );
    const created = await redirected(() =>
      app.createRecipeAction({ message: "" }, recipeInput("Soup")),
    );
    const recipeId = Number(created.path?.split("/").pop());
    const recipePath = `/recipes/${recipeId}?q=soup`;
    const userId = (await app.getAuthUser())?.id ?? "";
    await redirected(() => app.signOutAction());

    const sentToSignIn = async (run: () => Promise<unknown>) => {
      const sent = await redirected(run);
      const url = new URL(sent.path ?? "", "http://localhost:3000");
      assert.equal(url.pathname, "/login");
      assert.equal(url.searchParams.get("next"), recipePath);
      return url;
    };

    const comeBack = async (run: () => Promise<unknown>) => {
      const sent = await sentToSignIn(run);
      const signedIn = await redirected(() =>
        app.signInAction(
          app.initialAuthFormState,
          formData({
            email,
            password: "longpass",
            next: sent.searchParams.get("next") ?? "",
          }),
        ),
      );
      assert.equal(signedIn.path, recipePath);
      assert.equal((await app.getAuthUser())?.email, email);
    };

    await comeBack(() => app.setRecipeLikeAction(recipeId, true, recipePath));
    assert.equal((await app.getRecipeEngagement(recipeId, userId)).likeCount, 0);
    await redirected(() => app.signOutAction());

    await comeBack(() =>
      app.setRecipeBookmarkAction(recipeId, true, recipePath),
    );
    assert.equal(
      (await app.getRecipeEngagement(recipeId, userId)).bookmarked,
      false,
    );

    const liked = await app.setRecipeLikeAction(recipeId, true, recipePath);
    assert.equal(liked.message, "");
    const afterLike = await app.getRecipeEngagement(recipeId, userId);
    assert.equal(afterLike.likeCount, 1);
    assert.equal(afterLike.liked, true);

    const bookmarked = await app.setRecipeBookmarkAction(
      recipeId,
      true,
      recipePath,
    );
    assert.equal(bookmarked.message, "");
    const afterBookmark = await app.getRecipeEngagement(recipeId, userId);
    assert.equal(afterBookmark.bookmarked, true);
    assert.equal(afterBookmark.likeCount, 1);

    await redirected(() => app.signOutAction());
    rememberCookie("better-auth.session_token", "rejected");
    await sentToSignIn(() =>
      app.setRecipeLikeAction(recipeId, false, recipePath),
    );
    await sentToSignIn(() =>
      app.setRecipeBookmarkAction(recipeId, false, recipePath),
    );
    const kept = await app.getRecipeEngagement(recipeId, userId);
    assert.equal(kept.likeCount, 1);
    assert.equal(kept.liked, true);
    assert.equal(kept.bookmarked, true);
    mailbox.stop();
  }, 30_000);

  test("a recipe edit sends a signed-out browser to sign-in, then a missing page", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const ownerEmail = "edit-owner@example.com";
    const otherEmail = "edit-other@example.com";

    await verifyAndSignOut(app, mailbox, ownerEmail);
    await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email: ownerEmail, password: "longpass" }),
      ),
    );
    const created = await redirected(() =>
      app.createRecipeAction({ message: "" }, recipeInput("Soup")),
    );
    const recipeId = Number(created.path?.split("/").pop());
    const editPath = `/recipes/${recipeId}/edit`;
    await redirected(() => app.signOutAction());

    useBrowser("other");
    await verifyAndSignOut(app, mailbox, otherEmail, "Grace Hopper");
    await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email: otherEmail, password: "longpass" }),
      ),
    );
    const foreignCreated = await redirected(() =>
      app.createRecipeAction({ message: "" }, recipeInput("Stew")),
    );
    const foreignId = Number(foreignCreated.path?.split("/").pop());
    const foreignPath = `/recipes/${foreignId}/edit`;
    await redirected(() => app.signOutAction());

    useBrowser("visitor");

    const loginFor = async (pathname: string) => {
      const response = await app.gateRequest(
        new NextRequest(`http://localhost:3000${pathname}`),
      );

      return new URL(
        response.headers.get("location") ?? "",
        "http://localhost:3000",
      );
    };

    const missingPath = "/recipes/999999/edit";

    for (const pathname of [editPath, `${editPath}?q=soup`, missingPath, foreignPath]) {
      const sent = await loginFor(pathname);
      assert.equal(sent.pathname, "/login");
      assert.equal(sent.searchParams.get("next"), pathname);
    }

    const visit = async (
      id: string,
      query: Record<string, string | string[] | undefined> = {},
    ) => {
      try {
        const result = await app.EditRecipeForm({
          params: Promise.resolve({ id }),
          searchParams: Promise.resolve(query),
        });

        return { kind: "form" as const, result, path: null as string | null };
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("NEXT_REDIRECT:")) {
          return {
            kind: "redirect" as const,
            result: null,
            path: error.message.slice("NEXT_REDIRECT:".length),
          };
        }

        if (error instanceof Error && error.message === "NEXT_NOT_FOUND") {
          return {
            kind: "missing" as const,
            result: null,
            path: null as string | null,
          };
        }

        throw error;
      }
    };

    const assertSignIn = (
      outcome: { kind: string; path: string | null },
      returnPath: string,
    ) => {
      assert.equal(outcome.kind, "redirect");
      const url = new URL(outcome.path ?? "", "http://localhost:3000");
      assert.equal(url.pathname, "/login");
      assert.equal(url.searchParams.get("next"), returnPath);
    };

    const editForm = (result: unknown) => {
      const element = result as {
        props?: { defaultValues?: { title?: string }; submitLabel?: string };
      };

      return {
        title: element.props?.defaultValues?.title,
        submitLabel: element.props?.submitLabel,
      };
    };

    assertSignIn(await visit(String(recipeId)), editPath);
    assertSignIn(await visit("999999"), missingPath);
    assertSignIn(await visit(String(foreignId)), foreignPath);
    assertSignIn(await visit(String(recipeId), { q: "soup" }), `${editPath}?q=soup`);

    const comeBack = async (returnPath: string) => {
      const signedIn = await redirected(() =>
        app.signInAction(
          app.initialAuthFormState,
          formData({
            email: ownerEmail,
            password: "longpass",
            next: returnPath,
          }),
        ),
      );
      assert.equal(signedIn.path, returnPath);
      assert.equal((await app.getAuthUser())?.email, ownerEmail);
    };

    await comeBack(missingPath);
    assert.equal((await visit("999999")).kind, "missing");
    await redirected(() => app.signOutAction());

    await comeBack(foreignPath);
    assert.equal((await visit(String(foreignId))).kind, "missing");
    assert.equal((await app.getRecipeByParam(String(foreignId)))?.title, "Stew");
    await redirected(() => app.signOutAction());

    useBrowser("other");
    await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email: otherEmail, password: "longpass" }),
      ),
    );
    assert.equal((await visit(String(recipeId))).kind, "missing");
    assert.equal((await app.getRecipeByParam(String(recipeId)))?.title, "Soup");
    await redirected(() => app.signOutAction());

    useBrowser("owner");
    await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email: ownerEmail, password: "longpass" }),
      ),
    );
    const owned = editForm((await visit(String(recipeId))).result);
    assert.equal(owned.title, "Soup");
    assert.equal(owned.submitLabel, "Update recipe");
    await redirected(() => app.signOutAction());

    useBrowser("visitor");
    const dropped = await redirected(() =>
      app.updateRecipeAction(recipeId, { message: "" }, recipeInput("Draft")),
    );
    const droppedAt = new URL(dropped.path ?? "", "http://localhost:3000");
    assert.equal(droppedAt.pathname, "/login");
    assert.equal(droppedAt.searchParams.get("next"), editPath);
    assert.equal((await app.getRecipeByParam(String(recipeId)))?.title, "Soup");

    await comeBack(editPath);
    assert.equal(editForm((await visit(String(recipeId))).result).title, "Soup");

    const failed = await app.updateRecipeAction(
      999999,
      { message: "" },
      recipeInput("Nope"),
    );
    assert.equal(failed?.message, "This recipe could not be updated.");
    assert.equal((await app.getRecipeByParam(String(recipeId)))?.title, "Soup");

    useBrowser("other");
    await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email: otherEmail, password: "longpass" }),
      ),
    );
    const foreignUpdate = await app.updateRecipeAction(
      recipeId,
      { message: "" },
      recipeInput("Stolen"),
    );
    assert.equal(foreignUpdate.message, "This recipe could not be updated.");
    assert.equal((await app.getRecipeByParam(String(recipeId)))?.title, "Soup");

    useBrowser("owner");
    await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email: ownerEmail, password: "longpass" }),
      ),
    );
    const edited = await redirected(() =>
      app.updateRecipeAction(recipeId, { message: "" }, recipeInput("Chowder")),
    );
    assert.equal(edited.path, `/recipes/${recipeId}`);
    assert.equal((await app.getRecipeByParam(String(recipeId)))?.title, "Chowder");

    useBrowser("visitor");
    await redirected(() => app.signOutAction());
    rememberCookie("better-auth.session_token", "rejected");
    assertSignIn(await visit("999999"), missingPath);
    assertSignIn(await visit(String(foreignId)), foreignPath);
    assertSignIn(
      await visit(String(recipeId), { q: "soup" }),
      `${editPath}?q=soup`,
    );

    mailbox.stop();
  }, 45_000);

  test("sign-in ignores an address outside Cookery and lands on the home page", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "return-home@example.com";
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, "Ada Lovelace", "longpass"),
    );
    await confirmLatest(app, mailbox.messages);
    await redirected(() => app.signOutAction());

    const landHome = async (next: string) => {
      const signedIn = await redirected(() =>
        app.signInAction(
          app.initialAuthFormState,
          formData({
            email,
            password: "longpass",
            next,
          }),
        ),
      );
      assert.equal(signedIn.path, "/");
      assert.ok(sessionCookie());
      assert.equal((await app.getAuthUser())?.email, email);
    };

    useBrowser("return-site");
    await landHome("https://evil.example/steal");
    useBrowser("return-scheme");
    await landHome("//evil.example/steal");
    useBrowser("return-slash");
    await landHome("/\\evil");
    useBrowser("return-long");
    await landHome(`/${"a".repeat(2048)}`);

    mailbox.stop();
  }, 30_000);

  test("the header remembers the page, and a signed-in browser skips the form", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "header-return@example.com";
    const displayName = "Ada Lovelace";
    await verifyAndSignOut(app, mailbox, email, displayName);

    const viewName = (element: unknown) => {
      const node = element as { type?: unknown };
      return typeof node.type === "function" ? node.type.name : "";
    };

    const followPage = async (path: string) => {
      const url = new URL(path, "http://localhost:3000");
      browserLocation.pathname = url.pathname;
      browserLocation.search = url.search.replace(/^\?/, "");

      return app.gateRequest(
        new NextRequest(`http://localhost:3000${path}`, {
          headers: headerState(),
        }),
      );
    };

    const linkHref = (element: unknown) => {
      const node = element as { props?: { href?: string } };
      assert.equal(viewName(element), "SignInLink");
      return new URL(String(node.props?.href), "http://localhost:3000");
    };

    const headerLink = async () => {
      const shell = app.HeaderSignIn({ account: null }) as {
        props?: { fallback?: unknown };
      };
      const loading = linkHref(shell.props?.fallback);
      const settled = await app.HeaderAccount();
      assert.equal(viewName(settled), "CurrentSignInLink");
      const ready = linkHref(
        (settled as { type: (props: unknown) => unknown }).type(
          (settled as { props?: unknown }).props,
        ),
      );
      assert.equal(ready.pathname, loading.pathname);
      assert.equal(ready.search, loading.search);
      return ready;
    };

    const signInTo = async (href: URL) => {
      const returnPath = href.searchParams.get("next");
      const fields: Record<string, string> = {
        email,
        password: "longpass",
      };

      if (returnPath) {
        fields.next = returnPath;
      }

      const signedIn = await redirected(() =>
        app.signInAction(app.initialAuthFormState, formData(fields)),
      );
      assert.equal((await app.getAuthUser())?.email, email);
      await redirected(() => app.signOutAction());
      return signedIn.path;
    };

    const recipeGate = await followPage("/recipes/42");
    assert.equal(recipeGate.headers.get("location"), null);
    const recipeHref = await headerLink();
    assert.equal(recipeHref.pathname, "/login");
    assert.equal(recipeHref.searchParams.get("next"), "/recipes/42");
    assert.equal(await signInTo(recipeHref), "/recipes/42");

    rememberCookie("better-auth.session_token", "rejected");
    const searchGate = await followPage("/cookbook?q=soup");
    assert.equal(searchGate.headers.get("location"), null);
    const searchHref = await headerLink();
    rememberCookie("better-auth.session_token", "");
    assert.equal(searchHref.pathname, "/login");
    assert.equal(searchHref.searchParams.get("next"), "/cookbook?q=soup");
    assert.equal(await signInTo(searchHref), "/cookbook?q=soup");

    for (const path of [
      "/login",
      "/signup",
      "/forgot-password",
      "/reset-password",
      "/reset-password?token=abc",
    ]) {
      const gate = await followPage(path);
      assert.equal(gate.headers.get("location"), null);
      const href = await headerLink();
      assert.equal(href.pathname, "/login");
      assert.equal(href.searchParams.get("next"), null);
      assert.equal(await signInTo(href), "/");
    }

    await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email, password: "longpass" }),
      ),
    );
    const signedInHeader = (await app.HeaderAccount()) as {
      props?: { name?: string };
    };
    assert.equal(viewName(signedInHeader), "UserMenu");
    assert.equal(signedInHeader.props?.name, displayName);
    const cookie = sessionCookie();

    const destination = async (path: string) => {
      const response = await app.gateRequest(
        new NextRequest(`http://localhost:3000${path}`, {
          headers: { cookie: cookieHeader() },
        }),
      );
      const location = response.headers.get("location");
      assert.ok(location);
      return new URL(location, "http://localhost:3000");
    };

    const backToRecipe = await destination("/login?next=/recipes/42");
    assert.equal(`${backToRecipe.pathname}${backToRecipe.search}`, "/recipes/42");
    const hiddenForm = await redirected(() =>
      app.LoginForm({
        searchParams: Promise.resolve({ next: "/recipes/42" }),
      }),
    );
    assert.equal(hiddenForm.path, "/recipes/42");
    assert.equal(hiddenForm.result, null);

    const home = await destination("/login");
    assert.equal(home.pathname, "/");
    assert.equal(home.search, "");
    const noReturn = await redirected(() =>
      app.LoginForm({ searchParams: Promise.resolve({}) }),
    );
    assert.equal(noReturn.path, "/");
    assert.equal(noReturn.result, null);

    for (const returnPath of [
      "/login",
      "/signup",
      "/forgot-password",
      "/reset-password",
    ]) {
      const landed = await destination(
        `/login?next=${encodeURIComponent(returnPath)}`,
      );
      assert.equal(landed.pathname, "/");
      assert.equal(landed.search, "");
      const skipped = await redirected(() =>
        app.LoginForm({ searchParams: Promise.resolve({ next: returnPath }) }),
      );
      assert.equal(skipped.path, "/");
      assert.equal(skipped.result, null);
    }

    for (const returnPath of ["/cookbook", "/recipes/42"]) {
      const landed = await destination(
        `/signup?next=${encodeURIComponent(returnPath)}`,
      );
      assert.equal(landed.pathname, "/");
      assert.equal(landed.search, "");
    }

    const signup = await redirected(() => app.SignupForm());
    assert.equal(signup.path, "/");
    assert.equal(signup.result, null);
    assert.equal(sessionCookie(), cookie);
    assert.equal((await app.getAuthUser())?.email, email);

    useBrowser("rejected");
    rememberCookie("better-auth.session_token", "rejected");
    const rejected = await app.gateRequest(
      new NextRequest("http://localhost:3000/login", {
        headers: { cookie: cookieHeader() },
      }),
    );
    assert.equal(rejected.headers.get("location"), null);
    const shown = (await app.LoginForm({
      searchParams: Promise.resolve({}),
    })) as { props?: { mode?: string } };
    assert.equal(viewName(shown), "AuthForm");
    assert.equal(shown.props?.mode, "sign-in");

    useBrowser("one");
    for (const path of [
      "/forgot-password",
      "/reset-password",
      "/reset-password?token=abc",
    ]) {
      const response = await app.gateRequest(
        new NextRequest(`http://localhost:3000${path}`, {
          headers: { cookie: cookieHeader() },
        }),
      );
      assert.equal(response.headers.get("location"), null);
    }

    const forgot = await app.ForgotPasswordRequest({
      searchParams: Promise.resolve({}),
    });
    assert.equal(viewName(forgot), "ForgotPasswordForm");
    const reset = await app.ResetPasswordRequest({
      searchParams: Promise.resolve({}),
    });
    assert.equal(viewName(reset), "ResetLinkExpired");
    assert.equal((await app.getAuthUser())?.email, email);
    mailbox.stop();
  }, 60_000);

  test("a confirmation link on a browser that already has a session becomes the user from the link", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const ada = "ada-confirm@example.com";
    const grace = "grace-confirm@example.com";
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(ada, "Ada Lovelace", "longpass"),
    );
    await confirmLatest(app, mailbox.messages);
    useBrowser("ada-other");
    await redirected(() =>
      app.signInAction(
        app.initialAuthFormState,
        formData({ email: ada, password: "longpass" }),
      ),
    );
    useBrowser("grace");
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(grace, "Grace Hopper", "longpass"),
    );
    const link = mailbox.messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
    useBrowser("one");
    const response = await app.GET(
      new Request(link, { headers: { cookie: cookieHeader() } }),
    );
    const landed = new URL(response.headers.get("location") ?? "", link);
    const setCookies =
      typeof response.headers.getSetCookie === "function"
        ? response.headers.getSetCookie()
        : [];

    assert.equal(response.status, 302);
    assert.equal(landed.pathname, "/");
    assert.equal(landed.search, "");
    assert.ok(
      setCookies.some((cookie) => {
        return cookie.includes("session_token") && !cookie.toLowerCase().includes("max-age=0");
      }),
    );
    storeResponseCookies(response);
    assert.equal((await app.getAuthUser())?.email, grace);
    useBrowser("ada-other");
    assert.equal((await app.getAuthUser())?.email, ada);
    mailbox.stop();
  }, 20_000);

  test("a confirmation that did not start from a Cookery page lands on the home page", async () => {
    const app = await load();
    const mailbox = app.captureMailbox();
    const email = "off-site-confirm@example.com";
    await app.signUpAction(
      app.initialAuthFormState,
      signUpFields(email, "Ada Lovelace", "longpass"),
    );
    const link = new URL(
      mailbox.messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "",
    );
    link.searchParams.set("callbackURL", "https://evil.example/away");
    const response = await app.GET(new Request(link));
    const landed = new URL(response.headers.get("location") ?? "", link);
    const setCookies =
      typeof response.headers.getSetCookie === "function"
        ? response.headers.getSetCookie()
        : [];

    assert.equal(response.status, 302);
    assert.equal(landed.origin, link.origin);
    assert.equal(landed.pathname, "/");
    assert.equal(landed.search, "");
    assert.ok(
      setCookies.some((cookie) => {
        return cookie.includes("session_token") && !cookie.toLowerCase().includes("max-age=0");
      }),
    );
    storeResponseCookies(response);
    assert.equal((await app.getAuthUser())?.email, email);
    mailbox.stop();
  }, 20_000);
});
