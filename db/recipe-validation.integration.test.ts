import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, test } from "bun:test";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";

const migrationsFolder = join(import.meta.dir, "../drizzle");

const statementsIn = (sqlText: string) => {
  return sqlText
    .split("--> statement-breakpoint")
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
};

const applyMigrations = async (
  database: ReturnType<typeof drizzle>,
  folder = migrationsFolder,
) => {
  const folders = readdirSync(folder)
    .filter((name) => existsSync(join(folder, name, "migration.sql")))
    .sort();

  for (const name of folders) {
    const statements = statementsIn(
      readFileSync(join(folder, name, "migration.sql"), "utf8"),
    );

    await database.transaction(async (tx) => {
      for (const statement of statements) {
        await tx.execute(sql.raw(statement));
      }
    });
  }
};

const client = new PGlite();
const database = drizzle({ client });

const errorCode = (error: unknown) => {
  if (error && typeof error === "object" && "code" in error) {
    return String(error.code);
  }

  return "";
};

const expectRejected = async (statement: string, code: string) => {
  try {
    await client.exec(statement);
  } catch (error) {
    assert.equal(errorCode(error), code);
    return;
  }

  assert.fail(`expected the database to reject: ${statement}`);
};

beforeAll(async () => {
  await client.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY);
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
    LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        CREATE ROLE anon;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        CREATE ROLE authenticated;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        CREATE ROLE service_role;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticator') THEN
        CREATE ROLE authenticator;
      END IF;
    END $$;
  `);
  await applyMigrations(database);
  await client.exec(`
    INSERT INTO "user" (id, name, email, email_verified)
    VALUES ('user_ada', 'Ada', 'ada@example.com', true);
  `);
}, 60_000);

describe("recipe servings and cook time checks", () => {
  test("servings and cook time are required integers with no default", async () => {
    const columns = await client.query<{
      column_name: string;
      data_type: string;
      is_nullable: string;
      column_default: string | null;
    }>(`
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'recipes'
        AND column_name IN ('servings', 'cook_time_minutes')
      ORDER BY column_name
    `);

    assert.deepEqual(columns.rows, [
      {
        column_name: "cook_time_minutes",
        data_type: "integer",
        is_nullable: "NO",
        column_default: null,
      },
      {
        column_name: "servings",
        data_type: "integer",
        is_nullable: "NO",
        column_default: null,
      },
    ]);
  });

  test("a recipe without servings or cook time is rejected", async () => {
    await expectRejected(
      `INSERT INTO recipes (user_id, title, description) VALUES ('user_ada', 'Soup', 'A bowl')`,
      "23502",
    );
  });

  test("servings outside 1 to 99 are rejected", async () => {
    for (const servings of ["0", "-1", "100"]) {
      await expectRejected(
        `INSERT INTO recipes (user_id, title, description, servings, cook_time_minutes) VALUES ('user_ada', 'Soup', 'A bowl', ${servings}, 30)`,
        "23514",
      );
    }
  });

  test("cook time outside 1 to 999 is rejected", async () => {
    for (const minutes of ["0", "-3", "1000"]) {
      await expectRejected(
        `INSERT INTO recipes (user_id, title, description, servings, cook_time_minutes) VALUES ('user_ada', 'Soup', 'A bowl', 4, ${minutes})`,
        "23514",
      );
    }
  });

  test("a fraction is rejected", async () => {
    await expectRejected(
      `INSERT INTO recipes (user_id, title, description, servings, cook_time_minutes) VALUES ('user_ada', 'Soup', 'A bowl', '1.5', '30')`,
      "22P02",
    );
    await expectRejected(
      `INSERT INTO recipes (user_id, title, description, servings, cook_time_minutes) VALUES ('user_ada', 'Soup', 'A bowl', '4', '30.5')`,
      "22P02",
    );
  });

  test("servings and cook time at the bounds are kept", async () => {
    await client.exec(`
      INSERT INTO recipes (user_id, title, description, servings, cook_time_minutes)
      VALUES ('user_ada', 'Bounds', 'A short bake', 1, 999)
    `);
    await client.exec(`
      INSERT INTO recipes (user_id, title, description, servings, cook_time_minutes)
      VALUES ('user_ada', 'Full table', 'A long lunch', 99, 1)
    `);

    const saved = await client.query<{
      title: string;
      servings: number;
      cook_time_minutes: number;
    }>(`
      SELECT title, servings, cook_time_minutes
      FROM recipes
      WHERE title IN ('Bounds', 'Full table')
      ORDER BY title
    `);

    assert.deepEqual(saved.rows, [
      { title: "Bounds", servings: 1, cook_time_minutes: 999 },
      { title: "Full table", servings: 99, cook_time_minutes: 1 },
    ]);
  });
});
