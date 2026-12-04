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

const migrationNames = () => {
  return readdirSync(migrationsFolder)
    .filter((name) => existsSync(join(migrationsFolder, name, "migration.sql")))
    .sort();
};

const applyMigrations = async (
  database: ReturnType<typeof drizzle>,
  before?: string,
) => {
  const folders = migrationNames().filter((name) => !before || name < before);

  for (const name of folders) {
    const statements = statementsIn(
      readFileSync(join(migrationsFolder, name, "migration.sql"), "utf8"),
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

const errorText = (error: unknown) => {
  const parts: string[] = [];
  const seen = new Set<unknown>();
  let current: unknown = error;

  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    if ("message" in current && typeof current.message === "string") {
      parts.push(current.message);
    }
    current = "cause" in current ? current.cause : undefined;
  }

  return parts.join("\n");
};

const errorCode = (error: unknown) => {
  if (error && typeof error === "object" && "code" in error) {
    return String(error.code);
  }
  if (error && typeof error === "object" && "cause" in error) {
    return errorCode(error.cause);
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
  await client.exec(authStub);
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

const authStub = `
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
`;

const openDatabase = async (before?: string) => {
  const next = new PGlite();
  const db = drizzle({ client: next });
  await next.exec(authStub);
  await applyMigrations(db, before);
  await next.exec(`
    INSERT INTO "user" (id, name, email, email_verified)
    VALUES ('user_ada', 'Ada', 'ada@example.com', true);
  `);
  return next;
};

const mergeName = () => {
  return migrationNames().find((name) => name.endsWith("_one_ingredients_list"));
};

const runMerge = async (next: PGlite) => {
  const name = mergeName();
  assert.ok(name, "the ingredients merge migration is missing");
  const db = drizzle({ client: next });
  const statements = statementsIn(
    readFileSync(join(migrationsFolder, name, "migration.sql"), "utf8"),
  );

  await db.transaction(async (tx) => {
    for (const statement of statements) {
      await tx.execute(sql.raw(statement));
    }
  });
};

describe("one ingredients list migration", () => {
  test("a merged list over 50 stops the migration and names the recipe", async () => {
    const name = mergeName();
    assert.ok(name);
    const next = await openDatabase(name);
    const created = await next.query<{ id: number }>(`
      INSERT INTO recipes (user_id, title, description, servings, cook_time_minutes)
      VALUES ('user_ada', 'Too many', 'A long list', 4, 30)
      RETURNING id
    `);
    const recipeId = created.rows[0]?.id;
    assert.equal(typeof recipeId, "number");
    await next.exec(`
      INSERT INTO ingredients (recipe_id, name, quantity)
      SELECT ${recipeId}, 'item ' || item, '1'
      FROM generate_series(1, 40) AS item
    `);
    await next.exec(`
      INSERT INTO seasonings (recipe_id, name, quantity)
      SELECT ${recipeId}, 'seasoning ' || item, '1 pinch'
      FROM generate_series(1, 11) AS item
    `);

    try {
      await runMerge(next);
      assert.fail("the migration should have stopped");
    } catch (error) {
      assert.match(errorText(error), new RegExp(`sample recipe ids: ${recipeId}`));
    }

    const counts = await next.query<{ ingredients: number; seasonings: number }>(`
      SELECT
        (SELECT count(*) FROM ingredients WHERE recipe_id = ${recipeId}) AS ingredients,
        (SELECT count(*) FROM seasonings WHERE recipe_id = ${recipeId}) AS seasonings
    `);
    assert.deepEqual(counts.rows, [{ ingredients: 40, seasonings: 11 }]);
  }, 60_000);

  test("former seasonings follow the ingredients, duplicates included", async () => {
    const name = mergeName();
    assert.ok(name);
    const next = await openDatabase(name);
    const created = await next.query<{ id: number }>(`
      INSERT INTO recipes (user_id, title, description, servings, cook_time_minutes)
      VALUES ('user_ada', 'Soup', 'A bowl', 4, 30)
      RETURNING id
    `);
    const recipeId = created.rows[0]?.id;
    assert.equal(typeof recipeId, "number");
    await next.exec(`
      INSERT INTO ingredients (recipe_id, name, quantity) VALUES
        (${recipeId}, 'Flour', '200 g'),
        (${recipeId}, 'Salt', '1 tsp')
    `);
    await next.exec(`
      INSERT INTO seasonings (recipe_id, name, quantity) VALUES
        (${recipeId}, 'Salt', '1 pinch'),
        (${recipeId}, 'Pepper', '1 tsp')
    `);

    await runMerge(next);

    const items = await next.query<{ name: string; quantity: string }>(`
      SELECT name, quantity
      FROM ingredients
      WHERE recipe_id = ${recipeId}
      ORDER BY id
    `);
    assert.deepEqual(items.rows, [
      { name: "Flour", quantity: "200 g" },
      { name: "Salt", quantity: "1 tsp" },
      { name: "Salt", quantity: "1 pinch" },
      { name: "Pepper", quantity: "1 tsp" },
    ]);

    const tables = await next.query<{ table_name: string }>(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'seasonings'
    `);
    assert.deepEqual(tables.rows, []);

    const columns = await next.query<{ column_name: string }>(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'recipe_guard'
        AND table_name = 'recipe_collection_counts'
        AND column_name = 'seasoning_count'
    `);
    assert.deepEqual(columns.rows, []);

    const guards = await next.query<{ definition: string }>(`
      SELECT pg_get_functiondef(function_oid) AS definition
      FROM (
        VALUES
          ('recipe_guard.apply_recipe_child_delta(integer, text, integer, boolean)'::regprocedure),
          ('recipe_guard.enforce_recipe_child_limit()'::regprocedure)
      ) AS functions(function_oid)
    `);
    for (const guard of guards.rows) {
      assert.equal(guard.definition.toLowerCase().includes("seasoning"), false);
    }

    try {
      await next.exec(`
        INSERT INTO ingredients (recipe_id, name, quantity)
        SELECT ${recipeId}, 'extra ' || item, '1'
        FROM generate_series(1, 47) AS item
      `);
      assert.fail("a 51st ingredient should have been rejected");
    } catch (error) {
      assert.equal(errorCode(error), "23514");
    }

    const kept = await next.query<{ total: number }>(`
      SELECT count(*)::int AS total
      FROM ingredients
      WHERE recipe_id = ${recipeId}
    `);
    assert.deepEqual(kept.rows, [{ total: 4 }]);

    try {
      await next.exec(`
        INSERT INTO instructions (recipe_id, step_number, description)
        SELECT ${recipeId}, item, 'Stir'
        FROM generate_series(1, 51) AS item
      `);
      assert.fail("a 51st instruction should have been rejected");
    } catch (error) {
      assert.equal(errorCode(error), "23514");
    }
  }, 60_000);
});
