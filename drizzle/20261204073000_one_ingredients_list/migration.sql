-- One ingredients list. Former seasoning rows move onto the recipe's
-- ingredients, after the ingredients already there, in seasoning id order.
-- Duplicate names stay as separate rows. A recipe whose combined lists would
-- exceed 50 stops this migration. Nothing is truncated, merged by name, or
-- raised past the cap. The old category cannot be recovered.
--
-- This custom SQL rewrites the recipe-collection guard so only ingredients
-- and instructions remain. Do not strip it on a later generate.
--
-- The previous drizzle snapshot still describes the schema from before
-- better-auth. This migration is hand-written, like the servings migration,
-- so a generate does not recreate foreign keys that already exist.
LOCK TABLE
  public.recipes,
  public.ingredients,
  public.instructions,
  public.seasonings,
  recipe_guard.recipe_collection_counts
IN SHARE ROW EXCLUSIVE MODE;
--> statement-breakpoint
DO $$
DECLARE
  crowded_count bigint;
  sample_recipe_ids text;
BEGIN
  SELECT count(*)
  INTO crowded_count
  FROM (
    SELECT recipe_id
    FROM (
      SELECT recipe_id FROM public.ingredients
      UNION ALL
      SELECT recipe_id FROM public.seasonings
    ) AS rows
    GROUP BY recipe_id
    HAVING count(*) > 50
  ) AS crowded;

  IF crowded_count = 0 THEN
    RETURN;
  END IF;

  SELECT string_agg(recipe_id::text, ', ' ORDER BY recipe_id)
  INTO sample_recipe_ids
  FROM (
    SELECT recipe_id
    FROM (
      SELECT recipe_id FROM public.ingredients
      UNION ALL
      SELECT recipe_id FROM public.seasonings
    ) AS rows
    GROUP BY recipe_id
    HAVING count(*) > 50
    ORDER BY recipe_id
    LIMIT 10
  ) AS sample;

  RAISE EXCEPTION
    'Ingredient merge refused to change existing data. Recipes that would have more than 50 ingredients: % (sample recipe ids: %). This migration does not truncate, merge duplicates, or raise the cap. Edit those recipes, then run this migration again.',
    crowded_count,
    coalesce(sample_recipe_ids, 'none');
END $$;
--> statement-breakpoint
INSERT INTO public.ingredients (recipe_id, name, quantity)
SELECT recipe_id, name, quantity
FROM public.seasonings
ORDER BY recipe_id, id;
--> statement-breakpoint
DELETE FROM public.seasonings;
--> statement-breakpoint
DROP TRIGGER seasonings_collection_limit ON public.seasonings;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION recipe_guard.apply_recipe_child_delta(
  target_recipe_id integer,
  child_table text,
  delta integer,
  missing_ok boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
DECLARE
  next_count integer;
  constraint_name text;
BEGIN
  IF child_table NOT IN ('ingredients', 'instructions') THEN
    RAISE EXCEPTION 'unexpected recipe child table %', child_table
      USING ERRCODE = '0A000';
  END IF;

  IF delta NOT IN (-1, 1) THEN
    RAISE EXCEPTION 'recipe collection counts only move by one row'
      USING ERRCODE = '0A000';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.recipes AS recipe
    WHERE recipe.id = target_recipe_id
  ) THEN
    IF missing_ok THEN
      RETURN;
    END IF;

    RAISE EXCEPTION 'recipe % does not exist', target_recipe_id
      USING ERRCODE = '23503';
  END IF;

  -- Lock the parent before the child foreign key takes its key share, and
  -- before the counter update. Callers lock recipe ids in ascending order.
  PERFORM 1
  FROM public.recipes AS recipe
  WHERE recipe.id = target_recipe_id
  FOR UPDATE;

  constraint_name := CASE child_table
    WHEN 'ingredients' THEN 'recipe_collection_counts_ingredient_count'
    ELSE 'recipe_collection_counts_instruction_count'
  END;

  BEGIN
    IF child_table = 'ingredients' THEN
      UPDATE recipe_guard.recipe_collection_counts AS counts
      SET ingredient_count = counts.ingredient_count + delta
      WHERE counts.recipe_id = target_recipe_id
      RETURNING counts.ingredient_count INTO next_count;
    ELSE
      UPDATE recipe_guard.recipe_collection_counts AS counts
      SET instruction_count = counts.instruction_count + delta
      WHERE counts.recipe_id = target_recipe_id
      RETURNING counts.instruction_count INTO next_count;
    END IF;
  EXCEPTION
    WHEN check_violation THEN
      RAISE EXCEPTION
        '% for recipe % must stay between 0 and 50',
        child_table,
        target_recipe_id
        USING ERRCODE = '23514',
              CONSTRAINT = constraint_name;
  END;

  IF next_count IS NULL THEN
    IF missing_ok AND delta < 0 THEN
      RETURN;
    END IF;

    RAISE EXCEPTION 'recipe % has no collection counter', target_recipe_id
      USING ERRCODE = '23503';
  END IF;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION recipe_guard.enforce_recipe_child_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF TG_TABLE_NAME NOT IN ('ingredients', 'instructions') THEN
    RAISE EXCEPTION 'recipe_guard.enforce_recipe_child_limit cannot run on %', TG_TABLE_NAME
      USING ERRCODE = '0A000';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.recipe_id IS NOT DISTINCT FROM OLD.recipe_id THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    PERFORM recipe_guard.apply_recipe_child_delta(OLD.recipe_id, TG_TABLE_NAME, -1, true);
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' THEN
    PERFORM recipe_guard.apply_recipe_child_delta(NEW.recipe_id, TG_TABLE_NAME, 1, false);
    RETURN NEW;
  END IF;

  -- Moving a row. Lock the lower recipe id first so two moves cannot deadlock.
  IF OLD.recipe_id < NEW.recipe_id THEN
    PERFORM recipe_guard.apply_recipe_child_delta(OLD.recipe_id, TG_TABLE_NAME, -1, true);
    PERFORM recipe_guard.apply_recipe_child_delta(NEW.recipe_id, TG_TABLE_NAME, 1, false);
  ELSE
    PERFORM recipe_guard.apply_recipe_child_delta(NEW.recipe_id, TG_TABLE_NAME, 1, false);
    PERFORM recipe_guard.apply_recipe_child_delta(OLD.recipe_id, TG_TABLE_NAME, -1, true);
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
ALTER TABLE recipe_guard.recipe_collection_counts
  DROP CONSTRAINT "recipe_collection_counts_seasoning_count";
--> statement-breakpoint
ALTER TABLE recipe_guard.recipe_collection_counts
  DROP COLUMN "seasoning_count";
--> statement-breakpoint
DROP TABLE public.seasonings;
