# Project status

_Last updated: 2026-12-01 (Phase 12 + all-India discovery)_

## Summary

| | |
| --- | --- |
| **Current phase** | **Phase 12 (native Android voice app) + SwaDe available anywhere in India (D55), 2026-12-01.** Wake word built but not configured (Picovoice key + `.ppn` needed); voice journey on a physical phone partly verified (UI tests only). Phase 11 verified live 2026-11-29. Phases 3, 5–10 and in-app notifications verified live. Phase 4 verified except a live AI reply |
| **Why not fully verified** | The configured Gemini key's Google Cloud project is **not eligible for the Gemini free tier** (HTTP 403 from Google). The fallback path is verified live |
| **Deployment** | Not deployed. Pushed to GitHub `main` (2026-12-01, at the founder's request) |
| **Live integrations** | Supabase project `hhlsidbenfiqmhekmzgb`: Auth + Postgres + PostGIS live, **all migrations applied** (latest `20261129230000_api_idempotency.sql`). Supabase custom SMTP configured by the founder but **not working yet** (signup returns "Error sending confirmation email"). AI: `AI_PROVIDER=gemini` with a key, but Google rejects the project for the free tier (403). Anthropic adapter available as an alternative (no key). Everything else unconfigured |
| **Tests** | 316 unit ✅ · typecheck ✅ · lint ✅ · build ✅ · `test:api` all ✅ (incl. Baner, Pune by distance) · Android 44 unit + 4 Compose UI on a physical phone (Realme, Android 16) ✅ · e2e (390 + 1280): providers 23/23, quotes 11/11, bookings 9/9, auth 15/15, workspace 22/22 (390) and 21/21 (1280), issues 10/10, portal 8/8 |

## Completed

### Phase 12 + all-India discovery (2026-12-01)
- Native API `/api/v1` and the Android app (voice + typed requests, clarification, bound confirmations, strict spoken yes for medium risk only, website handoff, encrypted session storage, honest wake-word status, "finish setup" screen).
- Written/spoken locations placed on the map via OpenStreetMap Nominatim (listed area first, saved city for bare names); place search on task and provider pages; providers list anywhere with a base location (D55).

### Phase 11: Provider portal (verified live 2026-11-29)
- `/providers` dashboard (status, "not verified yet", available now, pause/resume, real counts), `/providers/profile` self-edit (everything customers see except business name and phone), staff review of newly added services/areas, team decisions can't be undone by the provider (D48–D50).

### Performance pass (2026-11-29)
- Catalog cache (60 s, cleared on admin changes), executor parallelism, deduplicated unread count, `SWADE_TIMING=1` request logging. Controlled A/B (2026-11-29, `scripts/diag/perf-ab.mjs`, baseline `a0b488b` vs current, alternating, 1 warm-up + 4 rounds each): Supabase requests per task creation **68.5 → 60.5 (−12%)**, catalog reads **7 → 0–3**; wall time **30.4 s vs 29.4 s median — no measurable difference** (runs ranged 17.6–41.7 s on both builds; network latency dominates). The earlier "13 s → 9–11 s" came from uncontrolled single samples and is withdrawn.

### Phase 10: Human operations, issues, disputes and escalation (verified live 2026-11-29)
- Customers and providers report problems on a task or booking (work not done, incomplete, poor quality, no-shows, delays, cancellations, pricing, conduct, safety, other), with optional photos (private bucket, signed URLs) and contact details stripped. Safety reports are urgent with "call 112" guidance.
- SwaDe team queue `/ops/issues` (overdue first): assign, severity (re-times the SLA), status, internal notes, message both parties, escalate (admins alerted), resolve with an outcome + explanation, close. Admins resolve escalated issues and reopen. Every action audited with the staff id.
- Both parties see the same case and timeline; internal notes, assignment and staff identities stay internal; providers never see the customer's identity. Outcomes never promise money (D44–D47).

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

### Phase 9: Booking (verified live 2026-11-29)
- Choose a quote → high-risk approval (exact contact details, pay the provider directly) → booking request to the provider inbox or the SwaDe team (24 h) → provider confirms a visit time (only then sees name/phone/address) or declines → reschedule (provider proposes, customer accepts with a recorded approval or keeps the time) → start → provider marks done (+ final price) → customer confirms → `COMPLETED`, contact details erased. Free cancellation by the customer (recorded approval) or the provider. Founder decisions D40–D42.

### Phase 8: Quotations (verified live 2026-11-28)
- Customer picks 1–5 found providers (budget shared only if ticked) → approval card shows recipients, the exact brief and what isn't shared → on approval the engine dispatches: provider inbox (`/providers/inbox`) or SwaDe team queue (`/ops/dispatch`, call + record).
- Providers (or staff, stating how) answer with a quote or a decline; quotes are immutable. Customer sees honest per-provider status (inbox / team / no response after 48 h) and a normalised comparison sorted by price.
- Task states: `AWAITING_APPROVAL → APPROVED → EXECUTING → WAITING_FOR_PROVIDER → OPTIONS_READY`. New plan template `find_and_book_v2` (adds pick → send → compare replies). Choosing a quote + booking: Phase 9.
- **Ask more providers (8.8):** after a round finishes (all answered, declined or timed out), the customer can start another round: fresh search, providers already asked excluded, a new approval naming only the new ones. ≤ 15 providers per task (DB-enforced). Earlier quotes stay visible. Migration `20261129150000_quote_rounds.sql`.
- Engineering baseline against the founder directive: [SWADE_ENGINEERING_BASELINE.md](SWADE_ENGINEERING_BASELINE.md).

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
- **Future epic: SwaDe Voice & Wake Word Assistant** (recorded 2026-11-28, not started, gated on prerequisites P1–P8). See [epics/VOICE_ASSISTANT.md](epics/VOICE_ASSISTANT.md). Re-checked at the end of Phase 8 (2026-11-28): P2 and P3 met; P4 progressing (quote workflow verified end to end with test fixtures, no real users or booking yet); P1, P5–P8 not met. **Not ready.** Founder re-confirmed it as FUTURE / DEFERRED.

## Known issues / limitations
- No offline service worker. No dark mode. No CSP yet.
- Attachments (photos/documents) and voice input are not implemented (backlog). No control is shown for them.
- The assistant turn runs inside the server action, so the user waits a few seconds for a reply (spinner shown). Streaming is a later improvement.
- Circuit breakers are in-memory per server instance (fine for one instance; a shared store is needed when scaling out).
- The rule-based classifier titles "gas leak ... check it" as "Plumbing" because of the word "leak". Emergency handling is unaffected (the user must confirm it isn't an emergency), but the category is wrong.
- Account deletion isn't self-service yet.
- **Slow "Save and plan" (~20–33 s measured 2026-11-28):** planning runs each automatic step through the execution engine sequentially, each with ~8 database round trips (~2–3 s per step at 130–350 ms per query), plus the page re-render. Pre-existing; backlog X.12.
- Providers aren't notified of new requests (no SMS/push yet): they must open their inbox, and staff can call them from `/ops/dispatch`.

## Next action
- Founder: fix Supabase SMTP (check Authentication logs for the exact error), configure Picovoice for the wake word, and walk through the voice journey on the phone.
0. Founder onboards the first real providers (with consent), ideally with a base-location pin.
1. Founder makes the Gemini project eligible (verify it, or enable billing). Then restart the server and run `npm run test:e2e-workspace`: it detects AI mode automatically. Review ~10 real conversations for honesty and question quality.
3. Next: see "Next recommended phase" below.
4. Next phase: notifications (Phase 13, pulled forward: providers aren't told about requests or bookings yet), then human operations (Phase 10).

## Next recommended phase
**Phase 13 completion (email notifications) and Phase 14 (feedback and trust).** Providers and customers only learn about requests, bookings and issues inside the app; email needs a sending service (founder: sign up for e.g. Resend's free tier and add the key). Phase 14 adds verified reviews after completed bookings and the provider verification workflow, which the portal and search already have honest placeholders for.
