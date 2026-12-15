# Cookery

Cookery is a recipe-sharing website. People sign up, confirm their email, sign in, and share recipes they own. The live site is [cookery.sunnyso22.dev](https://cookery.sunnyso22.dev).

A saved recipe has one recipe image, a cuisine, servings, cook time, ingredients, and instructions. Signed-in users keep the recipes they created in their cookbook, and can bookmark recipes.

## Stack

- Next.js and React, written in TypeScript
- bun
- Postgres on Supabase, accessed with Drizzle
- better-auth for sessions
- Resend for confirmation and reset messages
- Supabase Storage for the recipe image, in the private `recipe-images` bucket
- Deployed on Vercel

## Local development

Install dependencies:

```bash
bun install
```

Create `.env.local` in the project root. It is gitignored. Put these server-only variables in it:

```bash
DATABASE_URL=
BETTER_AUTH_SECRET=
BETTER_AUTH_URL=http://localhost:3000
RESEND_API_KEY=
SUPABASE_URL=
SUPABASE_SECRET_KEY=
```

| Variable | What it is |
| --- | --- |
| `DATABASE_URL` | Postgres connection used by the app and by Drizzle |
| `BETTER_AUTH_SECRET` | Signs sessions |
| `BETTER_AUTH_URL` | Auth base URL |
| `RESEND_API_KEY` | Sends confirmation and password-reset messages |
| `SUPABASE_URL` | Supabase project URL, used by the server for recipe images |
| `SUPABASE_SECRET_KEY` | Supabase secret key, used by the server for the private `recipe-images` bucket |

Do not prefix these names with `NEXT_PUBLIC_`. `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are not read by the app. The public key cannot read the private bucket.

`PASSWORD_RECOVERY_COOKIE_SECRET` is not used. Password reset checks the token in the database.

Start the development server:

```bash
bun dev
```

Open [http://localhost:3000](http://localhost:3000).

## Database

Schema changes are committed Drizzle migrations in `drizzle/`. Apply them with:

```bash
bunx drizzle-kit migrate
```

`drizzle.config.ts` loads `DATABASE_URL` from `.env`. If that variable is only in `.env.local`, use:

```bash
bun --env-file=.env.local x drizzle-kit migrate
```

Do not use `drizzle-kit push`.

Local development, Vercel Preview, and production share the same production database. Apply a migration only after the related change is merged, in the same window as the production deploy. Do not apply it beforehand, and do not apply it from Preview.

## Checks

```bash
bun test
bun run lint
bun run build
```

## Deploy

Production is on Vercel at [cookery.sunnyso22.dev](https://cookery.sunnyso22.dev). Set the same environment variables for Production and Preview. `VERCEL_ENV`, `VERCEL_URL`, and `NODE_ENV` are set by Vercel or Next.js.
