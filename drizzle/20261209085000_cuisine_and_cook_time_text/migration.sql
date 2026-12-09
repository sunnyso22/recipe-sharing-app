-- Cuisine is required text. Cook time changes from a required integer of
-- minutes to required text, with no default. This migration does not invent
-- a cuisine or rewrite a cook time, and it does not delete recipes. If a
-- recipe row is still saved, it stops and lists sample recipe ids.
--
-- The previous drizzle snapshot still describes the schema from before
-- better-auth. This migration is hand-written, like the servings migration,
-- so a generate does not recreate foreign keys that already exist.
LOCK TABLE public.recipes IN SHARE ROW EXCLUSIVE MODE;
--> statement-breakpoint
DO $$
DECLARE
  recipe_ids integer[];
  sample_recipe_ids text;
BEGIN
  SELECT coalesce(array_agg(id ORDER BY id), '{}')
  INTO recipe_ids
  FROM public.recipes;

  IF cardinality(recipe_ids) = 0 THEN
    RETURN;
  END IF;

  SELECT string_agg(recipe_id::text, ', ' ORDER BY recipe_id)
  INTO sample_recipe_ids
  FROM unnest(recipe_ids[1:10]) AS recipe_id;

  RAISE EXCEPTION
    'Cuisine and cook time text refused to change existing data. Recipes still saved: % (sample recipe ids: %). This migration does not delete recipes. Delete those recipes, then run this migration again.',
    cardinality(recipe_ids),
    coalesce(sample_recipe_ids, 'none');
END $$;
--> statement-breakpoint
ALTER TABLE "recipes" ADD COLUMN "cuisine" text NOT NULL;
--> statement-breakpoint
ALTER TABLE "recipes" DROP CONSTRAINT "recipes_cook_time_minutes_range";
--> statement-breakpoint
ALTER TABLE "recipes" ALTER COLUMN "cook_time_minutes" SET DATA TYPE text USING "cook_time_minutes"::text;
--> statement-breakpoint
ALTER TABLE "recipes" RENAME COLUMN "cook_time_minutes" TO "cook_time";
--> statement-breakpoint
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_cuisine_not_blank" CHECK (char_length(btrim("cuisine")) > 0);
--> statement-breakpoint
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_cuisine_length" CHECK (char_length("cuisine") <= 60);
--> statement-breakpoint
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_cook_time_not_blank" CHECK (char_length(btrim("cook_time")) > 0);
--> statement-breakpoint
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_cook_time_length" CHECK (char_length("cook_time") <= 60);
