-- A recipe image is required. This migration does not invent an image path
-- and it does not delete recipes. If a recipe row is still saved, it stops
-- and lists sample recipe ids.
--
-- Hand-written, like the cuisine migration, so a generate does not recreate
-- foreign keys that already exist. Do not run drizzle-kit push.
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
    'Recipe image refused to change existing data. Recipes still saved: % (sample recipe ids: %). This migration does not delete recipes. Delete those recipes, then run this migration again.',
    cardinality(recipe_ids),
    coalesce(sample_recipe_ids, 'none');
END $$;
--> statement-breakpoint
ALTER TABLE "recipes" ADD COLUMN "image_path" text NOT NULL;
--> statement-breakpoint
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_image_path_not_blank" CHECK (char_length(btrim("image_path")) > 0);
--> statement-breakpoint
-- Private bucket for the stored file. PGlite has no storage schema, so this
-- is skipped there. Local, preview, and production share one database; do
-- not apply this file outside the production deploy window.
DO $$
BEGIN
  IF to_regnamespace('storage') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'recipe-images',
      'recipe-images',
      false,
      5242880, -- 5 * 1024 * 1024, the same cap as the app
      ARRAY['image/jpeg', 'image/png', 'image/webp']
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;
