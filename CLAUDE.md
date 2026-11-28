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
- Server-side validation (zod) and authorisation on every entry point; never bypass RLS for reads.
- The service-role key is used ONLY via `systemWriter()` (`src/server/system/admin-client.ts`) to write
  system-authored records (assistant/system messages, task state changes, events, AI usage) AFTER the DAL
  authenticated the user and an RLS-scoped read confirmed ownership. Never to read on a user's behalf.
- AI output is untrusted: the model extracts and drafts; code decides missing fields, state changes and
  whether a reply is shown (`src/domain/ai/`). Replies pass the honesty guard.
- AI providers sit behind `src/server/ai/provider.ts` (Gemini + Anthropic adapters, lazily loaded by
  `registry.ts`, selected by `AI_PROVIDER`). Everything sent to a provider passes `redactForAi()`.
  Never send real user data to Gemini's free tier (its terms allow product use and human review).
- No secrets in code; all config via env (`src/lib/env.ts`). Integrations report honest status (`src/lib/integrations.ts`).
- Budget-conscious: free tiers, no unnecessary API calls or dependencies.
- Don't claim tests passed unless they were run.

## Gated future epics
- **SwaDe Voice & Wake Word Assistant** (`docs/epics/VOICE_ASSISTANT.md`): do NOT build, and don't redesign for it.
  At the end of each phase, check its prerequisites P1–P8. When all are met, state explicitly in the development
  report that the prerequisites for the SwaDe Voice & Wake Word Assistant have been met, and propose Stage 0.

## Next.js 16 notes (this repo)
- `cacheComponents` + `partialPrefetching` are on. Reading `cookies()`/session must happen inside `<Suspense>`.
- Middleware is called `proxy.ts` in Next 16.
- Bundled docs: `node_modules/next/dist/docs/`.

## Database migrations
Applied by the founder in Supabase → SQL Editor (no DB credentials in this environment). Check which are
applied in `docs/DATABASE.md` before relying on a table. Never edit an applied migration.

## Commands
- `npm run dev`: dev server · `npm run build`: production build · `npm run check`: typecheck + lint + tests
- `node scripts/screenshot.mjs <url> <out.png> [w] [h] [full] [js]`: responsive screenshot via local Chrome
- `npm run test:rls`: database isolation tests (live project) · `npm run test:e2e-auth` / `npm run test:e2e-workspace`:
  browser journeys (need `npm start` running)
