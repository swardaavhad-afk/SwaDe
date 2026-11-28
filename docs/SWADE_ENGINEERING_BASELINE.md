# SwaDe engineering baseline

_Audit date: 2026-11-28 (end of Phase 8). Audited against the founder's "Autonomous full-stack engineering directive"._
_This document maps every section of that directive to what the code actually does today. It doesn't repeat the detailed designs; it links to them._

Status labels used here:
**Verified** (implemented and verified against the live Supabase project) · **Implemented, not externally verified** · **Partial** · **Blocked** (needs the founder or an external service) · **Not implemented**.

---

## 1. Stack and architecture (inspected, not assumed)

| Area | What exists | Where |
| --- | --- | --- |
| Frontend | Next.js 16.4 App Router, React 19.3, TypeScript strict, Tailwind 4. `cacheComponents` + partial prerendering. Middleware is `src/proxy.ts` (Next 16 naming) | `src/app`, `src/components` |
| Backend | Server Components + Server Actions only (no `/api` routes). Layers: `src/domain` (pure, tested) → `src/server` (services, `server-only`) → actions | [ARCHITECTURE.md](ARCHITECTURE.md) |
| Database | Supabase Postgres + PostGIS. Plain SQL migrations (`supabase/migrations`, 10 files), no ORM. Generated types in `src/lib/supabase/database.types.ts` | [DATABASE.md](DATABASE.md) |
| Auth | Supabase Auth over SSR cookies: password, magic link, PKCE callback, token-hash confirm. Roles in `profiles.role` (`customer`, `operator`, `admin`), changeable only in SQL | `src/server/auth/dal.ts` |
| Authorisation | RLS on every table, column-level grants, DB triggers for invariants. A service-role "system writer" is used only after ownership is checked with the user's RLS client | `src/server/system/admin-client.ts` |
| Task lifecycle | 18-state machine in TypeScript, mirrored in the DB (`task_state_transitions` + trigger). A parity test keeps them identical | `src/domain/tasks/state-machine.ts` |
| Execution | Versioned plans and steps, a capability registry, a tool registry, an execution gate, an audited executor (`tool_runs`), risk-classed approvals that are immutable and single-use | [ARCHITECTURE.md § Execution](ARCHITECTURE.md) |
| AI | Provider-independent interface, Gemini + Anthropic adapters (lazy), zod-validated structured output, honesty guard, PII redaction, per-task/per-user limits, circuit breakers. The AI proposes; it never writes to the DB | `src/server/ai` |
| Geospatial | PostGIS generated `geography` columns + GiST indexes, `search_nearby_providers()` RPC, radius widening, Leaflet + OSM map | [ARCHITECTURE.md § Geospatial](ARCHITECTURE.md) |
| Config | Env validated in `src/lib/env.ts`. Honest integration status in `src/lib/integrations.ts` | [INTEGRATIONS.md](INTEGRATIONS.md) |
| Tests | Vitest (unit, 248), a live RLS/DB suite (`scripts/test-rls.mjs`), browser journeys over the Chrome DevTools Protocol (`scripts/e2e-*.mjs`, no Playwright dependency) | [TESTING.md](TESTING.md) |
| Deployment | Not deployed. No CI. Target: Vercel + Supabase (Phase 18) | — |

**Decision: no new framework, database or map vendor was introduced.** The existing stack already covers what the directive asks for (PostGIS for geospatial, Supabase for auth and RLS, OSM tiles for maps).

## 2. Directive coverage

| Directive § | Requirement | Status | Notes / where |
| --- | --- | --- | --- |
| 2 | Pilot Amrutdham, Nashik; not hard-coded | **Verified** | Areas are data (`service_areas`). Search is by coordinates + provider service radius, so a provider outside Amrutdham who serves the point is found. New areas are added at `/ops/catalog` |
| 5 | Multi-category catalog, subcategories, category request fields, activation, search, filter | **Verified** | 12 pilot categories as DB rows with request fields as data. Per-area category availability: **Partial** (categories are global; areas are global. Coverage is derived from which providers serve where) |
| 6 | Location permission: on tap only, denied/unavailable/manual/change, minimal precision | **Verified** | Device location only after the user taps. Map pin or area fallback. Rounded to ~110 m, deleted when the task closes. One-shot `getCurrentPosition` with `enableHighAccuracy: false` (no GPS-level request, no `watchPosition`) |
| 7 | Geospatial search, configurable radius expansion, service-area eligibility, no duplicates, limits | **Verified** | 3 → 6 → 12 → 25 km, "Search wider" to 50 km. Eligibility = category + listed + inside the provider's *own* radius or area. Distance alone never qualifies |
| 8 | Provider profiles + onboarding (staff, self-registration, consent, pending review, activation) | **Verified** | Provider self-edit after registration: **Not implemented** (backlog 7.6, 7.18). Contact verification (OTP): **Not implemented** (needs SMS, paid) |
| 8 | Verification levels reflect evidence | **Verified (honest)** | Every provider is "Not verified". The DB refuses `verified` until the Phase 14 document-review workflow exists |
| 9 | Lawful acquisition, no scraping, no fabricated providers | **Verified** | Consent required by the DB. Source and source note recorded. Demand capture → `/ops/demand`. Test fixtures are labelled "(test data)" and deleted by the tests |
| 10 | Availability states, explicit live presence, stale expiry, no continuous tracking | **Verified** | "Available now" only from an explicit confirmation, ≤ 8 h, computed at render time. No provider GPS tracking (by design). Realtime presence: **Not implemented** (not justified yet) |
| 11 | Discovery UI: list + map, filters, sort, details, mobile | **Verified** | e2e at 390 px and 1280 px |
| 12 | Eligibility separate from ranking; multi-factor; no invented signals | **Verified** | `scoreEntry`: availability + verification + distance. Reliability and feedback weights are neutral until real data exists |
| 13 | Request + controlled dispatch, duplicates, expiry, cancellation, retry | **Verified** | 1–5 providers per round, approval names each one, DB refuses uncovered requests, unique (task, provider), 48 h expiry, closing a task cancels open requests. **New this session:** "Ask more providers" after a round finishes, with a 15-provider cap per task enforced by the DB (migration `20261129150000`, applied and verified). Notifications: **Not implemented** (Phase 13) |
| 14 | Quotes: amount, type (fixed/estimate/after inspection), scope, validity, decline, comparison | **Verified** | Quotes are immutable. Revisions: **Not implemented** (8.9). Accept a quote → booking approval: **Not implemented** (Phase 9). No payments, by design |
| 15 | Integrated into the task lifecycle, auditable, idempotent | **Verified** | One task system. Every state change goes through `checkTransition` + the DB trigger + compare-and-set + `task_events`. `CONFIRMED`/`IN_PROGRESS`/`COMPLETED` for services arrive with booking (Phase 9) |
| 16 | No-provider fallback | **Verified** | Honest gaps (none listed, category not offered, area not covered), "Search wider", demand capture. Nothing is presented as fulfilled |
| 17 | Security review | **Partial** | RLS + column grants + triggers on all tables, 121 live checks. DB-count rate limits. **Missing:** CSP (Phase 17), uploads (none exist yet), a distributed rate limiter, an external audit |
| 18 | Location privacy | **Verified** | See §6 and [SECURITY.md](SECURITY.md). Exact provider coordinates are never returned (rounded ≈1 km), and customer coordinates are never shared with providers |
| 19–20 | Tests executed | See §4 | |
| 24 | Cost | **Verified** | Free tiers only. OSM tiles are free under a usage policy (switch before scale, backlog 7.19). No paid geocoding. AI is blocked on the Gemini project's eligibility |

## 3. Task lifecycle mapping (directive § 15)

| Directive stage | SwaDe state / record |
| --- | --- |
| Created | `CREATED` → `UNDERSTANDING` |
| Awaiting discovery / searching | `PLANNED` + `find_providers` step (executor, audited) |
| Providers identified | `find_providers` / `compare_options` results |
| Request sent / awaiting response | Approval → `APPROVED → EXECUTING → WAITING_FOR_PROVIDER`; one `quote_requests` row per provider |
| Provider responded / quote available | `quotations` row; `OPTIONS_READY` on the first quote |
| Ask more providers (new) | `WAITING_FOR_PROVIDER`/`OPTIONS_READY → PLANNED` (customer only) → new plan version |
| Awaiting user approval | `AWAITING_APPROVAL` (every consequential step) |
| Confirmed / scheduled / in progress / completed | States exist. Service booking flow: Phase 9 |
| Cancelled | `CANCELLED` (cancels open requests and deletes the location) |
| Failed | `FAILED` (not terminal, retryable) |
| Expired | Computed per request (48 h) and per approval (DB-enforced) |

## 4. Build and test status (this session, 2026-11-28)

| Check | Result |
| --- | --- |
| Typecheck · lint · unit | ✅ · ✅ · ✅ 248/248 |
| Production build | ✅ |
| RLS / DB integration (live) | ✅ 121/121 |
| Browser journeys (live, 390px and 1280px) | ✅ quotes 11/11 (incl. ask more providers) · providers 23/23 · workspace |
| Flakiness | Intermittent network outages to Supabase and ~37 s planning (X.12) caused timeouts in some runs. Re-runs passed. See [TESTING.md](TESTING.md) |

## 5. Risks and technical debt

| # | Risk / debt | Severity | Plan |
| --- | --- | --- | --- |
| R1 | AI can't reply live: the Gemini project isn't free-tier eligible (403) | High (product) | Founder: verify the project or enable billing |
| R2 | Providers aren't notified of requests (they must open the inbox; staff call) | High (ops) | Phase 13 (in-app + email first; SMS/WhatsApp needs paid APIs) |
| R3 | No CSP header | Medium | Phase 17 (nonce-based CSP) |
| R4 | Rate limits are DB-count based; AI circuit breakers are per instance | Medium at scale | Shared store when scaling out |
| R5 | "Save and plan" takes ~20–33 s (sequential executor round trips) | Medium (UX) | Backlog X.12 |
| R6 | OSM public tiles aren't for production traffic | Low now | Backlog 7.19 |
| R7 | Request expiry is computed on read (no sweeper), so a task whose requests all timed out stays `WAITING_FOR_PROVIDER` | Low | Customers can now ask more providers from that state. A scheduled sweep comes with notifications |
| R8 | Running Vitest from a lowercase `c:\` working directory loads Vitest twice on Windows ("Cannot read properties of undefined (reading 'config')") | Dev only | Run from `C:\...` (see TESTING.md) |
| R9 | Not deployed; no CI | — | Phase 18 |

## 6. Location privacy decisions (directive § 18)
- Customer location is requested only after an explicit tap. Denial falls back to a map pin or the area centre. Stored at 3 decimals (~110 m), never sent to providers or the AI, and deleted by a DB trigger when the task closes.
- Provider base locations are private columns. Search returns distance to 0.1 km and positions to ~1 km only.
- There's no continuous tracking of anyone. "Available now" is an explicit, expiring statement, not a GPS signal.

## 7. Implementation sequence from here
1. ~~Apply `20261129150000_quote_rounds.sql` and verify~~ Done 2026-11-28.
2. **Phase 9: booking.** Choose a quote → `confirm_paid_booking`-style approval → provider confirmation → `CONFIRMED`/`IN_PROGRESS`/`COMPLETED` with evidence, modification and cancellation.
3. **Phase 13 (pulled forward, lite): notifications.** In-app (Supabase Realtime) and email for new requests and quotes. This addresses R2.
4. Provider portal basics (Phase 11): self-edit of profile, base location and radius.
5. Phase 14: verification workflow (document review), then feedback.
6. Phase 17 security items (CSP, limiter) before any public launch.

Future epic, not started: **"Hey SwaDe" voice assistant**. See [epics/VOICE_ASSISTANT.md](epics/VOICE_ASSISTANT.md) §9. Not ready (P1, P4–P8 unmet).
