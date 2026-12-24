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

Full-app local work needs bun, Docker, and the Supabase CLI.

Install dependencies:

```bash
bun install
```

Start Docker, then start the local Supabase stack:

```bash
supabase start
```

The CLI prints local URLs and keys. Copy the local secret key from that output. You will put it in `SUPABASE_SECRET_KEY`.

Local Auth and the API stay on so historical Drizzle migrations can replay and Storage can serve recipe images; Cookery sessions stay on Better Auth (ADR 0001) and messages stay on Resend (ADR 0002).

Create `.env.local` from the example template. `.env.local` is gitignored:

```bash
cp .env.example .env.local
```

`.env.example` already has the local `DATABASE_URL` and `SUPABASE_URL`. Fill in the empty placeholders:

- `BETTER_AUTH_SECRET`: a long random value that signs sessions
- `SUPABASE_SECRET_KEY`: the local secret key from `supabase start`
- `RESEND_API_KEY`: only if you need confirmation messages and reset messages

Keep Production credentials out of `.env.local`. Local development talks to the local stack.

| Variable | What it is |
| --- | --- |
| `DATABASE_URL` | Postgres connection used by the app and by Drizzle |
| `BETTER_AUTH_SECRET` | Signs sessions |
| `BETTER_AUTH_URL` | Auth base URL |
| `RESEND_API_KEY` | Sends confirmation messages and reset messages |
| `SUPABASE_URL` | Supabase project URL, used by the server for recipe images |
| `SUPABASE_SECRET_KEY` | Supabase secret key, used by the server for the private `recipe-images` bucket |

Apply the committed Drizzle migrations to the local database:

```bash
bun run db:migrate
```

Start the development server:

```bash
bun dev
```

Open [http://localhost:3000](http://localhost:3000).

Stop the local stack when you are done. `supabase stop` keeps local data, so the next `supabase start` brings the same database back:

```bash
supabase stop
```

To recreate a clean local database, reset the stack, then apply migrations again:

```bash
supabase db reset
bun run db:migrate
```

## Database

Schema changes are committed Drizzle migrations in `drizzle/`. Apply them locally with:

```bash
bun run db:migrate
```

That script loads `DATABASE_URL` from `.env.local`.

Do not use `drizzle-kit push`.

Local development uses the local Supabase stack. Vercel Preview and Production share the Production Supabase project. Test schema changes on the local stack first. Apply Production migrations only after the related change is merged, in the same window as the Production deploy. Never apply them from Preview.

Keep Production database credentials out of `.env`. `drizzle.config.ts` loads `.env` by default, so a default Drizzle command would then talk to Production. For a post-merge Production migration, pass Production's database URL explicitly:

```bash
DATABASE_URL='postgresql://...' bunx drizzle-kit migrate
```

Or load an explicit separate env file that is not `.env`:

```bash
bun --env-file=.env.production x drizzle-kit migrate
```

## Checks

Automated tests run on in-memory PGlite and do not need Docker.

```bash
bun run test
bun run lint
bun run build
```

## Deploy

Production is on Vercel at [cookery.sunnyso22.dev](https://cookery.sunnyso22.dev). Set the same environment variables for Production and Preview. Those hosted environments use the Production Supabase project.
