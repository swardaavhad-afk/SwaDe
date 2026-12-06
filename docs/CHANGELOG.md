# Changelog

## 2026-12-06 (later): SwaDe Partner + shared Android core
### Added
- `android/core` shared module; **SwaDe Partner** app (`app.swade.partner`) with register business, Today (availability 1/2/4/8 h, counts, next visit), Jobs (quote and booking actions, call, navigate), Profile (pause/resume, phone, sign out).
- `/api/v1/partner/{me,jobs,requests/[id],bookings/[id],availability,listing,register}` reusing the website portal services; 11 live checks in `npm run test:api`.
- SwaDe logo mark (gradient rounded square, "S" swoosh, spark), wordmark, SwaDe Partner lockup, launcher icons for both apps.
### Verified
- Full regression before these changes: RLS 173/173, API all, e2e at 390 and 1280 px all passing (auth 15, workspace 22/21, providers 23, quotes 11, bookings 9, issues 10, portal 8), no test data left.

## 2026-12-06: Premium Android design + in-app accounts + mobile OTP (built; SMS awaiting setup)
### Added
- Android design system: clean professional palette (founder feedback replaced the first violet version): blue `#2563EB` actions with a blue → cyan gradient, navy/slate surfaces (light + dark), amber only for warnings, green for success, glass cards on an animated aurora backdrop, gradient buttons, floating glass tab bar, service illustrations drawn in code, hero illustration.
- Android Home (greeting, ask bar, voice card, illustrated services from the live catalog, open requests, trust points); restyled Assistant (mic orb, chat bubbles, suggestions), Requests (status chips), Profile.
- In-app accounts: email signup with 6-digit code, password reset by code, in-app setup (name, city, phone, terms) via `POST /api/v1/onboarding`; `GET /api/v1/catalog`; `/me` reports `onboarded` and the verified phone.
- Mobile number sign-in (Supabase Phone Auth) on Android and the website, change of verified number in Profile, `POST /api/v1/account/phone`. Offered only when Supabase has phone sign-in switched on.
- `docs/PLATFORM_TRANSFORMATION_PLAN.md`: audit and phased plan for the founder's premium transformation brief.
### Fixed
- Android email field drops spaces (an address typed with a space was rejected).
- Found on a physical phone (Realme, Android 16): system Back on the account screens closed the app (now goes back a step); text inside glass cards was black in dark mode (cards and backdrop now set the content colour); the selected tab hid its label and the tab bar let content show through (tabs now always show icon + label, bar is opaque); Home's first load could fail on a dropped pooled connection (reads now retry once on a fresh connection, writes never auto-retry; Home also retries and loads services and requests independently).

## 2026-12-01: SwaDe available anywhere in India (D55) + Phase 12 native voice app
### Added
- **Place lookup (OpenStreetMap Nominatim):** a written or spoken location ("Baner, Pune") is placed on the map before the provider search, so discovery works by distance anywhere in India. Listed areas named by locality use their curated center first; a bare place name gets the user's saved city added first (ambiguity: "Amrutdham" alone is also an apartment block near Kalyan). Throttled to ≤1 request/s per instance, cached 24 h, identifying User-Agent, queries cleaned of phone numbers, emails, IDs and house/flat parts and never logged (`src/domain/geo/geocode.ts`, `src/server/geo/geocode.ts`).
- "Search for your area or city" on the task page and in provider forms (`PlaceSearch`), with OSM attribution; signed-in only, 10 lookups/min per user.
- Native API `/api/v1/*` and the Android app (`android/`, Kotlin + Compose): voice and typed requests through the existing engine, idempotent retries, bound confirmation tokens, strict spoken yes for medium risk only, website handoff for forms and photos, encrypted session storage, opt-in Porcupine wake word (not configured: needs the founder's Picovoice key and `.ppn`).
- Android: accounts that haven't finished website setup get a "Finish setting up your account" screen with a button to the website, instead of an error on every request.
- Live checks in `npm run test:api` for a request in Baner, Pune: placed on the map and a test provider found by distance.
### Changed
- Providers can list anywhere: listed areas are optional when a base location is pinned (one of the two is required). The area checkbox is no longer pre-ticked (it used to tick Amrutdham for everyone).
- A point that came from the written location is cleared when the written location changes, so the next search uses the new place.
- Wording: "pilot covers Amrutdham" removed from the home page, contact, FAQ, provider join, ops and the voice prompt; when a place can't be found the reply asks for the area and city or a map pin instead of saying the area isn't covered.
- Privacy page: the OpenStreetMap place lookup is disclosed.
- ESLint ignores `android/**` (generated Android test reports were being linted).
### Fixed
- Voice: an answer on a task that isn't yours (or doesn't exist) no longer starts a new request; "no booking" is answered plainly.
- Native API auth: network errors from Supabase Auth are retried once and reported as 503, not as an expired session.

## 2026-11-29: Phase 11 regression verification and fixes
### Fixed
- Self-registration now redirects to the provider dashboard explicitly (it relied on a redirect thrown while refreshing `/providers/join`, which didn't navigate reliably).
- Review notifications: staff are notified only when a review newly opens (repeated add/remove edits no longer notify every time).
- Profile saves limited to 20 per provider per day.
- "Mark as reviewed" checks the provider exists before reporting success.
- `test:e2e-providers`: cleanup also removes businesses created by test accounts through the UI (a failed registration step had left one behind); registration now also asserts the redirect to the dashboard; "Search again" and registration waits 60 s.
### Added
- Diagnostics: `SWADE_TIMING=1` also logs network-level failures with their cause (e.g. `UND_ERR_CONNECT_TIMEOUT`, `ENOTFOUND`); `scripts/diag/net-monitor.mjs` (DNS + HTTPS monitor) and `scripts/diag/perf-ab.mjs` (A/B task-creation timing).

## 2026-11-29: Phase 11 provider portal (verified live)
### Added
- `/providers` dashboard: listing status (incl. "Paused by you"), honest "not verified yet", available-now control, pause/resume, real counts (quote and booking requests to answer, active jobs + next visit, open issues).
- `/providers/profile`: self-edit of services, specialities, areas, base pin, radius, charges, hours, languages, years, contact and email; business name and phone shown read-only (changed through the team).
- Review flag when a listed provider adds services or areas (listing stays live; staff notified); staff provider page shows the changed fields and a "Mark as reviewed" form.
- `src/domain/providers/portal.ts` (+10 unit tests), 2 RLS checks (no direct writes to `providers` / `provider_events`), `scripts/e2e-portal.mjs` (`npm run test:e2e-portal`).
### Changed
- Provider navigation: Business · Inbox · Profile · Notifications; `/providers/join` redirects registered providers to the dashboard; provider header scrolls on phones.

## 2026-11-29: Performance pass (X.12, first round)
### Changed
- Catalog (categories, specialities, areas) cached per server process for 60 s and cleared immediately by admin catalog changes; the directory search uses it. One task creation previously re-read the catalog ~10 times; now it's read once per minute per instance.
- Executor: a step's read-only inputs load while the step is claimed; consuming the approval and writing the audit row run together after the step is done. Ordering guarantees unchanged (the claim still gates execution; side effects still precede "done").
- Unread notification count deduplicated per render (sidebar, mobile bell, provider header).
### Added
- `SWADE_TIMING=1` (server env, off by default): logs one line per Supabase request (method, path, status, ms; never bodies, headers or query values) to find latency.
### Measured
- Controlled A/B (2026-11-29, `scripts/diag/perf-ab.mjs`, baseline `a0b488b` vs current, alternating, 1 warm-up + 4 rounds each): Supabase requests per task creation **68.5 → 60.5 (−12%)**, catalog reads **7 → 0–3**; wall time **30.4 s vs 29.4 s median — no measurable difference** (runs ranged 17.6–41.7 s on both builds; network latency dominates). The earlier "13 s → 9–11 s" came from uncontrolled single samples and is withdrawn. Regression: workspace 22/22, providers 23/23, bookings 9/9.

## 2026-11-29: Phase 10 human operations, issues, disputes and escalation (verified live)
### Added
- Migration `20261129210000_issues.sql`: `issues`, `issue_messages`, `issue_events`, `issue_evidence`, guards (reporter identity, booking/task consistency, status machine, outcome required, immutability, closed frozen), append-only history, `is_issue_party()`, RLS + column grants, private `issue-evidence` bucket.
- Reporting for customers (task or booking) and providers (booking), photos with magic-byte checks, redaction of contact/ID details, limits, 14-day window, duplicate guard, safety guidance.
- `/app/issues/[id]` (both parties: status, outcome, report, photos, timeline, replies, withdraw), "Problems" on the task page, report/issue links on provider booking cards.
- `/ops/issues` queue (open, overdue, unassigned, mine, escalated, resolved) and detail (SLA, customer/provider/booking context, full audit trail, assign, severity, status, internal notes, message both parties, escalate, resolve, close; admin-only rules).
- Notifications for reports, replies, status changes, escalation and resolution; `notifyProviderSide()` takes issue links.
- `src/domain/issues/` with 18 unit tests; 23 live checks in `test:rls`; `scripts/e2e-issues.mjs` (`npm run test:e2e-issues`).
### Changed
- `serverActions.bodySizeLimit` 10 MB (evidence photos; validated again in code). Ops header scrolls on phones. CDP driver page-load wait 45 s.

## 2026-11-29: In-app notifications (Phase 13 lite, verified live)
### Added
- Migration `20261129190000_notifications.sql`: `notifications` (immutable content, `read_at` once, in-app links only), RLS + column grants.
- `src/server/notifications/`: best-effort `notify()`; provider-side routing (owner in the app, or SwaDe staff for assisted providers). Hooked into quote dispatch, quote replies, booking requests and every booking lifecycle event (each side is told about the other side's action; never about their own).
- `/app/notifications` (open marks read and follows the link; mark all read); unread badge in the workspace sidebar and the provider header.
- 9 live checks in `test:rls` (148/148) and notification asserts in `test:e2e-bookings` (9/9 at 390 and 1280px); quotes 11/11; browser probe of the page, badge, open-marks-read and mark-all.
- Mobile header bell with the unread count (the sidebar badge was only visible inside the menu on phones).

## 2026-11-29: Phase 9 verification fixes
### Fixed
- Plans that can't book (quotations-only, errands, events) showed "Track" and "Confirm it's done" as Ready. Availability now comes from `availabilityFor()` in the capability registry: those steps are available only in plans with a bookable step (caught by `test:e2e-workspace`).
- The track step started when the booking request was sent; it now starts when the provider confirms.
- Booking panel buttons had no spacing; the price line read "(estimate (final price may change))".
### Tests
- `test:e2e-bookings`: two test bugs fixed (waited for a transient success message; returned before a re-chosen booking request appeared). Passed 9/9 at 390px and 1280px on the Phase 9 build, and 9/9 at 390px on the final build.

## 2026-11-29: Phase 9 booking (migration applied; DB verified, browser journey partly verified)
### Founder decisions
- Contact details go to the provider only after they confirm (D40). Customers pay providers directly; SwaDe takes no payment (D41). Cancelling is free at any time, with explicit confirmation (D42).
### Added
- Migration `20261129170000_bookings.sql`: `bookings` (guard trigger: approval coverage incl. amount and exact contact details, quote match and validity, forward-only status, expiry, immutable scope, reschedule rules; one active booking per task), `booking_contact()`, cancel + erase on task close, RLS + column grants, transition `CONFIRMED → OPTIONS_READY`.
- Customer: "Choose this quote" → high-risk approval showing the exact name/phone/address shared after confirmation and "you pay the provider directly"; booking panel with honest status, visit time, provider note, new-time proposal (accept with tick / keep original), free cancellation (tick, recorded `cancel_booking` approval), "The work is done" (tick) → `COMPLETED`.
- Provider inbox: Bookings section (confirm with an India-time visit slot, decline, start, mark done with optional final price, propose a new time, cancel); customer contact shown only after confirming. Business name shown when a provider owns several businesses.
- Staff `/ops/dispatch`: bookings for providers without the app (same operations, must say how they reached the provider).
- `book_provider` tool implemented (external, approval-gated, effect `dispatch_booking`); `book`, `track`, `confirm_completion` capabilities available.
- `src/domain/bookings/` with 14 unit tests; 22 live checks in `test:rls` (skip until the migration); `scripts/e2e-bookings.mjs` (`npm run test:e2e-bookings`, skips until the migration).
### Changed
- Approvals can start from `OPTIONS_READY` (booking) and return there on decline/expiry (`startStateFor()`). `transitionPath` passes guard context.
- A quote arriving while a booking request is pending no longer moves the task; "Ask more providers" isn't offered while a booking is active.
- Quote comparison footnote now states the booking/payment model instead of "Phase 9".

## 2026-11-28: Phase 8 verified live + ask more providers (8.8)
### Added
- **Ask more providers** (backlog 8.8): once every request in a round has been answered, declined or timed out, the customer can start another round. New plan version (same requirements) → fresh audited search → shortlist without the providers already asked → a new approval naming only the new providers → dispatch. Earlier requests and quotes stay visible. `src/server/quotes/rounds.ts`, `src/components/quotes/ask-more.tsx`.
- Migration `20261129150000_quote_rounds.sql`: transitions `WAITING_FOR_PROVIDER → PLANNED` and `OPTIONS_READY → PLANNED`; trigger `quote_requests_cap()` (≤ 15 providers per task, advisory lock per task). Applied; `test:rls` 121/121.
- `MAX_PROVIDERS_PER_TASK`, `askMoreStatus()`, `latestDue()` with unit tests; state-machine guard (only the customer may return a task to its plan after requests went out); SQL parity test for the cap.
- Live checks: 4 in `test:rls` and 2 journey steps in `test:e2e-quotes` (skip with a message on databases without the migration). All pass: RLS 121/121, quotes 11/11, providers 23/23, workspace, at 390 and 1280px.
- `docs/SWADE_ENGINEERING_BASELINE.md`: the founder directive mapped section by section to the code, with status labels, risks and the next sequence.
- Voice epic: requirements re-confirmed (mute, voice notifications, no covert recording, works without the web app) and a readiness reassessment at the end of Phase 8 (not ready).
### Changed
- `ensurePlan` plan-version creation extracted to `insertPlanVersion()` (shared with new rounds; behaviour unchanged).
- The shortlist refuses providers already asked for the task, and anything over the per-task cap, on the server as well as in the UI.
- e2e scripts: the task-creation wait is 90 s (measured 37 s on 2026-11-28; X.12). No assertion changed.
### Fixed
- The collection summary said "You can ask SwaDe to find more providers" with no control behind it. It now offers "ask more providers" only when that's actually possible.
- "Replies are due by" used the first request's deadline. It now shows the latest deadline among open requests, or nothing when none are open.
### Verified
- `20261129130000_cancel_requests_on_close_fix.sql` is applied (its live check passes).
### Cleaned up
- Leftover test fixtures from an interrupted e2e run (two were listed and could have appeared in customer searches) and older unlisted leftovers: 8 "(test data)" providers and 5 test accounts, removed with `scripts/cleanup-test-data.mjs`.

## 2026-11-28: Phase 8 quotations (code complete, migration not applied)
### Added
- Migration `20261129120000_quotations.sql`: `quote_requests`, `quotations`, `my_provider_ids()`, guard triggers (approval coverage, forward-only status, expiry, immutability), cancel-on-close, RLS + column grants.
- `src/domain/quotes/` (validation, rupees → paise, honest statuses, computed 48 h expiry, normalised comparison) with tests.
- Shortlist → approval with immutable scope (first real approval path); approval card shows recipients, exact brief and what isn't shared; budget shared only on opt-in.
- `send_quotation_requests` tool implemented (external, approval-gated) with executor effect `dispatch_quote_requests`; refused before claiming if the approval has no scope.
- Provider inbox `/providers/inbox` (quote / decline), staff dispatch queue `/ops/dispatch` (contacted, record quote/decline with source note), customer request statuses and quote comparison.
- Plan template `find_and_book_v2` (pick providers → send → compare replies before booking). Capabilities `send_requests` and `collect_quotes` available.
- `scripts/e2e-quotes.mjs` (`npm run test:e2e-quotes`), Phase 8 checks in `test:rls`.
### Changed
- `buildQuotationBrief` takes `includeBudget`. Workspace e2e: planning waits 60 s (see X.12), and the "approved but can't run" check now uses an approval without scope.
### Fixed (found by the first live runs, migration `20261129130000`)
- Closing a task didn't cancel its open quote requests: a column-specific trigger (`after update of closed_at`) never fires when the column is set by another trigger.
- Quotes blocked deleting the account that recorded them, or the provider record (set-null FKs vs immutability).
- Requests' approval FK used `restrict`, which can break account-deletion cascades.
- Leftover listed test providers from the failed run were unlisted immediately so customers couldn't see them.
### Known
- "Save and plan" latency measured at 20–33 s (pre-existing; backlog X.12).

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
