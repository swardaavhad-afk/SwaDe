# Changelog

## 2026-11-28: Phase 7 verified live
### Fixed (found by the live runs)
- **Wrong service after a validation error:** React resets a form after its action; the controlled Service select fell back to its first option (Plumbing) in the DOM while state kept the real choice, so the corrected save silently changed an AC task to Plumbing. The select is re-synced after every action result.
- **Withdrawn availability shown as live:** stored search results kept a provider's original expiry, so ending "available now" early still showed it. The task page now reads current availability through the same RPC (user's own session) and overlays it (`withLiveAvailability`); providers no longer found lose "available now".
- **Accounts with provider history couldn't be deleted:** `provider_events.actor_user_id` is `on delete set null`, which the append-only trigger refused. New migration `20261129100000_provider_events_actor_erasure.sql` allows exactly that change.
- Test scripts: a demand-owner check referenced a variable from another block (and could pass for the wrong reason); e2e waits for streamed staff pages; a regex inside a template literal collapsed into a comment; `innerText` respects CSS uppercase; outdated workspace expectations after Phase 7 made search available.
### Added
- `scripts/cleanup-test-data.mjs`: lists (dry run) or deletes leftovers of interrupted test runs (only "(test data)" providers and `rls-test-*`/`e2e-*@example.com` accounts).
### Tests
- RLS 94/94 (both migrations applied). Providers e2e 23/23 at 390px and 1280px. Workspace e2e and auth e2e pass. 227 unit tests.

## 2026-11-28: Phase 7 live nearby discovery (code complete)
### Added
- PostGIS geospatial foundation in the (still unapplied) Phase 7 migration: area centers, provider base location + service radius + `accepts_scheduling`, explicit short-lived availability (`available_until`, who confirmed, ≤ 8 h, cleared on unlisting), task service location (rounded, deleted on close), `search_radius_km`, and the `search_nearby_providers()` RPC (listed only, rounded distance/position, no contact data, signed-in only).
- `src/domain/geo/nearby.ts`: rounding, radius expansion (3/6/12/25, 50 on request), multi-factor ranking (availability, verification, distance; reliability/feedback neutral until real data), honest availability and distance labels. Tests.
- Proximity mode in `search_providers` / `compare_options` (radius used, "none nearby" gap, `canWiden`, availability in comparison).
- Location picker on the task page: "Use my current location" (permission on tap), pick or adjust on a map, or choose an area. "Search wider (up to 50 km)". Nearby list + Leaflet map with the search circle and approximate markers.
- Provider onboarding: optional base-location pin, "travels up to (km)", accepts scheduled requests. Availability controls for providers (`/providers/join`) and staff (`/ops/providers/[id]`, after a confirmation), logged as provider events. Area centers in `/ops/catalog`.
- `leaflet` dependency (+ `@types/leaflet`). `NEXT_PUBLIC_MAP_TILE_URL` / `NEXT_PUBLIC_MAP_ATTRIBUTION`. Maps integration reported as configured.
- `test:rls` proximity checks and e2e steps for device location, map, live/expired availability, staff confirmation, no-provider fallback with wider search, and denied-permission fallback.
### Changed
- An expired "available now" reads "Availability not confirmed right now" (it no longer falls back to a scheduling claim). Comparison availability is recomputed when shown.

## 2026-11-28: Phase 7 revised to multi-category (code complete)
### Added
- Database catalog: `service_categories` (12 active pilot categories + 4 inactive, request-field configs) and `service_subcategories` (seeded specialities). Parity test with the code catalog.
- Generic category-field engine (`src/domain/catalog/request-fields.ts`). Service choice + category fields in the details form. `tasks.category_details`. Category details in the brief. Plan fingerprint includes service + details.
- Provider profile: languages, years in business, working hours, specialities (provider-stated). Multi-category onboarding validated against the live catalog.
- Coverage gaps: `service_demand`, "Ask SwaDe to find providers", `/ops/demand`. Admin `/ops/catalog` (areas, category activation, specialities).
### Changed
- The code catalog now matches the founder's 12 categories (adds RO and water purifier servicing, CCTV, Gardening, renames AC/cleaning/moving labels). Labels and active flags come from the DB at runtime.
- Search notes distinguish not-offered, no-providers, uncovered and no-category gaps. Public copy describes a multi-category pilot in Amrutdham.

## 2026-11-28: Phase 7 (provider discovery, first cut, superseded)
### Added
- Migration `20261128230000_provider_directory.sql` (areas, providers, services, areas, events; consent required; customers read listed + non-contact columns only; `verified` refused).
- `src/domain/providers/` (schemas, matching, comparison) with 12 tests. Directory tools `search_providers` / `compare_options` implemented (internal, audited).
- `src/server/providers/` (directory read via RLS, staff/self-registration services, actions). `requireStaff()`.
- Pages: `/ops/providers`, `/ops/providers/new`, `/ops/providers/[id]` (team), `/providers/join` (providers). Plan view shows search results, comparison and "Search again".
- `scripts/e2e-providers.mjs` (`npm run test:e2e-providers`). Directory checks in `test:rls`.
### Changed
- Capabilities `find_providers` / `compare_options` are available (directory only). Public copy names the pilot. "List your business" in the footer.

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
