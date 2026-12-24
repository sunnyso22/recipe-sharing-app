<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Agent skills

### Issue tracker

Issues are tracked as GitHub issues in `sunnyso22/recipe-sharing-app`. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Local database

Cloud agents and local agents use this when they run Cookery, verify a full-app flow in a browser, or apply schema changes.

Local Auth and the API stay on so historical Drizzle migrations can replay and Storage can serve recipe images; Cookery sessions stay on Better Auth (ADR 0001) and messages stay on Resend (ADR 0002).

1. Keep automated tests on in-memory PGlite: `bun run test`. Done when the suite finishes with no Docker and no remote database.
2. When you verify a full-app flow in a browser and Docker is available, start your own self-contained local stack: `supabase start`. Done when the CLI prints the local API URL, database URL, and secret key.
3. Copy `.env.example` to `.env.local`. Put the local secret key from that output in `SUPABASE_SECRET_KEY`, and set `BETTER_AUTH_SECRET` to a local random value. Set `RESEND_API_KEY` only when the flow needs confirmation messages or reset messages. Done when `.env.local` points `DATABASE_URL` and `SUPABASE_URL` at the local stack, `SUPABASE_SECRET_KEY` is the local stack secret, and `BETTER_AUTH_SECRET` is set to a local random value.
4. Apply migrations inside this environment: `bun run db:migrate`. Done when the command exits 0 and the local database has the app tables and the private `recipe-images` bucket.
5. If Docker is unavailable in the sandbox, run `bun run test` on PGlite and note that limitation in PR evidence. Done when the PR evidence states that full-app browser verification against the local stack was skipped because Docker was unavailable.
6. Point every database and Storage connection at the local stack or at PGlite. Never connect to Production. Done when every database and Storage connection used in this environment points at the local stack or PGlite.
