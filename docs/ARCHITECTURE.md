# Architecture

## System overview

```
Browser (Next.js RSC + client islands, PWA)
   │
   ▼
Next.js 16 on Vercel ── Server Components / Server Actions / Route Handlers
   │      ├─ src/domain     pure business rules (state machine, risk, intents)  ← no I/O
   │      ├─ src/server     services: task, execution, AI, tools  (Phase 3+)    ← validated I/O
   │      └─ src/lib        env, integrations status, supabase clients
   ▼
Supabase ── Postgres (RLS on every table) · Auth · Storage · Realtime
   │
External (via adapters, each optional): AI provider · Razorpay · email · maps · messaging
```

## Source layout

| Path | Contents |
| --- | --- |
| `src/app/(marketing)/` | Public site (static). Shared header and footer layout |
| `src/app/app/` | Customer workspace (Phase 3, protected) |
| `src/app/admin/`, `src/app/ops/`, `src/app/provider/` | Later phases |
| `src/components/ui/` | Design-system primitives |
| `src/components/{marketing,request,brand}/` | Feature components |
| `src/content/` | Static copy (examples, FAQ) |
| `src/domain/` | Pure, framework-free rules, unit tested |
| `src/lib/` | Env, integration status, utilities, client storage helpers |
| `supabase/migrations/` | SQL migrations (Phase 2+) |
| `scripts/` | Dev tooling (screenshot) |

## Frontend
- App Router with `cacheComponents` and `partialPrefetching`. Marketing pages prerender to static HTML. Session-dependent UI must render inside `<Suspense>` (Next 16 rule).
- Server Components by default. Client components only for interactivity (composer, menu, start flow).
- Forms use react-hook-form + zod, and the same schema is re-validated on the server.
- TanStack Query only if the workspace needs client-side cache and polling beyond Server Actions + Realtime. Not installed yet.

## Backend
- Next.js Server Actions and Route Handlers are the application API. Critical logic lives in server modules, never only in client components.
- Supabase is called with the user's session (anon key + JWT) so **RLS always applies**. The service-role key is reserved for trusted background jobs and admin scripts. It is never used on a user request path.

## Data-write trust model (Phase 3+)
| Writer | Client | Writes |
| --- | --- | --- |
| User | `createSupabaseServerClient()` (anon key + session, RLS) | own task insert (always `CREATED`), own `user` messages, profile and preferences columns |
| System | `systemWriter()` (service role, server-only) | assistant/system messages, task state + classification + requirements, task events, AI usage |

The system writer is used only after the DAL authenticated the user and an RLS-scoped read confirmed ownership. The DB trigger enforces state transitions for both writers.

## AI architecture (Phase 4, implemented)
```
user message ─► quickRead() (rules, free) ─► router picks model tier
                                      ├─ small model: extraction / clarification
                                      └─ larger model: planning when complex
             ─► provider adapter (Anthropic | OpenAI) ─► zod-validated structured output
             ─► task service applies changes via state machine
```
- `AiProvider` interface (`src/server/ai/provider.ts`): `generateStructured<T>({tier, system, turns, schema, maxOutputTokens})`, returning a typed result (`ok`/`code`/`retryable`/`meta` incl. `billing`). Adapters:
  - **Gemini** (`gemini.ts`, `@google/genai` Interactions API, JSON-schema output re-validated with zod, `store: false`). Defaults: `gemini-3.5-flash-lite` (fast) and `gemini-3.8-flash` (smart).
  - **Anthropic** (`anthropic.ts`, `beta.messages.parse` + `betaZodOutputFormat`, refusal fallbacks, cached system prompt). Defaults: `claude-haiku-5-5` and `claude-opus-5-5`.
  - OpenAI: interface only.
- `registry.ts` selects by `AI_PROVIDER` and loads the adapter with a dynamic `import()`, so the unused vendor SDK is never loaded. `isAiAvailable()` = configured and not paused after a setup error.
- Routing: fast tier first, one escalation to smart on retryable failure (invalid output, truncation, timeout, 5xx, 429 on the fast model). Refusals and setup errors are not retried.
- Circuit breakers (`QuotaCooldown`): quota 429 → pause 1→15 min with backoff. 401/403 → pause 5→30 min. While paused, replies fall back to rules and the UI doesn't promise an assistant.
- Engine (`src/server/ai/engine.ts`): circuit breaker → limits → context (redacted) (this task's messages, newest within 12k chars, plus a factual state summary) → model → `decideTurn()` (pure, `src/domain/ai/turn-outcome.ts`) → honesty guard → system-writer writes → state changes via `transitionPath()`.
- The model never decides missing fields, state changes or closure. "Unsupported" by the model keeps the task open with an explanation. Only the deterministic disallowed list closes tasks.
- Outputs are always parsed against zod schemas. Invalid output means a retry (bounded), then a `FAILED` / `REQUIRES_HUMAN` transition.
- Usage (tokens, model, cost estimate, task id) is logged per call (`ai_usage` table).
- Untrusted content (user text, files, provider data, web pages) goes into delimited data sections. It never becomes system instructions.

## Execution architecture (Phases 5–6)
- **Task state machine** (`src/domain/tasks/state-machine.ts`) is the only way to change task state. Each accepted transition writes a `task_events` row.
- **Tool registry**: each tool declares `id`, `ActionKind` (→ risk from `risk.ts`), input/output zod schemas, `integrationStatus`, timeout, handler. Only tools with `integrationStatus = live` execute automatically.
- **Execution modes**: `direct` (real integration), `assisted` (ops queue), `guided` (instructions to the user), `unsupported`. The mode is stored on each step and shown in the UI.
- **Approvals**: high-risk actions always, and medium-risk unless the user opted in. `approvalCovers()` checks user, task, action, expiry and amount before execution. Approvals are single-use (`consumed`).
- The AI proposes plans and tool calls. The execution layer validates permissions, consent, schemas, rate limits and transitions. The AI has no direct DB access.

## Integrations
Adapter interfaces per capability (payments, messaging, maps, email). `src/lib/integrations.ts` reports `configured | not_configured | not_implemented`, and the UI hides or labels unavailable features. See INTEGRATIONS.md.

## Security architecture
See SECURITY.md. Key layers: RLS, server-side zod validation, role checks in a DAL, approval gate, audit log, security headers, rate limits (Phase 6/17).

## Future voice input/output compatibility (no voice code yet)
See [docs/epics/VOICE_ASSISTANT.md](epics/VOICE_ASSISTANT.md) §7. Constraints to keep while building other phases:
- Keep **one server entry point per user action** (`createTask`, `addUserMessage`, future approval actions), so a voice transcript can reuse validation, limits, emergency handling, RLS and approvals.
- Keep assistant replies **plain, short and speakable** (no markdown or lists in `reply`). Rich UI belongs in structured metadata.
- Approval policies stay **server-side pure functions** over `riskOf()`, so a future "voice approval allowed?" rule can be added without trusting the client.
- When a mobile client arrives, expose versioned, token-authenticated route handlers that call the same services (no duplicate business logic).

## Task engine (Phase 5)
- **Requirements** come from three sources, which all go through `saveRequirements()` (`src/server/tasks/requirements.ts`): the rule-based read at creation (seed), the "Add the missing details" form (user), and the AI engine (system). Missing fields are computed in code (`missingFields`). State moves through `planTransitions()`.
- **Planner** (`src/server/plans/service.ts` → `ensurePlan`): when requirements are complete and the task is `UNDERSTANDING`/`PLANNED`, it builds a plan from a deterministic template (`src/domain/plans/templates.ts`). Idempotent via a stable hash of the requirements. Changed requirements create a new version and supersede the old one. The first plan moves `UNDERSTANDING → PLANNED`.
- **Capability registry** (`src/domain/plans/capabilities.ts`) is the single source of each step's execution mode and availability. A capability becomes `available` only when it really works. The DB backs this with a CHECK.
- **Approvals**: approval steps gate a specific `ActionKind`. Risk and `requiresApproval` come from `src/domain/approvals/risk.ts`. Phase 6 adds approval records and execution.

## Execution engine and approvals (Phase 6)
```
plan created ──► runAutoSteps ──► executeStep(step)
                                     │ load step/task/approval (RLS)
                                     │ checkExecution(): state · deps · capability · tool · approval · rate limit
                                     │ claim (pending→in_progress, compare-and-set)
                                     │ tool.run() → step done + result │ approval consumed
                                     └ tool_runs audit row (success | failed | refused + reason)

approval requested (only if the gated tool is implemented) ─► PLANNED → AWAITING_APPROVAL
user approves (explicit action, "I understand" for high risk) ─► APPROVED ─► executeStep(gated step)
user declines / request expires ─► back to PLANNED, nothing done
```
- Registry: `src/domain/execution/tools.ts`. Gate: `src/domain/execution/guards.ts`. Executor: `src/server/execution/executor.ts`. Approvals: `src/server/approvals/service.ts`.
- The DB backs every rule that matters: immutable approval scope, forward-only status, expiry, single use, append-only audit, no "done" without capability.

## Provider platform (Phase 7 built, later phases designed)
**Catalog (data, not code).** `service_categories` (+ `request_fields` config) and `service_subcategories`, `service_areas`. Read via `src/server/catalog/service.ts`. Admins change them at `/ops/catalog`. The code catalog (`src/domain/intents/catalog.ts`) holds classifier keywords only. `catalog.test.ts` keeps ids and labels in parity with the seed. Generic field engine: `src/domain/catalog/request-fields.ts` (parse, validate, describe).

| Capability | Status | Where |
| --- | --- | --- |
| Onboarding (staff + self-registration, consent-first) | ✅ Phase 7 | `src/server/providers/service.ts`, `/ops/providers/new`, `/providers/join` |
| Provider profile (provider-stated languages, years, hours, charges, specialities) | ✅ Phase 7 | `providers`, `provider_services`, `provider_subcategories` |
| Locality / service areas | ✅ Phase 7 | `service_areas`, `provider_areas`, matching locality → city |
| Discovery + matching + comparison | ✅ Phase 7 | `search_providers`, `compare_options` tools (audited) |
| Coverage gaps → provider acquisition | ✅ Phase 7 | `service_demand`, "Ask SwaDe to find providers", `/ops/demand` |
| Contact (customer details to the provider) | ✅ Phase 9 | Only at booking, only after the provider confirms (`booking_contact()`). Provider phone never shown to customers |
| Quotes | ✅ Phase 8 | `quote_requests`, `quotations` |
| Live nearby discovery (location, radius expansion, map + list) | ✅ Phase 7 | `search_nearby_providers()` (PostGIS), `src/domain/geo/nearby.ts`, `src/server/geo/`, `src/components/geo/` |
| All-India place lookup (OpenStreetMap Nominatim) | ✅ D55 | `src/domain/geo/geocode.ts` (query cleaning, parsing), `src/server/geo/geocode.ts` (throttled, cached client), `pointFromWrittenLocation` in the executor, `PlaceSearch` component |
| "Available now" (explicit, short-lived) | ✅ Phase 7 | `providers.available_until` + `availability_confirmed_by` (≤ 8 h, DB trigger). Set by the provider (`/providers/join`) or staff after a confirmation (`/ops/providers/[id]`) |
| Booking (provider confirms a time, reschedule, cancel, completion) | ✅ Phase 9 | `bookings`, `src/server/bookings/`. Visit times only when a provider confirms them; no availability slots |
| Verification | ⏳ Phase 14 | Document review → `submitted`/`under_review`/`verified`. DB refuses `verified` until then |
| Feedback / reputation | ⏳ Phase 14 | Only after completed, verified tasks. No ratings shown before then |

**Flow.** Request → category (classifier/AI, or the user picks) + category fields → requirements complete → plan → `search_providers` (listed providers for the category, ranked by area) → `compare_options` → honest gap or options → (Phase 8) shortlist + approval → contact/quotes.

### Geospatial matching (live nearby discovery)
- **Where the point comes from (D55).** Device location, a map pin, a place searched on OpenStreetMap, a listed area's center, or, when a task only has a written location, an automatic Nominatim lookup right before the provider search (`pointFromWrittenLocation`). Lookup points are stored as `location_source = 'area'` (an approximate center) and cleared when the written location changes (`clearStaleAreaPoint`). Text-only area matching remains the fallback when a place can't be found.
- **Storage.** Plain `numeric` lat/lng columns with **generated** PostGIS `geography(Point,4326)` columns + GiST indexes (`service_areas.center`, `providers.base_location`). PostgREST never has to serialise geography.
- **Customer location.** `tasks.service_lat/lng` (`numeric(7,3)`, ≈110 m), `location_source` = `device` (browser geolocation after the user taps the button), `map_pin` (manual adjustment on the map) or `area` (approximate fallback = the area's center). Rounded in the browser and again on the server. Deleted by trigger when the task closes. Setting it fills the written location if empty and re-runs discovery.
- **Search.** `search_nearby_providers(category, lat, lng, radius)` (security definer, signed-in only): listed providers for the category whose base is within the search radius **and** their own service radius, plus area-only providers whose area circle covers the point. Returns no contact data and no exact coordinates: distance rounded to 0.1 km and position rounded to 2 decimals (≈1 km). `availability` is `available_now` only while `available_until > now()`.
- **Radius expansion.** `chooseRadius()` steps 3 → 6 → 12 → 25 km until ≥ 3 options. "Search wider" raises the task's max to 50 km. No results → honest message, wider search, then "Ask SwaDe to find providers" (demand).
- **Ranking is not proximity alone** (`scoreEntry`, 0–100): availability (now 30 / scheduling 15 / area 5) + verification (15, none verified yet) + distance (up to 35, linear to the radius; area matches 15) + response reliability (10) + feedback (10). The last two are **neutral (0) until real data exists**; nothing is estimated.
- **Stale presence.** Labels are computed at render time from the stored expiry, so a stored search result never keeps saying "available now".
- **Map.** Leaflet (client-only, lazy) with OpenStreetMap tiles (attribution shown; `NEXT_PUBLIC_MAP_TILE_URL` to switch provider). The list is the primary view; the map adds the search circle and approximate markers.
- **Text fallback.** Tasks without a service location still use the area-text matching (`matchArea`).

**Extending.** New locality or city = a `service_areas` row (admin UI). New category = a `service_categories` row with `request_fields` (and optional classifier keywords in code for auto-detection; users can always pick it in the details form). New speciality = admin UI.

## Quotations (Phase 8)
**Flow.** Plan (`find_and_book_v2` / `get_quotations_v1`): search → compare → **approve** (`send_quotation_request`, medium risk) → **send_requests** → **collect_quotes** → approve (`confirm_paid_booking`, Phase 9) → book.
1. **Shortlist** (`src/server/quotes/shortlist.ts`): the customer picks 1–5 providers *that the plan's search found*, and chooses whether to share their budget (off by default). SwaDe builds the brief and calls `requestApproval()` with an immutable scope `{ providers: [{id, name}], brief, include_budget }`. This is the first real approval path in the app.
2. **Approval card** shows the recipients and the exact text, plus what is *not* shared (name, phone, email, map location).
3. **Dispatch** (executor effect `dispatch_quote_requests` → `src/server/quotes/dispatch.ts`): runs only through `executeStep` after approval. Refused (and audited) before anything is claimed if the approval has no providers/brief. One `quote_requests` row per approved, still-listed provider: **provider_inbox** (provider has a SwaDe account; status `sent`) or **assisted** (status `queued` for the SwaDe team). Inserted in one statement *before* the step is marked done. Task: `APPROVED → EXECUTING → WAITING_FOR_PROVIDER`; `collect_quotes` → `in_progress`; plain system message.
4. **Responses** (`src/server/quotes/respond.ts`): the provider in `/providers/inbox`, or staff in `/ops/dispatch` recording a phone call (must say how). A quote or a decline. First quote: `WAITING_FOR_PROVIDER → OPTIONS_READY`. When no request is open, `collect_quotes` → done.
5. **Comparison** (`compareQuotes`): same fields for every quote (price and type, visit charge, includes, materials, timing, exclusions, warranty, validity, source), unknowns shown as "Not stated", sorted by price, no "best" label. Statuses and expiry (48 h) are computed when shown (`requestStatusLabel`, `isExpired`): no background job needed, nothing claims "waiting" forever.

**Enforced in the database** (`20261129120000_quotations.sql`): a request needs an approved/consumed `send_quotation_request` approval for the same task naming that provider; forward-only status; no answer after expiry; quotes immutable; staff quotes need a source note; closing a task cancels open requests; providers read only requests addressed to them (via `my_provider_ids()`), with no customer id.

6. **Ask more providers** (`src/server/quotes/rounds.ts`, backlog 8.8): once no request is open (all answered, declined or timed out) the customer can start another round. The task moves `WAITING_FOR_PROVIDER`/`OPTIONS_READY → PLANNED` first (compare-and-set, customer only), then a new plan version with the same requirements snapshot runs a fresh search through the executor. The shortlist excludes providers already asked (UI and server; DB `unique (task_id, provider_id)`), and the new approval names only the new providers. At most 15 providers per task (`MAX_PROVIDERS_PER_TASK`, DB trigger `quote_requests_cap()`). Earlier requests and quotes stay visible ("Replies to your earlier requests"). If plan creation fails after the move, the task is `PLANNED` with a plan that already sent, and the same button retries. No automatic re-dispatch: every round is the customer's choice.

**Not yet:** notifications (Phase 13), choosing a quote + booking (Phase 9), quote revisions.

## Booking (Phase 9)
**Flow.** Plan `find_and_book_v2`: … → collect_quotes → **approve** (`confirm_paid_booking`, high risk) → **book** → **track** → **confirm_completion** → feedback (Phase 14).
1. **Choose a quote** (`src/server/bookings/choose.ts`): on a non-expired quote, the customer enters their mobile number (prefilled from the profile), the service address and an optional preferred time. SwaDe asks for approval with an immutable scope `{ quotation_id, provider, price, payment: "direct_to_provider", share: { name, phone, address }, share_when: "after_provider_confirms" }`. The task waits in `OPTIONS_READY` (`startStateFor()`); declining returns there. From `WAITING_FOR_PROVIDER` (another round still open) the task first moves to `OPTIONS_READY`.
2. **Booking request** (executor effect `dispatch_booking` → `src/server/bookings/dispatch.ts`): only through `executeStep` after approval; refused (audited) without a booking scope. One `bookings` row (provider inbox, or assisted for providers without the app), 24 h to answer. Task `APPROVED → EXECUTING → WAITING_FOR_PROVIDER`; track step `in_progress`. The step result never contains contact details.
3. **Provider / staff** (`src/server/bookings/lifecycle.ts`, `/providers/inbox`, `/ops/dispatch` for assisted bookings): confirm with a visit time (India time, 15 min to 60 days ahead) → `CONFIRMED`, other open quote requests cancelled; decline → `OPTIONS_READY` with booking steps reopened; start → `IN_PROGRESS`; mark done (+ optional final price); propose a new time; cancel → `OPTIONS_READY`.
4. **Customer**: cancel (free, ticked, recorded `cancel_booking` approval) while requested or confirmed; accept a new time (ticked, `modify_booking` approval) or keep the original; confirm completion (ticked) → `COMPLETED` with `userConfirmedCompletion`.
5. **Contact details**: stored on the booking (columns not granted to anyone), readable by the provider only via `booking_contact()` while `confirmed`/`in_progress`; staff see them only for assisted bookings after confirmation; erased when the task closes.
6. **Honest states**: an unanswered request shows "No reply in time. Nothing is booked" (computed), and is closed lazily when the customer chooses again or asks more providers. Quotes arriving while a booking request is pending don't move the task. "Ask more providers" isn't offered while a booking is active.

**Enforced in the database** (`20261129170000_bookings.sql`): booking ⇔ approved `confirm_paid_booking` approval for the same task naming this quote, with the same amount and contact details; booking matches its quote (provider, price) and the quote is valid; one active booking per task; forward-only status; no confirmation after expiry; confirmed needs a time; immutable scope (only erasures allowed); reschedule only while active and in the future; closing a task cancels the active booking and erases contact details. New transition `CONFIRMED → OPTIONS_READY`.

**Not yet:** notifications to providers/customers (Phase 13), payments (Phase 12), disputes and "the work wasn't done" handling (Phases 10/14), feedback (Phase 14), booking for `get_quotations_v1` plans (they end at "choose a quote").

## Human operations: issues, disputes and escalation (Phase 10)
**Model.** `issues` (task, optional booking, customer, provider snapshot, reporter + role, category, severity, status, assignee, SLA due, first response, escalated/resolved/closed times, outcome + resolution note), `issue_messages` (party-visible or internal), `issue_events` (append-only audit; `public` events also form the parties' timeline), `issue_evidence` (metadata; files in the private `issue-evidence` bucket). Domain rules: `src/domain/issues/issues.ts`. Server: `src/server/issues/` (`service.ts` parties, `ops.ts` team, `evidence.ts` uploads, `queries.ts` reads, `actions.ts` entry points).

**Who can report what.** Customer: on their task (general concerns) or its booking (work not done, incomplete, poor quality, provider no-show, delay, cancellation, pricing, conduct, safety, other), up to 14 days after completion. Provider: on a booking with their business once answered (customer no-show, delay, cancellation, pricing, conduct, safety, other). One open report per booking per side (DB unique index). 5 reports/day, 30 messages/hour, 3 photos per submission, 10 per person per issue.

**Severity and SLA.** Default from the category (safety → urgent with "call 112" guidance; work not done / no-shows / conduct → high; else normal). The team's first response is due in 2 / 8 / 24 / 72 h (urgent/high/normal/low); the queue sorts overdue first, then severity, then due time. The first public team action (status change, message to the parties, escalation, resolution) sets `first_response_at` once.

**Status machine** (TS `ISSUE_TRANSITIONS` = DB `issues_guard()`, parity test): open → under review / awaiting customer / awaiting provider / escalated / resolved / closed (withdrawn); working statuses move between themselves or to escalated / resolved / closed; escalated → working / resolved; resolved → closed or reopened (outcome cleared); closed is final. When the awaited party replies, the issue returns to review automatically.

**Team workflow** (`/ops/issues`, `requireStaff()`): filters (open, overdue, unassigned, mine, escalated, resolved), assign (to self or a team member), severity (re-times the SLA until the first response), status, message both parties, internal note (team only, with team-only photos), escalate (note required; raises severity to at least high; alerts admins), resolve (outcome + explanation), close. **Admin only:** resolving an escalated issue, reopening a resolved one. Every action writes an `issue_events` row with the staff member's id.

**Fairness and privacy.** Both parties see the same report, each other's replies, the team's messages and public events; neither sees internal notes, assignment or staff identities. Providers never see the customer's id or name (column grants; the server writes only job-level facts). Party text is passed through `redactForAi()` so phone numbers, emails and ID numbers never travel through an issue (contact is shared only via a confirmed booking). Photos: real type from magic bytes (JPEG/PNG/WebP), ≤ 3 MB, server-generated names, private bucket with no client storage policies, 2-minute signed URLs issued after the access check; the reporter chooses whether the other party sees them.

**Outcomes, not money.** `resolved_by_agreement`, `provider_to_return`, `no_fault_found`, `not_substantiated`, `customer_withdrew`, `referred_to_authorities`, `other`, always with an explanation to both parties. No refunds, compensation, penalties or payments (a unit test checks the wording).

**Integration.** Issues don't change task or booking states (the booking lifecycle is untouched); they add `issue_reported` to the task timeline. Notifications use `notify()` / `notifyProviderSide()` (with issue links). Entry points: "Problems" on the task page; "Report a problem" and issue links on provider booking cards; `/app/issues/[id]` for both parties.

**Not yet:** acting on a booking from an issue (e.g. staff cancelling an in-progress booking after agreement), automatic escalation by a scheduler (overdue is computed and highlighted), email/SMS for issue updates, provider reliability signals from resolved issues (Phase 14), evidence retention schedule.

## Provider portal (Phase 11)
**Pages** (provider layout: Business · Inbox · Profile · Notifications): `/providers` dashboard (listing status, "not verified yet", available-now control, pause/resume, real counts: quote requests and booking requests to answer, active jobs + next visit, open issues; no ratings), `/providers/profile` (self-edit), `/providers/inbox` (Phases 8–10). `/providers/join` redirects registered providers to the dashboard.

**Self-editable:** contact person, email, description, charges (provider-stated), languages, years, working hours, services + specialities (validated against the live catalog), areas, base pin, travel radius, accepts scheduling. **Not self-editable:** business name and phone (customers hold quotes under that name; the phone is SwaDe's contact) — changed through the team.

**Rules** (`src/domain/providers/portal.ts`, `src/server/providers/portal.ts`): every write first resolves the business owned by the signed-in user and acts only on it (system writer after the ownership check; the table isn't writable by clients — RLS test). Each save records `profile_updated` with the changed field names (no values) and added/removed services and areas. Adding a service or area while listed also records `profile_review_needed` and notifies staff; the listing stays live until the team records `profile_reviewed` (staff provider page banner + "Mark as reviewed" with a note). Pause: listed → unlisted, availability cleared, `listing_paused_by_provider`; resume only if the most recent listing change is the provider's own pause (a team unlisting can't be undone by the provider). Open requests, bookings and issues stay the provider's to answer while paused.

## Native Android app and voice (Phase 12)
- **Client:** `android/`, a native Kotlin app (Compose, Material 3). See `android/README.md`. It holds only public configuration: the API base URL, the Supabase URL and anon key, and an optional Picovoice AccessKey.
- **Auth:** the app signs in with Supabase password auth over REST. Tokens are AES-GCM encrypted with an Android Keystore key, refreshed before expiry and on a 401, and the session is revoked on sign-out.
- **API (`/api/v1`):** bearer token → `withApiUser` → AsyncLocalStorage identity, so `createSupabaseServerClient()` becomes a user-token client. The **existing services run unchanged under RLS**, and there is no second engine. Details in `docs/API.md`.
- **Voice turn:** `src/server/voice/service.ts` orchestrates the existing `createTask`, `addUserMessage`, `saveRequirements`, read queries, quotes comparison and booking labels. `src/domain/voice/voice.ts` is pure: wake-phrase stripping, command routing, strict yes/no, spoken questions and `speakable()`.
- **Confirmations:** consequential actions come back as a `pendingAction` with a `confirmToken` bound to the approval or booking state. They are executed only through the separate decide, cancel and proposal routes, which re-check the token and the risk rules (D52) before calling the existing approval and booking lifecycle.
- **Speech:** STT is Android `SpeechRecognizer` (text only reaches SwaDe) and TTS is Android `TextToSpeech`. Wake word: Porcupine on the device, in an opt-in microphone foreground service (D54).
- **App state:** a pure `AssistantMachine` covering idle, wake, listening, processing, speaking, confirmation, executing, completed, error, offline and permission, which is unit-tested.


## Android: two apps, one ecosystem (2026-12-06)
- `android/core` (library): brand design system (palette, glass components, SwaDe mark and wordmark, Partner lockup), shared sign-in (email code, mobile OTP, reset) and account setup, encrypted session storage, `ApiClient` (transport + shared endpoints), `CoreGraph`.
- `android/app` = **SwaDe** (customers, `app.swade.android`): Home, Assistant (voice), Requests, Profile. Customer endpoints are extensions in `net/CustomerApi.kt`.
- `android/partner` = **SwaDe Partner** (professionals, `app.swade.partner`): register business, Today (availability, counts, next visit), Jobs (quote requests, bookings with confirm/decline/propose/start/done/cancel, call and navigate), Profile (status, pause/resume, phone). Endpoints in `net/PartnerApi.kt` → `/api/v1/partner/*`.
- Both apps use the same Supabase accounts and the same backend; no data or status lives only in an app.
