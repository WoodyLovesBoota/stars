# stars — AI Agent Trends Dashboard

A website that builds daily, weekly, and monthly trends from GitHub star growth, picks out **only the repositories related to AI agents**, and shows them as summary cards written in Korean.

Each card has a one-line intro, a description, install steps, usage, an example, and a prompt you can paste straight into Claude Code.

- The site is in Korean only.
- Repositories that are not agent-related are never shown. The classification criteria live in [`packages/shared/prompts/classify.md`](packages/shared/prompts/classify.md).
- It runs with zero model API cost. All LLM work is done on a Mac mini by the Codex CLI (`codex exec`) signed in with a ChatGPT account. No LLM is called with an API key.

## How it works

```
[GitHub Actions, daily 00:00 UTC]
  collector: scrape GitHub Trending + Search API → save repos, star snapshots, rankings
           → queue new repos and repos with a changed README in ai_jobs
                     │
                     ▼  Supabase Postgres
[Mac mini launchd, every hour]
  worker: claim a job → rule-based filter → classify and summarize with codex exec
        → save results → call the Vercel Deploy Hook
                     │
                     ▼
[Vercel] Next.js reads the DB and builds static pages (ISR)
```

The Mac mini accepts no inbound connections. The worker pulls jobs from the database.

## Tech stack

| Area | Technology |
| --- | --- |
| Language | TypeScript (Node 20+), pnpm workspace |
| Web | Next.js 16 App Router, Sass CSS Modules, inline SVG charts |
| Database | Supabase Postgres (RLS, `supabase/migrations`) |
| Collection | GitHub Actions cron |
| AI worker | macOS launchd + Codex CLI `codex exec --output-schema` |
| Validation | zod (every LLM output is validated again) |
| Hosting | Vercel |

## Repository layout

```
apps/web/            Next.js site (read-only DB access)
packages/shared/     Shared types, categories, prompts, output schemas
packages/collector/  Collector that runs in GitHub Actions
packages/worker/     AI worker that runs on the Mac mini
supabase/migrations/ Database schema
docs/WORKER.md       Mac mini worker setup guide (Korean)
```

## Running locally

You need Node 20 or later, pnpm (`corepack enable`), and a Supabase project.

```bash
pnpm i
cp .env.example .env     # for collector and worker (repo root)
# for the web app, put SUPABASE_URL and SUPABASE_ANON_KEY in apps/web/.env.local
```

Apply the SQL files in `supabase/migrations/` in order to set up the schema.

| Command | What it does |
| --- | --- |
| `pnpm --filter web dev` | Start the web dev server |
| `pnpm --filter collector start -- --dry-run` | Run the collector without writing to the DB |
| `pnpm --filter worker start -- --once --dry-run` | Run the worker once without writing to the DB |
| `pnpm -r test` | Run all tests |
| `pnpm -r build` | Build and type-check everything |

Without Supabase keys, the web app starts locally with an empty state.

See [`.env.example`](.env.example) and section 8 of [`CLAUDE.md`](CLAUDE.md) for the environment variables. Worker operations (launchd, Codex login) are described in [`docs/WORKER.md`](docs/WORKER.md).

## Ranking

- Until there are 30 days of snapshots, the "stars gained in period" from the GitHub Trending page is used as is.
- After that, growth is computed directly: `Δd = S(t) − S(t−d)` for d = 1, 7, 30.
- Hot score: `hot = Δ × log10(1 + Δ / (S(t−d) + 100) × 100)`

## Summary accuracy and security

- Install commands and examples are saved only if they **appear verbatim in the README**. Code checks this before saving.
- READMEs are treated as untrusted input, so two things are enforced:
  - The Codex process receives only allowlisted environment variables.
  - Every LLM output is checked for secrets before it is saved ([`leak-guard.ts`](packages/worker/src/leak-guard.ts)).
- The web app only reads, using the anon key under RLS. Only the collector and worker write, using the service role key.

If you find a security issue, please report it through GitHub's private vulnerability reporting instead of a public issue.
