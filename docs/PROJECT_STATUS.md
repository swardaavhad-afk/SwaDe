# Project status

_Last updated: 2026-11-28_

## Summary

| | |
| --- | --- |
| **Current phase** | **Phase 7 (multi-category provider discovery + live nearby discovery, pilot area Amrutdham, Nashik): verified live 2026-11-28** (both Phase 7 migrations applied). Phases 3, 5 and 6 verified live. Phase 4 verified except a live AI reply |
| **Why not fully verified** | The configured Gemini key's Google Cloud project is **not eligible for the Gemini free tier** (HTTP 403 from Google). The fallback path is verified live |
| **Deployment** | Not deployed. Code on GitHub `swardaavhad-afk/SwaDe` (`main`). Phase 3–4 work is uncommitted |
| **Live integrations** | Supabase project `hhlsidbenfiqmhekmzgb`: Auth + Postgres live, **all three migrations applied**. AI: `AI_PROVIDER=gemini` with a key, but Google rejects the project for the free tier (403). Anthropic adapter available as an alternative (no key). Everything else unconfigured |
| **Tests** | 227 unit ✅ · lint ✅ · build ✅ · RLS 94/94 ✅ · providers e2e 23/23 ✅ at 390px and 1280px · workspace e2e ✅ at 390px and 1280px · auth e2e ✅ |

## Completed

### Phase 0: Inspection and architecture
Next.js 16.4 + TS strict + Tailwind 4, docs, domain core (task state machine, risk and approvals, intents, quick-read classifier).

### Phase 1: Design system and public website
Tokens, typography, logo, homepage (12 sections), working composer → `/start` quick read, content pages, PWA manifest and icons, security headers.

### Phase 2: Authentication (verified live)
Supabase SSR auth (password, magic link, `/auth/callback` PKCE, `/auth/confirm` token hash), onboarding, profiles and preferences with RLS, protected `/app`, settings. RLS 13/13 and auth e2e 15/15 against the live project.

### Phase 3: Customer workspace (verified live 2026-11-28)
- Migration `20261128150000_tasks_and_messages.sql`: `tasks`, `task_messages`, `task_events` (append-only), `task_state_transitions` + trigger that enforces the state machine for every writer, RLS, column grants.
- Workspace UI: sidebar (new task, active and closed tasks, settings, sign out), mobile drawer, new-task composer (keeps the pre-sign-in draft, examples, emergency confirmation), task page (thread, add details, timeline, cancel with confirmation, closed state), task list with filters, not-found, error boundary.
- Task service: create (rate-limited, 20/h), add details (60/h), cancel. System writer for system-authored records.

### Phase 4: AI conversation engine (verified except a live AI reply)
- Provider-independent interface (`src/server/ai/provider.ts`). Anthropic adapter via the official SDK with structured outputs (zod), refusal fallbacks and a cached system prompt.
- Model routing: fast tier `claude-haiku-5-5` by default, one escalation to the smart tier `claude-opus-5-5` on retryable failure. Both configurable.
- Engine: per-task and per-user-per-day call limits, task-only context with a size budget, extraction of requirements, missing fields computed in code, one clarifying question at a time, state changes `CREATED → UNDERSTANDING → NEEDS_INFORMATION ↔ UNDERSTANDING`, honesty guard on replies, honest system notes on failure.
- Migration `20261128170000_ai_engine.sql`: `tasks.requirements`, `tasks.requirements_complete`, `ai_usage` (tokens, cost, latency; no prompt text).
- With AI off or failing, the workspace behaves exactly as Phase 3 (rule-based first reply) with an honest notice.

### Phase 7: Multi-category provider discovery + live nearby discovery (verified live 2026-11-28)
- **Scope (founder, revised):** pilot area **Amrutdham, Nashik, Maharashtra**, multi-category local services. Not restricted to one category.
- **Database catalog** (`service_categories`, `service_subcategories`): the 12 pilot categories are active (Plumbing, Electrical, AC servicing and repair, Appliance repair, Carpentry, Painting, Home cleaning, Pest control, RO and water purifier servicing, CCTV installation and maintenance, Movers and packers, Gardening and related home services) with seeded specialities and **category-specific request fields as data** (for example AC type and units, appliance and brand, home size, number of cameras). 4 legacy categories are inactive. The code catalog keeps classifier keywords only, and a parity test keeps ids and labels identical.
- **Areas as data** (`service_areas`, seed Amrutdham). Admins add areas, activate or deactivate categories and add specialities at `/ops/catalog`, with no code changes.
- **Directory:** providers (provider-stated languages, years, working hours; private contact details; source, note, required consent; listing and verification statuses, with `verified` refused), multi-category services with provider-stated charges, specialities, areas, append-only events. Customers read listed providers' non-contact columns only.
- **Onboarding:** staff (`/ops/providers/new`, role-gated, source + note + consent) and self-registration (`/providers/join`, consent, pending review). Both validate categories and specialities against the live catalog.
- **Requests:** the details form lets customers choose or correct the service and fill its category-specific fields (validated server-side against the catalog). Changes create a new plan version (fresh search and brief). The brief includes the category details.
- **Discovery:** category-independent `search_providers` / `compare_options` (audited). Honest gaps: no providers listed yet, category not offered, area not covered, no service chosen.
- **Coverage gaps → acquisition:** "Ask SwaDe to find providers" records a `service_demand` row (one per task, server-written, owner-readable). Staff see demand ranked by service × area at `/ops/demand` and track recruiting, fulfilled or closed. Providers are recruited with consent via onboarding or `/providers/join`.
- **Live nearby discovery:** customers share a location (device after tapping, map pin, or area fallback; rounded ~110 m, deleted on close). PostGIS search over listed providers' private base locations and service radii (plus area-only providers), radius widening 3 → 25 km and "Search wider" to 50 km, ranking on availability + verification + distance (no fake reliability/ratings), list + map with approximate markers. "Available now" only from an explicit provider confirmation (self or via staff), ≤ 8 h, never shown stale. Providers set a base pin, travel radius and scheduling at onboarding.
- **Later phases, by design:** contact (customer ↔ provider, approval-gated) and quotes in Phase 8, availability slots and booking in Phase 9, verification in Phase 14, feedback in Phase 14. See ARCHITECTURE § Provider platform.

### Phase 6: Execution engine and approvals (verified live 2026-11-28)
- Migration `20261128210000_execution_and_approvals.sql`: `task_approvals` (immutable scope, forward-only status, expiry enforced by the DB, single use), `tool_runs` (append-only audit), new transition `AWAITING_APPROVAL → PLANNED`.
- Tool registry + pure execution gate + executor. Plan steps SwaDe can do itself now run through the executor (audited) right after planning.
- Approvals: requested only for actions SwaDe can actually perform, so none appear in the product yet (no external tools exist). Approval card with summary, impact, cost and expiry. Approve/decline. High risk needs "I understand". After approval the engine attempts the action and refuses (audited) if it can't run.
- Details are locked while an approval is pending or the task is under way.
- Found and fixed during verification:
  - After an approval, the engine could pick a step from a superseded plan version. It's now scoped to the approval's plan, and the gate refuses superseded-plan steps (`PLAN_SUPERSEDED`).
  - Sign-in and sign-up forms only rendered after JavaScript loaded (`useSearchParams` caused client-only rendering). They're now server-rendered with props, and **sign-in works with JavaScript disabled** (e2e step).
  - `Date.now()` during prerender (supabase-js session check) on every `/app` route. Fixed with `await connection()` in the Supabase server client.

### Phase 5: Task engine (verified live 2026-11-28)
- Migration `20261128190000_task_plans.sql`: `task_plans` (versioned, one active per task, requirements snapshot) and `task_steps`. Constraints: no "done" step without an available capability, and high-risk steps always need approval. RLS: owner read only.
- Deterministic plan templates (find & book, quotations, arrange, event) plus a capability registry that marks what SwaDe can do today. Done today: confirm requirements, the quotation/vendor brief, safeguards notes. Everything that needs providers is labelled "Coming soon" or "Not available yet". Approval steps come from the central risk table.
- "Add the missing details" form on tasks (server-validated, no contact details), seeded from the rule-based read. Works without AI. AI-completed details trigger the same planner.
- Task page: plan view (step status, who would do it, approval badges, "View the brief"), "Edit details" → new plan version, timeline events.
- Fixes: "near me" no longer counts as a location in the rule-based read.

### AI providers: Gemini added (2026-11-28)
- `AI_PROVIDER=gemini` + `GEMINI_API_KEY`: Google Gemini adapter (`@google/genai` 3.6.1, Interactions API, JSON-schema structured output re-validated with zod, `store: false`, 20 s timeout, no SDK retries, no automatic continuation). Models verified against Google's docs as Stable with a free tier: `gemini-3.5-flash-lite` (fast) and `gemini-3.8-flash` (smart).
- Anthropic remains an optional provider. Adapters load lazily, so the unused SDK is never loaded.
- Circuit breakers: quota (429) pauses AI for 1→15 min with backoff. Setup errors (401/403) pause for 5→30 min. While paused, the UI stops promising an assistant and replies fall back to rules.
- Data minimisation: phone numbers, emails, Aadhaar, PAN, card numbers and UPI IDs are redacted from everything sent to any provider.
- The client bundle was scanned: no keys, key names, AI SDKs or provider endpoints.

## Blockers / needs from founder
0b. **Make yourself staff** so you can add providers: in SQL Editor run `update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'YOUR_EMAIL');` (roles can't be changed from the app).
0c. **Onboard real providers** in Amrutdham, any of the 12 services, with their consent (in person or by phone), at `/ops/providers/new`, or share `/providers/join`. Use `/ops/demand` to see which services customers are asking for. Until providers are listed, searches honestly report none.
1. **Gemini project not eligible for the free tier.** Google returns: "The Gemini API free tier is not available for this project." Google's docs say eligibility is per Google Cloud project, and a new key in the same project won't fix it. Options:
   - **Verify the project** (free): open https://aistudio.google.com/projects → "Verify project" → "Verify device" → scan the QR code with your phone (requires Owner/Editor). Or create a fresh project + key from AI Studio and verify it.
   - **Or enable billing** on the project (paid tier; set a budget alert), then set `GEMINI_TIER=paid`.
   - **Or** use Anthropic: `AI_PROVIDER=anthropic` + `ANTHROPIC_API_KEY` (paid).
2. **Before real users:** do not use Gemini's free tier with real requests. Its terms say content may be used to improve Google's products and reviewed by humans, and "Do not submit sensitive, confidential, or personal information to the Unpaid Services." Use `GEMINI_TIER=paid` (billing on) or Anthropic.
3. Recommended: switch Supabase email templates to `/auth/confirm` (INTEGRATIONS.md).
4. Before real users: custom SMTP, legal review of privacy and terms, launch area decision.

## Roadmap additions
- **Future epic: SwaDe Voice & Wake Word Assistant** (recorded 2026-11-28, not started, gated on prerequisites P1–P8). See [epics/VOICE_ASSISTANT.md](epics/VOICE_ASSISTANT.md). Checked at the end of Phase 6: P2 (task lifecycle) and P3 (execution engine + approvals) are **met**. P1 and P4–P8 are not met, so not ready.

## Known issues / limitations
- No offline service worker. No dark mode. No CSP yet.
- Attachments (photos/documents) and voice input are not implemented (backlog). No control is shown for them.
- The assistant turn runs inside the server action, so the user waits a few seconds for a reply (spinner shown). Streaming is a later improvement.
- Circuit breakers are in-memory per server instance (fine for one instance; a shared store is needed when scaling out).
- The rule-based classifier titles "gas leak ... check it" as "Plumbing" because of the word "leak". Emergency handling is unaffected (the user must confirm it isn't an emergency), but the category is wrong.
- Account deletion isn't self-service yet.

## Next action
0. Founder onboards the first real providers (with consent), ideally with a base-location pin.
1. Founder makes the Gemini project eligible (verify it, or enable billing). Then restart the server and run `npm run test:e2e-workspace`: it detects AI mode automatically. Review ~10 real conversations for honesty and question quality.
2. Commit Phases 3–4 + Gemini (with founder approval).
3. Phase 8: quotations (send the brief to providers the user selects, with approval; record responses; compare). Sending needs a real channel: SwaDe team (assisted, Phase 10-lite) or an approved messaging integration.
