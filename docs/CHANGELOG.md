# Changelog

## 2026-11-28: Phase 6 verified live
### Fixed
- After an approval the engine could target a step from a superseded plan version. Now scoped to the approval's plan, plus a `PLAN_SUPERSEDED` gate check.
- Sign-in/sign-up forms were client-only (`useSearchParams`). They're now server-rendered from page props, so sign-in works before or without JavaScript.
- `Date.now()` during prerender from supabase-js session checks on every `/app` route. Fixed with `await connection()` in `createSupabaseServerClient`.
### Tests
- RLS 54/54. Workspace e2e 22/22 (390px, cold server) and 21/21 (1280px). Auth e2e 15/15. New: no-JS sign-in step, step-linked cascade check, cleanup failures reported.

## 2026-11-28: Phase 6 (execution engine and approvals, code complete)

### Added
- Migration `20261128210000_execution_and_approvals.sql` (`task_approvals`, `tool_runs`, transition `AWAITING_APPROVAL → PLANNED`).
- `src/domain/execution/` (gate, approval lifecycle, tool registry) with 26 tests. `src/server/execution/executor.ts`, `src/server/approvals/service.ts`, `decideApprovalAction`.
- Approval card (summary, impact, cost, expiry, "I understand" for high risk). Approval-aware plan step labels. Timeline events.

### Changed
- Plans start all steps pending. SwaDe's own steps run through the executor (audited) instead of being marked done by the template. `buildPlan(intent)` no longer takes data.
- Capability `approve` is available (approvals exist). Requests are created only for performable actions.
- Details are locked while an approval is pending or the task is under way (server-enforced).
- `transitionTask` accepts evidence context (e.g. `hasValidApproval`).
- The parity test reads transitions from every migration.

## 2026-11-28: Phase 5 verified live
- Migration applied. RLS 41/41, workspace e2e 17/17 at 390px and 1280px, auth e2e 15/15.
- e2e: new tasks now show "Needs a few details" (rules seed details and ask for the rest).

## 2026-11-28: Phase 5 (task engine, code complete)

### Added
- Migration `20261128190000_task_plans.sql` (`task_plans`, `task_steps`, constraints, RLS).
- `src/domain/plans/`: capability registry, deterministic templates, quotation brief, details-form schema and quick-read seeding (29 tests).
- `src/server/plans/service.ts` (`ensurePlan`), `src/server/tasks/requirements.ts` (`saveRequirements`), `saveRequirementsAction`.
- UI: "Add the missing details" form, plan view with honest step labels and the brief, "Edit details" → new plan version.
- e2e planning steps and RLS plan checks.

### Changed
- New tasks without AI start from details found by the rules and move to "Needs a few details" (or straight to a plan).
- The AI engine triggers planning when the conversation completes the details.
- The rule-based read no longer treats "near me" as a location.
- The task page degrades safely if the plans table isn't migrated yet.

## 2026-11-28: Roadmap: Voice & Wake Word Assistant epic recorded
- Added `docs/epics/VOICE_ASSISTANT.md` (vision, trigger prerequisites P1–P8, stages 0–6, Android/iOS considerations, privacy and legal risks, testing requirements, compatibility notes). Referenced from the implementation plan, backlog, decisions (D20), architecture and project status. No code changes.

## 2026-11-28: Gemini provider + live verification of Phases 3–4

### Added
- Google Gemini provider (`src/server/ai/gemini.ts`, `gemini-helpers.ts`): `@google/genai` Interactions API, structured JSON output, `store: false`, timeouts, no SDK retries. Defaults `gemini-3.5-flash-lite` / `gemini-3.8-flash`.
- `AI_PROVIDER=gemini`, `GEMINI_API_KEY`, `GEMINI_TIER`. Lazy adapter loading (Anthropic SDK only loaded when selected).
- `redactForAi()`: phone numbers, emails, Aadhaar, PAN, cards and UPI IDs removed before any provider call.
- `QuotaCooldown` circuit breakers for quota (429) and setup errors (401/403), with honest notices.

### Changed
- `getAiProvider()` is async (lazy import). `isAiAvailable()` excludes a provider paused after a setup error.
- Free-tier AI calls are logged with cost 0.
- Task actions invalidate the workspace layout so the sidebar updates.

### Fixed
- Stale sidebar after create/cancel. UI promising an assistant while the provider failed. Gemini error classification for subclassed errors. e2e scripts updated for the Phase 3 layout.

### Verified
- RLS 32/32, auth e2e 15/15, workspace e2e 12/12 at 390px and 1280px on the live project.

## 2026-11-28: Phase 4 (AI conversation engine, code complete)

### Added
- `@anthropic-ai/sdk`. `src/server/ai/`: provider interface, Anthropic adapter (structured outputs via `beta.messages.parse` + zod, server-side refusal fallbacks, cached system prompt, typed error classification), registry, prompts, engine.
- `src/domain/ai/`: turn schema, requirement merging, missing-field computation, transition planning, reply honesty guard, context builder, pricing (26 tests).
- Migration `20261128170000_ai_engine.sql`: `tasks.requirements`, `tasks.requirements_complete`, `ai_usage`.
- Env: `AI_MODEL_FAST`, `AI_MODEL_SMART`, `AI_MAX_CALLS_PER_TASK`, `AI_MAX_CALLS_PER_USER_PER_DAY`.
- UI: AI replies labelled "SwaDe assistant (AI)", "What SwaDe knows" panel, AI-aware helper text, failure and limit notices.

### Changed
- Task service: the AI writes the first reply and replies to added details when configured. The rule-based reply is the fallback.
- State changes moved to `src/server/tasks/transitions.ts` (shared by the task service and the engine).
- Integration status: OpenAI reported as not implemented.

## 2026-11-28: Phase 3 (customer workspace, code complete)

### Added
- Migration `20261128150000_tasks_and_messages.sql` (tasks, messages, events, transitions, enforcement trigger, RLS, grants).
- System writer (`src/server/system/admin-client.ts`).
- Task domain helpers: title derivation, intro message, SQL↔TS state parity test.
- Workspace: sidebar, mobile drawer, new-task composer, task page, task list, not-found, error boundary.
- `scripts/e2e-workspace.mjs`, task checks in `scripts/test-rls.mjs` (incl. account-deletion cascade).

### Fixed during development
- The append-only trigger on `task_events` blocked account-deletion cascades. It now blocks updates only.
- The mobile nav read `usePathname()` outside Suspense, which broke prerendering of dynamic routes. It now closes on link click.
- Clearing the draft on submit could remount the textarea before submission. The draft is now cleared on the task page.

## 2026-11-28: Phase 2 verified live

### Added
- `/auth/confirm` token-hash link handler (works across devices; enables testing without sending email).
- `scripts/lib/cdp.mjs` CDP driver and `scripts/e2e-auth.mjs` (`npm run test:e2e-auth`), a 15-step browser journey.

### Verified
- Migration applied to `hhlsidbenfiqmhekmzgb`. `npm run test:rls` 13/13, `npm run test:e2e-auth` 15/15.

## 2026-11-28: Phase 2 (authentication, code complete)

### Added
- GitHub remote `swardaavhad-afk/SwaDe`.
- Supabase SSR clients, `src/proxy.ts` session refresh and optimistic protection of `/app` and `/onboarding`.
- Migration: `profiles`, `user_preferences`, sign-up trigger, owner-only RLS, column grants, consent constraint on coordinates.
- DAL (`getSessionUser`, `requireUser`, `requireOnboardedUser`), auth server actions, `/auth/callback`.
- Pages: `/signup`, `/signin` (password or email link), `/onboarding`, `/app`, `/app/settings`.
- UI: `Field`/`TextField`/`SelectField`/`FormAlert`, `SubmitButton`.
- Auth schemas with Indian mobile normalisation and open-redirect-safe `next` (25 new tests).
- `scripts/test-rls.mjs` (`npm run test:rls`).

### Changed
- `ACCOUNTS_IMPLEMENTED = true`. Accounts still appear only when Supabase keys are configured.
- `/start` and the site header offer account actions when available.

### Fixed during build
- The Supabase server client checked config before `cookies()`, which broke prerendering. It now reads cookies first, and the DAL returns no user when unconfigured.

## 2026-11-28: Phase 0 + Phase 1

### Added
- Next.js 16.4 app (App Router, TS strict, Tailwind 4, ESLint, Cache Components), Vitest.
- Domain core: task state machine (17 states, guarded transitions), action-risk and approval checks, intent catalogue, rule-based quick-read classifier, request schema. 30 unit tests.
- Env and integration-status modules with honest capability reporting.
- Design system: tokens, Geist + Instrument Serif, Button, Badge, Container, SectionHeading, Logo.
- Public website: homepage (12 sections), `/start` quick-read flow, about, contact, careers, help, trust, privacy (draft), terms (draft), 404, error boundary.
- Working request composer with validation, example chips and example cards.
- PWA manifest, icons (rendered from SVG with headless Chrome), robots, sitemap.
- Security headers. `poweredByHeader` off.
- `scripts/screenshot.mjs`: dependency-free responsive screenshots and scripted flows via CDP.
- Documentation set in `docs/`, `CLAUDE.md`, `.env.example`.

### Fixed during QA
- The logo read as a question mark. Redesigned it as an S-shaped route.
- Emergency requests showed a normal booking flow under the alert. That flow is now suppressed.
- Quantity chip said "options" for quotation requests. It now says "quotations".
