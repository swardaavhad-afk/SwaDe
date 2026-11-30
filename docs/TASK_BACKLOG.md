# Task backlog

Priority: P0 (blocks next phase) · P1 (this phase) · P2 (soon) · P3 (later).

## Phases 3–4: verification
| # | Task | Pri | Depends on | Status |
| --- | --- | --- | --- | --- |
| 3.v1 | Apply `20261128150000_tasks_and_messages.sql` | P0 | founder | Done |
| 4.v1 | Apply `20261128170000_ai_engine.sql` | P0 | founder | Done |
| 4.v2 | Make the Gemini project eligible (verify the project, or enable billing + `GEMINI_TIER=paid`) | P0 | founder | **Blocked (founder)**: Google 403 |
| 3.v2 | `test:rls`, `test:e2e-auth`, `test:e2e-workspace` at 390px and 1280px | P0 | — | Done (32/32, 15/15, 12/12 ×2) |
| 4.v3 | Workspace e2e in AI mode + review 10+ real conversations for honesty and question quality | P0 | 4.v2 | Todo |
| 4.v4 | Before real users: paid AI tier (Gemini paid or Anthropic) | P0 | launch | Todo |

## Phase 11: Provider portal (verified live 2026-11-29)
| # | Task | Pri | Depends on | Status |
| --- | --- | --- | --- | --- |
| 11.1 | Provider dashboard: status, honest verification, availability, real counts | P0 | — | Done |
| 11.2 | Profile self-edit (services, specialities, areas, base pin, radius, charges, hours…); name/phone via the team | P0 | — | Done (closes 7.6, 7.18) |
| 11.3 | Review flag for new services/areas while listed + staff "Mark as reviewed" | P0 | — | Done |
| 11.4 | Pause / resume own listing (not a team decision) | P0 | — | Done |
| 11.5 | Request a business name / phone change in-app (today: contact the team) | P2 | — | Todo |
| 11.6 | Weekly availability schedule (recurring hours) beyond "available now" | P2 | — | Todo |
| 11.7 | Job history / earnings view (completed bookings, provider-stated final prices) | P3 | — | Todo |

## Phase 10: Human operations, issues and escalation (verified live 2026-11-29)
| # | Task | Pri | Depends on | Status |
| --- | --- | --- | --- | --- |
| 10.v1 | Founder applies `20261129210000_issues.sql` | P0 | founder | Done (`test:rls` 171/171) |
| 10.v2 | `test:e2e-issues` at 390/1280 + regression | P0 | 10.v1 | Done (10/10 ×2; bookings, workspace, providers, quotes) |
| 10.1 | Issues schema, guards, append-only history, RLS, private evidence bucket | P0 | — | Done |
| 10.2 | Customer + provider reporting (categories per side, 14-day window, photos, redaction, limits) | P0 | — | Done |
| 10.3 | Party issue page: status, outcome, timeline, replies, withdraw | P0 | — | Done |
| 10.4 | Team queue + detail: filters, SLA, assign, severity, status, internal notes, message parties, escalate, resolve, close; admin-only rules; audit | P0 | — | Done |
| 10.5 | Notifications for every party-visible change | P0 | — | Done |
| 10.6 | Act on a booking from an issue (e.g. cancel an in-progress booking after agreement) | P1 | — | Todo |
| 10.7 | Scheduled SLA escalation (today overdue is computed and highlighted) | P2 | cron | Todo |
| 10.8 | Evidence retention / deletion policy (e.g. 180 days after close) | P1 | legal | Todo |
| 10.9 | Use resolved-issue outcomes as provider reliability signals | P2 | Phase 14 | Todo |
| 10.10 | Staff-raised issues (from a call) and issue search | P2 | — | Todo |

## Phase 13 lite: In-app notifications (verified live 2026-11-29)
| # | Task | Pri | Depends on | Status |
| --- | --- | --- | --- | --- |
| 13.v1 | Founder applies `20261129190000_notifications.sql` | P0 | founder | Done (`test:rls` 148/148) |
| 13.v2 | `test:rls` (notification block) + `test:e2e-bookings` (notification asserts) | P0 | 13.v1 | Done (bookings 9/9 ×2, quotes 11/11, UI probe: list, badge, open → read + link, mark all) |
| 13.1 | `notifications` table, guard, RLS; best-effort `notify()` helper | P0 | — | Done |
| 13.2 | Triggers: quote requests and booking requests → provider (or SwaDe team for assisted); quotes, declines, confirmations, new times, start/done, cancellations → customer; customer cancel/reschedule/completion → provider | P0 | — | Done |
| 13.3 | Notifications page (open = mark read + go), mark all read; unread badge in the workspace sidebar, the mobile header bell and the provider header | P0 | — | Done |
| 13.4 | Live badge without reload (Supabase Realtime) | P2 | 13.v1 | Todo |
| 13.5 | Email notifications (needs a sending service, e.g. Resend free tier: founder sign-up + key) | P1 | founder | Todo |
| 13.6 | SMS/WhatsApp (paid APIs) | P3 | budget | Todo |

## Phase 9: Booking (verified live 2026-11-29)
| # | Task | Pri | Depends on | Status |
| --- | --- | --- | --- | --- |
| 9.0 | Founder decisions: contact after confirmation, pay provider directly, free cancellation | P0 | founder | Done (2026-11-29, D40–D42) |
| 9.v1 | Founder applies `20261129170000_bookings.sql` | P0 | founder | Done (`test:rls` 139/139, 2026-11-29) |
| 9.v2 | `test:e2e-bookings` at 390/1280 + regression e2e | P0 | 9.v1 | Done (bookings 9/9 ×2, quotes, providers, workspace ×2) |
| 9.1 | Choose a quote → high-risk approval with exact contact details and payment model | P0 | — | Done |
| 9.2 | Booking request via executor effect (inbox / assisted), 24 h expiry, audit | P0 | — | Done |
| 9.3 | Provider inbox + staff queue: confirm with time, decline, start, mark done (+ final price), propose time, cancel | P0 | — | Done |
| 9.4 | Customer: cancel (free, recorded approval), accept/keep new time, confirm completion | P0 | — | Done |
| 9.5 | Contact details: shared only after confirmation, erased on close (`booking_contact()`) | P0 | — | Done |
| 9.6 | Customer requests a new time (today only the provider proposes) | P2 | — | Todo |
| 9.7 | "The work wasn't done / problem" path → SwaDe team (ops queue, disputes) | P1 | Phases 10, 14 | Todo |
| 9.8 | Booking for `get_quotations_v1` plans (they stop at "choose a quote") | P3 | — | Todo |
| 9.9 | Notify providers of booking requests and customers of confirmations | P1 | Phase 13 | Todo |

## Phase 8: Quotations (verified live 2026-11-28)
| # | Task | Pri | Depends on | Status |
| --- | --- | --- | --- | --- |
| 8.v1 | Founder applies `20261129120000_quotations.sql` + `20261129130000_cancel_requests_on_close_fix.sql` | P0 | founder | Done (confirmed by `test:rls` 117/117, 2026-11-28) |
| 8.v3 | Founder applies `20261129150000_quote_rounds.sql` (ask more providers) | P0 | founder | Done (`test:rls` 121/121, 2026-11-28) |
| 8.v2 | `test:rls` + `test:e2e-quotes` (390/1280) + regression e2e | P0 | 8.v1 | Done (RLS 121/121, quotes 11/11, providers 23/23, workspace ✅, all at 390 and 1280) |
| 8.1 | Shortlist → approval with immutable scope (providers + exact brief, budget opt-in) | P0 | — | Done |
| 8.2 | Dispatch via executor effect: provider inbox or assisted queue; DB approval coverage | P0 | — | Done (not applied) |
| 8.3 | Provider inbox `/providers/inbox`: quote / decline | P0 | — | Done |
| 8.4 | Staff dispatch queue `/ops/dispatch`: contacted, record quote/decline with source | P0 | — | Done |
| 8.5 | Normalised quote comparison, honest statuses, 48 h expiry (computed) | P0 | — | Done |
| 8.6 | Choose a quote → booking approval | P0 | Phase 9 | Done (Phase 9) |
| 8.7 | Notify providers / customers of new requests and quotes | P1 | Phase 13 | Todo |
| 8.8 | "Ask more providers" after declines / no response (new shortlist round) | P1 | 8.v3 | Done (verified live) |
| 8.10 | Scheduled sweep: mark timed-out requests and move the task on (today expiry is computed on read) | P2 | Phase 13 | Todo |
| 8.9 | Quote revisions (provider updates a quote before the customer decides) | P3 | — | Todo |

## Phase 7: Discovery (verified)
| # | Task | Pri | Depends on | Status |
| --- | --- | --- | --- | --- |
| 7.0 | Launch config: Amrutdham, Nashik · multi-category (12 services) | P0 | founder | Done (revised) |
| 7.v1 | Founder applies `20261128230000_provider_directory.sql` and sets own role to `admin` | P0 | founder | Done |
| 7.v2 | `test:rls` + `test:e2e-providers` (390/1280) + `test:e2e-workspace` | P0 | 7.v1 | Done (2026-11-28) |
| 7.v3 | Founder applies `20261129100000_provider_events_actor_erasure.sql`; `test:rls` 94/94 | P0 | founder | Done (2026-11-28) |
| 7.1 | Provider schema + source attribution + consent + RLS/column grants | P0 | — | Done (not applied) |
| 7.2 | Staff onboarding + review (role-gated `/ops`) | P0 | — | Done |
| 7.3 | Self-registration `/providers/join` | P0 | — | Done |
| 7.4 | `search_providers` + `compare_options` tools, results UI, search again | P0 | — | Done |
| 7.8 | DB catalog (categories, specialities, request fields) + parity test | P0 | — | Done (not applied) |
| 7.9 | Category choice + category-specific fields in the details form | P0 | — | Done |
| 7.10 | Coverage-gap request (`service_demand`) + staff demand view | P0 | — | Done |
| 7.11 | Admin catalog & areas page | P1 | — | Done |
| 7.12 | Notify customers when a provider for their requested service joins (needs notifications, Phase 13) | P2 | Phase 13 | Todo |
| 7.13 | Admin editing of category request fields in the UI (today via SQL) | P3 | — | Todo |
| 7.5 | Founder onboards first real Amrutdham providers across services (with consent) | P0 | 7.v1 | Todo |
| 7.6 | Staff edit of provider details; provider self-edit (Phase 11 portal) | P2 | — | Provider self-edit done (Phase 11); staff edit Todo |
| 7.7 | Map + distance (Leaflet/OSM, PostGIS; no paid APIs) | P1 | — | Done |
| 7.14 | Location capture: device (permission on tap), map pin, area fallback; rounded; deleted on close | P0 | — | Done (not applied) |
| 7.15 | `search_nearby_providers()` RPC, radius expansion, search wider, multi-factor ranking | P0 | — | Done (not applied) |
| 7.16 | Explicit short-lived "available now" (provider self + staff), never stale | P0 | — | Done (not applied) |
| 7.17 | Provider base pin, travel radius, accepts scheduling at onboarding | P1 | — | Done |
| 7.18 | Provider self-edit of base location / radius (today: set at registration; staff via SQL) | P2 | Phase 11 | Done (Phase 11) |
| 7.19 | Switch tile provider before scale (OSM usage policy) | P2 | traffic | Todo |
| 7.20 | Response reliability + feedback signals in ranking (once Phase 8/14 data exists) | P2 | Phases 8, 14 | Todo |

## Phase 6: Execution engine and approvals (verified)
| # | Task | Pri | Status |
| --- | --- | --- | --- |
| 6.v1 | Apply `20261128210000_execution_and_approvals.sql` | P0 | Done |
| 6.v2 | `test:rls` + `test:e2e-workspace` at 390px and 1280px | P0 | Done (54/54, 22/22, 21/21) |
| 6.1 | Approvals table + guard trigger + RLS | — | Done (applied) |
| 6.2 | Tool registry + execution gate + executor + audit | — | Done |
| 6.3 | Approval card, approve/decline actions, decline/expiry → plan | — | Done |
| 6.4 | Scheduled expiry sweep (approvals are expired lazily on access today) | P2 | Todo |
| 6.5 | Revoke an approval before it's used | P2 | Todo |
| 6.6 | Show the audit trail (tool runs) on the task page | P3 | Todo |

## Phase 5: Task engine (verified)
| # | Task | Pri | Status |
| --- | --- | --- | --- |
| 5.v1 | Apply `20261128190000_task_plans.sql` | P0 | Done |
| 5.v2 | `test:rls` + `test:e2e-workspace` at 390px and 1280px | P0 | Done (41/41, 17/17 ×2) |
| 5.1 | Plans/steps migration with capability and approval constraints | — | Done (applied) |
| 5.2 | Deterministic templates + capability registry + quotation brief | — | Done |
| 5.3 | Details form + quick-read seeding + planning trigger (form, rules, AI) | — | Done |
| 5.4 | Plan view, edit → new version, timeline events | — | Done |
| 5.5 | Templates for shopping/travel/document/research intents (guided mode) | P3 | Todo |
| 5.6 | Show plan history (superseded versions) | P3 | Todo |

## Phase 3: Customer workspace (verified)
| # | Task | Status |
| --- | --- | --- |
| 3.1 | Tasks, messages, events, transitions migration + trigger + RLS | Done (not applied) |
| 3.2 | Workspace layout: sidebar, mobile drawer | Done |
| 3.3 | New task composer (draft carry-over, examples, emergency confirmation) | Done |
| 3.4 | Task page: thread, details, timeline, cancel, closed state | Done |
| 3.5 | Task list with filters, not-found, error boundary | Done |
| 3.6 | Attachments (photos/docs) via private Storage bucket + validation | P1, Todo (needed for quotations) |
| 3.7 | Voice input (Web Speech API, privacy notice) | P3, Todo |
| 3.8 | Streaming assistant replies / optimistic message rendering | P2, Todo |

## Phase 4: AI conversation engine (code complete)
| # | Task | Status |
| --- | --- | --- |
| 4.1 | Provider interface + Anthropic adapter (structured outputs, fallbacks, caching) | Done |
| 4.2 | Model routing fast → smart escalation, env-configurable | Done |
| 4.3 | Engine: limits, context budget, extraction, missing-in-code, transitions | Done |
| 4.4 | Honesty guard on replies | Done |
| 4.5 | `ai_usage` logging with cost estimate | Done (not applied) |
| 4.6 | OpenAI adapter | P3, Todo (interface ready; status reported as not implemented) |
| 4.9 | Gemini adapter + provider selection + lazy loading | Done |
| 4.10 | Redaction of contact details/IDs before AI calls | Done |
| 4.11 | Quota and setup-error circuit breakers | Done (in-memory; shared store when scaling out) |
| 4.12 | Gemini paid-tier prices in `pricing.ts` (cost is null on the paid tier until then) | P2, Todo |
| 4.13 | e2e-auth: support `WIDTH` like the workspace script | P3, Todo |
| 4.14 | Quick-read: "gas leak" shouldn't map to plumbing (emergency keywords should suppress category) | P2, Todo |
| 4.7 | Preferences memory across tasks (`memory_enabled`, with consent) | P3, Todo |
| 4.8 | Eval set of real requests for prompt tuning (after 4.v3) | P2, Todo |

## Phase 2: Authentication (complete)
| # | Task | Pri | Depends on | Status |
| --- | --- | --- | --- | --- |
| 2.1 | Supabase project created, URL in `.env.local` | P0 | founder | Done |
| 2.1b | Founder: keys in `.env.local`, migration applied, Site URL and redirect URL set | P0 | founder | Done |
| 2.2 | Supabase clients + `src/proxy.ts` session refresh | P0 | — | Done |
| 2.3 | Migration: `profiles`, `user_preferences`, trigger, RLS, column grants | P0 | — | Done (applied) |
| 2.4 | `/signup`, `/signin` (password + magic link), `/auth/callback`, `/auth/confirm`, sign-out | P0 | — | Done (verified) |
| 2.5 | `/onboarding` + `/app/settings` (shared profile form) | P1 | — | Done (verified) |
| 2.6 | DAL + protected `/app` layout | P0 | — | Done |
| 2.7 | `/start` → sign-up → draft shown on `/app` (becomes a task in Phases 3–5) | P1 | — | Done |
| 2.8 | RLS integration test `npm run test:rls` | P1 | — | Done (13/13) |
| 2.9 | Browser auth journey `npm run test:e2e-auth` | P0 | — | Done (15/15) |
| 2.9b | Founder: switch email templates to `/auth/confirm` (cross-device links) | P2 | founder | Todo |
| 2.10 | Self-service account deletion (server job with service role, plus confirmation) | P2 | 2.9 | Todo |
| 2.11 | Custom SMTP (Resend free) before real users | P1 | domain | Todo |
| 2.12 | Google sign-in (only if founder configures OAuth) | P3 | founder | Todo |

## Carry-over / cross-cutting
- **X.12 (P1) Planning latency.** First round (2026-11-29) cut Supabase requests per task creation 68.5 → 60.5 but wall time didn't measurably change (A/B 30.4 s vs 29.4 s median; network-bound). Remaining bottlenecks, by measured share: ~60 mostly **sequential** round trips of 150 ms–2 s each on this network (executor ≈ 6 per auto step × 3 steps; requirement save + state transitions + events ≈ 10; AI attempt path ≈ 6 when the breaker isn't paused; the redirect's task-page render ≈ 15). Next: (1) move planning off the request path (create the task, redirect at once, run auto steps in the background and stream results); (2) one Postgres function per step (claim + run inputs + done + audit in one call); (3) batch transition + event writes. Measure each with `scripts/diag/perf-ab.mjs`. "Save and plan" takes ~20–33 s. Batch the executor's loads (one RPC per step or one per plan), cache the catalog per request, run independent auto steps without re-loading the plan each time, and stream the page. Measure before/after.
| Task | Pri | Phase |
| --- | --- | --- |
| Offline service worker for PWA (cache shell, offline page) | P2 | 3 |
| Dark mode tokens | P3 | 3 |
| Nonce-based CSP | P2 | 17 |
| Add Playwright E2E harness | P1 | 3 |
| Hindi language support (fonts: Noto Sans Devanagari, i18n routing) | P3 | later |
| Launch area decision and provider sourcing plan | P0 | before 7 |
| Legal review of privacy and terms (DPDP Act) | P0 | before collecting PII |
| Real contact inbox | P1 | before launch |
| Quick-read classifier: extend keywords from real request logs (with consent) | P2 | 4 |

## Done
- Phase 2 verified live (RLS 13/13, auth e2e 15/15).
- Phase 0: repo, docs, domain core + 30 tests.
- Phase 1: design system, public site, composer → `/start`, PWA manifest and icons, security headers.

## Future epic: SwaDe Voice & Wake Word Assistant (not started, gated)
Full plan: [docs/epics/VOICE_ASSISTANT.md](epics/VOICE_ASSISTANT.md). **Do not start until prerequisites P1–P8 are met.** When they are, say so explicitly in the development report and propose Stage 0.

| # | Item | Pri | Depends on | Status |
| --- | --- | --- | --- | --- |
| V.P | Prerequisites P1–P8 | — | Phases 4–13, 17 | Gate lifted by the founder (D51); Phase 12 built 2026-12-01 |
| V.0 | Technical evaluation: wake-word approaches, STT/TTS for Indian English/Hindi/Hinglish, battery, licences, Play policy, legal. No library chosen before this | P1 (when triggered) | V.P | Not started |
| V.1 | Push-to-talk in the existing app → same `createTask` / `addUserMessage` path | — | V.0 | Not started |
| V.2 | Spoken replies + barge-in (foreground) | — | V.1 | Not started |
| V.3 | Native Android app on the stable API | — | V.0, P7 | ✅ Built (Phase 12); wake word needs founder Picovoice config; physical-phone voice journey pending |
| V.4 | Opt-in on-device "Hey SwaDe" wake word, OS-compliant foreground service, visible listening state | — | V.3 | Not started |
| V.5 | Voice approvals: low/medium risk only, high risk needs biometric/PIN, enforced on the server | — | V.4, Phase 6 | Not started |
| V.6 | iOS investigation (Siri / App Intents / Shortcuts, push-to-talk) | — | V.0 | Not started |
## Phase 12 follow-ups (2026-12-01)
| # | Item | Pri | Depends on | Status |
| --- | --- | --- | --- | --- |
| 12.1 | Founder: Picovoice AccessKey + trained "Hey SwaDe" `.ppn`, then verify the wake word on a physical phone | P1 | founder | Todo |
| 12.2 | Founder: fix Supabase custom SMTP (signup emails fail) | P0 | founder | Todo |
| 12.3 | Shared store for API rate limits, idempotency-adjacent counters and the place-search throttle/cache (per instance today) | P2 | scaling | Todo |
| 12.4 | Self-hosted or paid Nominatim before high traffic (public instance: 1 req/s) | P2 | traffic | Todo |
| 12.5 | Hindi and Marathi speech (architecture ready; marked unsupported in the app) | P2 | — | Todo |
