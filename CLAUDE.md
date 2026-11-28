@AGENTS.md

# SwaDe — working agreement for coding sessions

SwaDe is an AI-powered task execution platform for India (Next.js 16 + Supabase).
The master product brief lives in the founder's prompt; its rules are summarised here.

## Start of every session
1. Read `docs/PROJECT_STATUS.md`, `docs/TASK_BACKLOG.md`, `docs/IMPLEMENTATION_PLAN.md`, `docs/ARCHITECTURE.md`.
2. Run `git status` and `git log --oneline -10`. Verify that the claimed work actually exists.
3. Run `npm run check` (typecheck + lint + unit tests) before changing anything.
4. Continue with the next incomplete item of the current phase.

## End of every phase
Run tests → fix → update `docs/PROJECT_STATUS.md`, `docs/TASK_BACKLOG.md`, `docs/CHANGELOG.md`
and any affected docs (ARCHITECTURE, DATABASE, API, SECURITY, TESTING, INTEGRATIONS) → commit when the founder approves.

## Non-negotiables
- Never fake functionality: no placeholder buttons that look operational, no simulated payments,
  bookings, confirmations, providers, ratings, reviews or availability.
- Consequential actions need explicit user approval (`src/domain/approvals/risk.ts`).
- Task state changes go through `checkTransition` (`src/domain/tasks/state-machine.ts`).
- The AI never gets unrestricted DB access; it proposes structured plans and calls registered tools.
- Server-side validation (zod) and authorisation on every entry point; never bypass RLS.
- No secrets in code; all config via env (`src/lib/env.ts`). Integrations report honest status (`src/lib/integrations.ts`).
- Budget-conscious: free tiers, no unnecessary API calls or dependencies.
- Don't claim tests passed unless they were run.

## Next.js 16 notes (this repo)
- `cacheComponents` + `partialPrefetching` are on. Reading `cookies()`/session must happen inside `<Suspense>`.
- Middleware is called `proxy.ts` in Next 16.
- Bundled docs: `node_modules/next/dist/docs/`.

## Commands
- `npm run dev`: dev server · `npm run build`: production build · `npm run check`: typecheck + lint + tests
- `node scripts/screenshot.mjs <url> <out.png> [w] [h] [full] [js]`: responsive screenshot via local Chrome
