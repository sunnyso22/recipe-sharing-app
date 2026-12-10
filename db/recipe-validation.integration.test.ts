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

const sixtyCharacters =
  "abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzabcdefgh";
const sixtyOneCharacters =
  "abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzabcdefghi";

describe("recipe servings and cook time checks", () => {
  test("cuisine and cook time are required text with no default", async () => {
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
        AND column_name IN ('servings', 'cook_time', 'cook_time_minutes', 'cuisine')
      ORDER BY column_name
    `);

    assert.deepEqual(columns.rows, [
      {
        column_name: "cook_time",
        data_type: "text",
        is_nullable: "NO",
        column_default: null,
      },
      {
        column_name: "cuisine",
        data_type: "text",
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

  test("a recipe without cuisine or cook time is rejected", async () => {
    await expectRejected(
      `INSERT INTO recipes (user_id, title, description, servings, cook_time) VALUES ('user_ada', 'Soup', 'A bowl', 4, '30 mins')`,
      "23502",
    );
    await expectRejected(
      `INSERT INTO recipes (user_id, title, description, servings, cuisine) VALUES ('user_ada', 'Soup', 'A bowl', 4, 'Italian')`,
      "23502",
    );
  });

  test("servings outside 1 to 99 are rejected", async () => {
    for (const servings of ["0", "-1", "100"]) {
      await expectRejected(
        `INSERT INTO recipes (user_id, title, description, cuisine, servings, cook_time, image_path) VALUES ('user_ada', 'Soup', 'A bowl', 'Italian', ${servings}, '30 mins', 'recipes/soup.jpg')`,
        "23514",
      );
    }
  });

  test("blank and whitespace-only cuisine and cook time are rejected", async () => {
    for (const cuisine of ["''", "'   '"]) {
      await expectRejected(
        `INSERT INTO recipes (user_id, title, description, cuisine, servings, cook_time, image_path) VALUES ('user_ada', 'Soup', 'A bowl', ${cuisine}, 4, '30 mins', 'recipes/soup.jpg')`,
        "23514",
      );
    }

    for (const cookTime of ["''", "'   '"]) {
      await expectRejected(
        `INSERT INTO recipes (user_id, title, description, cuisine, servings, cook_time, image_path) VALUES ('user_ada', 'Soup', 'A bowl', 'Italian', 4, ${cookTime}, 'recipes/soup.jpg')`,
        "23514",
      );
    }
  });

  test("cuisine and cook time over 60 characters are rejected", async () => {
    await expectRejected(
      `INSERT INTO recipes (user_id, title, description, cuisine, servings, cook_time, image_path) VALUES ('user_ada', 'Soup', 'A bowl', '${sixtyOneCharacters}', 4, '30 mins', 'recipes/soup.jpg')`,
      "23514",
    );
    await expectRejected(
      `INSERT INTO recipes (user_id, title, description, cuisine, servings, cook_time, image_path) VALUES ('user_ada', 'Soup', 'A bowl', 'Italian', 4, '${sixtyOneCharacters}', 'recipes/soup.jpg')`,
      "23514",
    );
  });

  test("a fraction of a serving is rejected", async () => {
    await expectRejected(
      `INSERT INTO recipes (user_id, title, description, cuisine, servings, cook_time) VALUES ('user_ada', 'Soup', 'A bowl', 'Italian', '1.5', '30 mins')`,
      "22P02",
    );
  });

  test("servings at the bounds and written cook times are kept", async () => {
    await client.exec(`
      INSERT INTO recipes (user_id, title, description, cuisine, servings, cook_time, image_path)
      VALUES ('user_ada', 'Bounds', 'A short bake', '${sixtyCharacters}', 1, '1 hour', 'recipes/bounds.jpg')
    `);
    await client.exec(`
      INSERT INTO recipes (user_id, title, description, cuisine, servings, cook_time, image_path)
      VALUES ('user_ada', 'Full table', 'A long lunch', 'Hong Kong', 99, '1 hours 30 mins', 'recipes/full.jpg')
    `);
    await client.exec(`
      INSERT INTO recipes (user_id, title, description, cuisine, servings, cook_time, image_path)
      VALUES ('user_ada', 'Half hours', 'A slow stew', 'Italian', 4, '1.5 hours', 'recipes/half.jpg')
    `);
    await client.exec(`
      INSERT INTO recipes (user_id, title, description, cuisine, servings, cook_time, image_path)
      VALUES ('user_ada', 'Untrimmed', 'A note', 'Italian', 4, '  30 mins  ', 'recipes/note.jpg')
    `);

    const saved = await client.query<{
      title: string;
      cuisine: string;
      servings: number;
      cook_time: string;
    }>(`
      SELECT title, cuisine, servings, cook_time
      FROM recipes
      WHERE title IN ('Bounds', 'Full table', 'Half hours', 'Untrimmed')
      ORDER BY title
    `);

    assert.deepEqual(saved.rows, [
      {
        title: "Bounds",
        cuisine: sixtyCharacters,
        servings: 1,
        cook_time: "1 hour",
      },
      {
        title: "Full table",
        cuisine: "Hong Kong",
        servings: 99,
        cook_time: "1 hours 30 mins",
      },
      {
        title: "Half hours",
        cuisine: "Italian",
        servings: 4,
        cook_time: "1.5 hours",
      },
      {
        title: "Untrimmed",
        cuisine: "Italian",
        servings: 4,
        cook_time: "  30 mins  ",
      },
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

const cuisineMigrationName = () => {
  return migrationNames().find((name) =>
    name.endsWith("_cuisine_and_cook_time_text"),
  );
};

const runMigrationFolder = async (
  next: PGlite,
  folderName: string | undefined,
  missingMessage: string,
) => {
  assert.ok(folderName, missingMessage);
  const db = drizzle({ client: next });
  const statements = statementsIn(
    readFileSync(join(migrationsFolder, folderName, "migration.sql"), "utf8"),
  );

  await db.transaction(async (tx) => {
    for (const statement of statements) {
      await tx.execute(sql.raw(statement));
    }
  });
};

describe("cuisine and cook time text migration", () => {
  test("a saved recipe stops the migration and is not deleted", async () => {
    const name = cuisineMigrationName();
    assert.ok(name);
    const next = await openDatabase(name);
    const created = await next.query<{ id: number }>(`
      INSERT INTO recipes (user_id, title, description, servings, cook_time_minutes)
      VALUES ('user_ada', 'Soup', 'A bowl', 4, 30)
      RETURNING id
    `);
    const recipeId = created.rows[0]?.id;
    assert.equal(typeof recipeId, "number");

    try {
      await runMigrationFolder(
        next,
        cuisineMigrationName(),
        "the cuisine and cook time migration is missing",
      );
      assert.fail("the migration should have stopped");
    } catch (error) {
      assert.match(
        errorText(error),
        new RegExp(`sample recipe ids: ${recipeId}`),
      );
      assert.match(errorText(error), /does not delete recipes/);
    }

    const kept = await next.query<{
      id: number;
      title: string;
      cook_time_minutes: number;
    }>(`
      SELECT id, title, cook_time_minutes
      FROM recipes
      WHERE id = ${recipeId}
    `);
    assert.deepEqual(kept.rows, [
      { id: recipeId, title: "Soup", cook_time_minutes: 30 },
    ]);
  }, 60_000);
});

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
      await runMigrationFolder(
        next,
        mergeName(),
        "the ingredients merge migration is missing",
      );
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

    await runMigrationFolder(
      next,
      mergeName(),
      "the ingredients merge migration is missing",
    );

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

const recipeImageMigrationName = () => {
  return migrationNames().find((name) => name.endsWith("_recipe_image"));
};

describe("recipe image migration", () => {
  test("a saved recipe stops the migration and is not deleted", async () => {
    const name = recipeImageMigrationName();
    assert.ok(name);
    const next = await openDatabase(name);
    const created = await next.query<{ id: number }>(`
      INSERT INTO recipes (user_id, title, description, cuisine, servings, cook_time)
      VALUES ('user_ada', 'Soup', 'A bowl', 'Italian', 4, '30 mins')
      RETURNING id
    `);
    const recipeId = created.rows[0]?.id;
    assert.equal(typeof recipeId, "number");

    try {
      await runMigrationFolder(
        next,
        recipeImageMigrationName(),
        "the recipe image migration is missing",
      );
      assert.fail("the migration should have stopped");
    } catch (error) {
      assert.match(
        errorText(error),
        new RegExp(`sample recipe ids: ${recipeId}`),
      );
      assert.match(errorText(error), /does not delete recipes/);
    }

    const kept = await next.query<{
      id: number;
      title: string;
      cuisine: string;
      cook_time: string;
    }>(`
      SELECT id, title, cuisine, cook_time
      FROM recipes
      WHERE id = ${recipeId}
    `);
    assert.deepEqual(kept.rows, [
      {
        id: recipeId,
        title: "Soup",
        cuisine: "Italian",
        cook_time: "30 mins",
      },
    ]);

    const imageColumn = await next.query<{ column_name: string }>(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'recipes'
        AND column_name = 'image_path'
    `);
    assert.deepEqual(imageColumn.rows, []);
  }, 60_000);

  test("a saved recipe has a recipe image, and a blank one is rejected", async () => {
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
        AND column_name = 'image_path'
    `);

    assert.deepEqual(columns.rows, [
      {
        column_name: "image_path",
        data_type: "text",
        is_nullable: "NO",
        column_default: null,
      },
    ]);

    await expectRejected(
      `INSERT INTO recipes (user_id, title, description, cuisine, servings, cook_time) VALUES ('user_ada', 'No image', 'A bowl', 'Italian', 4, '30 mins')`,
      "23502",
    );

    for (const imagePath of ["''", "'   '"]) {
      await expectRejected(
        `INSERT INTO recipes (user_id, title, description, cuisine, servings, cook_time, image_path) VALUES ('user_ada', 'Blank image', 'A bowl', 'Italian', 4, '30 mins', ${imagePath})`,
        "23514",
      );
    }

    await client.exec(`
      INSERT INTO recipes (user_id, title, description, cuisine, servings, cook_time, image_path)
      VALUES ('user_ada', 'With image', 'A bowl', 'Italian', 4, '30 mins', 'recipes/soup.jpg')
    `);

    const saved = await client.query<{ image_path: string }>(`
      SELECT image_path
      FROM recipes
      WHERE title = 'With image'
    `);
    assert.deepEqual(saved.rows, [{ image_path: "recipes/soup.jpg" }]);
  });
});
