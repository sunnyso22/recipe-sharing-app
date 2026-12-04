-- Servings and cook time are required on every recipe. There is no default:
-- a row cannot be saved without them, and this migration does not invent
-- values. The production database has no recipe rows. If a row is present,
-- adding these columns stops rather than backfilling.
--
-- The previous drizzle snapshot still describes the schema from before
-- better-auth. This migration is hand-written, like that one, so a generate
-- does not recreate foreign keys that already exist.
ALTER TABLE "recipes" ADD COLUMN "servings" integer NOT NULL;
--> statement-breakpoint
ALTER TABLE "recipes" ADD COLUMN "cook_time_minutes" integer NOT NULL;
--> statement-breakpoint
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_servings_range" CHECK ("servings" between 1 and 99);
--> statement-breakpoint
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_cook_time_minutes_range" CHECK ("cook_time_minutes" between 1 and 999);
