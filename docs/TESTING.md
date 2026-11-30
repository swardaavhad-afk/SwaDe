# Testing

## Strategy
| Layer | Tool | Scope |
| --- | --- | --- |
| Unit | Vitest (`src/**/*.test.ts`) | Pure domain logic: state machine, risk/approvals, intents, schemas, pricing/commission (later) |
| Integration | `npm run test:rls` (Node script against the hosted dev project. No Docker on this machine, so no local Supabase) | RLS, triggers, constraints |
| Browser journeys | `npm run test:e2e-auth` (`scripts/lib/cdp.mjs`, dependency-free CDP driver). Needs a running server (`BASE_URL`, default `http://localhost:3000`). Set `SHOTS_DIR` to save screenshots | Auth journey |
| E2E | Playwright (to add in Phase 3, when there are real journeys) | Journeys 1–5 from the brief |
| Visual / responsive | `scripts/screenshot.mjs` (CDP, local Chrome) | 390px mobile and desktop screenshots, overflow warning, scripted clicks |

`npm run check` runs typecheck, lint and unit tests.

## Results: 2026-11-28 (end of Phase 1)

| Check | Result |
| --- | --- |
| `tsc --noEmit` | ✅ pass |
| `eslint` | ✅ 0 errors, 0 warnings |
| `vitest run` | ✅ 3 files, 30 tests pass |
| `next build` | ✅ 16 routes, all static |
| HTTP smoke (`next start`) | ✅ all public routes 200, unknown route 404, security headers present |
| Responsive screenshots | ✅ home, trust, start at 390px: no horizontal overflow. Home at 1440px, start at 1280px |
| Scripted flows | ✅ hero submit → `/start` quick read. ✅ example card → `/start` (quotation, 3 quotations detected). ✅ empty submit shows validation error. ✅ emergency text shows 112 guidance and suppresses the task flow |

### Unit test coverage
- `state-machine.test.ts` (9): transition table integrity, terminal states, happy path, illegal jumps, user-only approval, AI can't bypass approval, PLANNED→EXECUTING gating, verified completion, failed→retry.
- `risk.test.ts` (9): risk for every action, high always gated, medium opt-in, `approvalCovers` scope, status, expiry and amount.
- `quick-classifier.test.ts` (12): the three spec use cases, INR budget formats, places vs pronouns, "ac" vs "accident", emergencies, disallowed, low confidence, events, schema sanitising.

## Results: Phase 2 (code complete)
| Check | Result |
| --- | --- |
| `vitest run` | ✅ 4 files, 55 tests (adds 25 for auth schemas: Indian mobile normalisation, `safeNextPath` open-redirect cases, sign-up normalisation, onboarding consent and rounding) |
| `eslint` | ✅ clean |
| `next build` | ✅ 22 routes. `/app` and `/app/settings` partial-prerender, `/auth/callback` dynamic |
| Smoke without Supabase key | ✅ public pages 200. `/signin` shows "Sign-ups aren't open yet". No header sign-in link. `/app` streams a redirect to `/signin`. Callback with a bad code → `/signin?error=link` |
| `npm run test:rls` | ✅ 13/13 against live project: trigger creates rows, cross-user read/update blocked, own update allowed, role escalation denied (42501), insert/delete denied, coords without consent rejected (23514), anon reads nothing |
| `npm run test:e2e-auth` (headless Chrome, 390px) | ✅ 15/15: header and `/start` account actions. Signed-out `/app` → `/signin`. Server-side sign-up validation. Confirmation link → onboarding prefilled. Used link rejected. Onboarding phone validation + save (+91 normalised). Draft shown on `/app`. Settings edit keeps `onboarded_at`. Onboarded user skips `/onboarding`. Sign out. Generic wrong-password error. Sign-in returns to `next`. Open redirect neutralised. Magic link. Magic-link form validation. **Sends no email**: tokens come from the admin API, and the test user is deleted afterwards |

Not covered automatically: delivery of real emails (depends on Supabase SMTP) and the browser geolocation button (needs a permission prompt). Check these manually.

## Results: Phases 3–4 (code complete)
| Check | Result |
| --- | --- |
| `vitest run` | ✅ 9 files, 93 tests. New: SQL↔TS state parity (2), task titles (4), intro message (3), AI domain (26: reply guard, merging, missing fields, transitions valid for actor `ai`, decideTurn, context budget, pricing, schema), integration status (3) |
| `eslint`, `next build` | ✅ clean. `/app/tasks/[id]` partial prerender |
| `npm run test:rls` | ✅ 15/15 (profiles + account-deletion cascade). 21 task checks **skipped**: migration not applied |
| `npm run test:e2e-auth` | ⏳ not re-run: `/app` needs the Phase 3 tables (steps updated for the new `/app`) |
| `npm run test:e2e-workspace` | ⏳ **not run**: needs the Phase 3 migration. Covers create, rule-based or AI first reply, add details, validation, emergency confirmation, cancel, list filters, other users' tasks, mobile drawer |
| Live AI calls | ⏳ **not run**: no API key. The engine's orchestration (`engine.ts`) is untested until then. Its decision logic is unit-tested |

## Known failures
None known. Phases 3–4 are unverified against the live database.

## Results: Gemini provider + live verification of Phases 3–4 (2026-11-28)
All three migrations are applied. Run against the live Supabase project and a production build (`next start`).

| Check | Result |
| --- | --- |
| `vitest run` | ✅ 11 files, 118 tests. New: redaction (11) and circuit breaker (1), Gemini schema conversion and error mapping (13), provider selection (2) |
| `eslint`, `next build` | ✅ clean |
| Client bundle scan (`.next/static`) | ✅ no API keys, key names, `@google/genai`, Google/Anthropic endpoints, or service-role references |
| `npm run test:rls` | ✅ **32/32** incl. 19 task checks: forged assistant messages, chosen initial state, direct state change, event writes/edits/deletes, invalid transitions (even for the system writer), reopening, posting on closed tasks, cross-user access, account-deletion cascade |
| `npm run test:e2e-auth` (390px) | ✅ 15/15. Sign-out now opens the mobile menu (Phase 3 layout) |
| `npm run test:e2e-workspace` 390px and 1280px | ✅ 12/12 each. Mode: AI configured but unavailable → honest fallback. Includes new checks that the sidebar updates after create and cancel |
| Live Gemini call | ❌ **HTTP 403 from Google**: "The Gemini API free tier is not available for this project." The adapter mapped it to a setup error, the engine paused AI and posted the "assistant isn't available" notice, and the task got the rule-based reply |

### Bugs found and fixed in this round
- Sidebar stayed stale after creating or cancelling a task (layout reused after the action's redirect). Fixed with `revalidatePath("/app", "layout")` and covered by e2e.
- The UI said "its AI assistant asks for any missing details" while the provider was failing. Availability now excludes a provider paused after a setup error.
- The Gemini error classifier missed subclassed SDK errors (inherited `name`). It now checks the class name too.
- e2e tests assumed the Phase 2 header (sign-out) and non-streamed sidebars. Updated for the Phase 3 layout.

### Not verified
- A successful live AI reply (blocked by the Gemini project eligibility).
- The sign-in journey at desktop width (the script is fixed at 390px).

## Results: Phase 5 (verified live, 2026-11-28)
| Check | Result |
| --- | --- |
| `vitest run` | ✅ 12 files, 147 tests. New `plans.test.ts` (29): template coverage, sequential positions, no done step without capability, approval for every high-risk step, approval before book/send/arrange, brief content, details-form validation, merge/clear semantics, quick-read seeding |
| `eslint`, `next build` | ✅ clean |
| `npm run test:rls` | ✅ **41/41** on the live project, incl. 9 plan checks (system-only writes, one active plan, owner consistency, no "done" without capability, high risk needs approval, users can't change step status, cross-user isolation) |
| `npm run test:e2e-workspace` | ✅ **17/17** at 390px and 1280px: form prefill (Pune, ₹40,000, 3), budget validation, plan with honest labels, brief (not sent), plan v2 on edit, removing a required detail refused, then the earlier Phase 3 steps |
| `npm run test:e2e-auth` | ✅ 15/15 (390px) |

## Results: Phase 6 (verified live, 2026-11-28)
| Check | Result |
| --- | --- |
| `vitest run` | ✅ 13 files, 174 tests. New `execution.test.ts` (27, incl. `PLAN_SUPERSEDED`): gate refusals (closed, not ready, not pending, deps, capability, tool, rate limit), approval coverage (missing, pending, consumed, declined, expired, other task, other action, amount too high), forward-only approval lifecycle, tool registry consistency (capability available ⇔ implemented) |
| `eslint`, `next build` | ✅ clean |
| `npm run test:rls` | ✅ **54/54**, incl. 14 approval/audit checks (users can't create or decide approvals, start pending, immutable scope, no consume from pending, decided_at, no reuse, **expired can't be approved (DB)**, cross-user isolation, `tool_runs` append-only and private) and an account-deletion cascade with step-linked approvals and runs |
| `npm run test:e2e-workspace` | ✅ **22/22 at 390px on a cold server**, 21/21 at 1280px: **sign-in with JavaScript disabled**, SwaDe's steps audited in `tool_runs`, approval explanation, decline → plan, high-risk confirm + approve → `APPROVED`, the engine refuses the unavailable action with `CAPABILITY_UNAVAILABLE` (audited), cleanup reports cascade failures |
| `npm run test:e2e-auth` | ✅ 15/15 (390px) |
| Server log | ✅ 0 "unstable value `Date.now()`" prerender errors (was ~20 per run) |

## Results: Phase 7 multi-category (code complete, 2026-11-28)
| Check | Result |
| --- | --- |
| `vitest run` | ✅ 15 files, 203 tests. New `catalog.test.ts` (7: **code ↔ SQL catalog parity**, 12 active pilot categories, seeded field configs valid, field validation and description). Provider tests (16: matching, comparison incl. provider-stated hours/years/languages/specialities, multi-category input, profile validation). Directory tools (6 incl. not-offered and no-category gaps). Brief with category detail lines |
| `eslint`, `next build` | ✅ clean |
| `npm run test:rls` | ⏳ Directory + catalog + demand checks written (listed-only, no contact columns, consent required, `verified` refused, unique phone, events server-only, 12 active categories, users can't change the catalog, FK to real categories, specialities only for listed providers, demand server-written / one per task / owner-matched / owner-readable). **Skip** until the migration is applied |
| `npm run test:e2e-providers` | ⏳ Plumbing discovery, honest comparison, no contact leak, audit rows, uncovered area, `/ops` 404, staff source + consent, list, search again, self-registration pending; **multi-category:** electrician gap → "Ask SwaDe to find providers" → demand → staff demand view → staff onboard electrician with speciality and provider-stated hours → found; AC fields validated (units 50 rejected) and saved (v2 plan); admin adds an area. **Not run**: needs the migration |

## Results: Phase 7 live nearby discovery (code complete, 2026-11-28)
| Check | Result |
| --- | --- |
| `vitest run` (PowerShell) | ✅ 16 files, 224 tests. New: `nearby.test.ts` (rounding, radius steps, ranking not proximity-only, honest availability incl. expired, distance labels), proximity search mode (3), provider base location / radius / scheduling validation (4), maps integration status |
| `eslint`, `tsc`, `next build` | ✅ clean |
| `npm run test:rls` | ⏳ Proximity checks written: customers can't read provider base coordinates; both-or-neither coordinates; RPC returns listed only, rounded distance and ~1 km position, no contact columns, respects the provider's service radius; anon can't execute; availability needs who confirmed, ≤ 8 h, live shows as available now, expired never does, customers can't change it, unlisting clears it; task location owner-only, both-or-neither, deleted on close. **Skip** until the migration is applied |
| `npm run test:e2e-providers` | ⏳ New steps: device location with granted permission (CDP geolocation override) → "About 1.1 km away", stored rounded to 3 decimals; Leaflet map with markers and no exact provider coordinates in the HTML; "Available now until …" after a provider confirmation, gone after expiry without re-searching; staff phone-confirmed availability + event; pest control none nearby → "Search wider (up to 50 km)" → 50 km → request option; denied permission → honest message → area fallback. **Not run**: needs the migration |

Note: on Windows, run vitest from PowerShell (or a shell whose cwd uses the `C:` drive letter). From Git Bash (`/c/...`) vitest loads modules under two drive-letter spellings and every suite fails with "Cannot read properties of undefined (reading 'config')".

## Results: Phase 7 verified live (2026-11-28, migration `20261128230000` applied)
| Check | Result |
| --- | --- |
| `npm run check` | ✅ typecheck, lint, 227 unit tests (16 files) |
| `next build` | ✅ |
| `npm run test:rls` | ✅ 94/94 after `20261129100000` was applied (before it, the account-deletion check reproduced the bug) |
| `npm run test:e2e-providers` | ✅ 23/23 at 390px and 23/23 at 1280px (incl. all nearby-discovery steps) |
| `npm run test:e2e-workspace` | ✅ at 390px and 1280px (rule-based fallback mode: Gemini project still not eligible) |
| `npm run test:e2e-auth` | ✅ |

### Bugs found and fixed in this round
- Service select reset to Plumbing after a validation error (React form reset vs controlled select) → wrong category saved.
- Withdrawn "available now" still shown from the stored result → live overlay on page load.
- Accounts that authored provider events couldn't be deleted → follow-up migration.
- Five test-script bugs (see CHANGELOG).

Leftovers of interrupted runs: `node --env-file=.env.local scripts/cleanup-test-data.mjs` (dry run) / `--delete`.

## Results: Phase 8 quotations (code complete, 2026-11-28)
| Check | Result |
| --- | --- |
| `npm run check` | ✅ 240 unit tests (17 files). New `quotes.test.ts` (13: shortlist, rupees, quote validation, staff source note, IST validity, honest statuses, expiry, summary, comparison sorting/labels); dispatch tool tests |
| `next build` | ✅ |
| `npm run test:rls` | ✅ 94/94 existing; Phase 8 block **skips** until the migration: approval required / must name the provider, inbox never queued, users can't write, customer + addressed provider read, provider can't see the customer id, staff notes hidden, brief immutable, fixed price needs amount, staff source note required, quotes immutable, forward-only status, expired requests unanswerable, close cancels open requests, anon none |
| `npm run test:e2e-providers` / `test:e2e-workspace` | ✅ at 390px (workspace waits raised to 60 s for planning, see X.12) |
| `npm run test:e2e-quotes` | ⏳ written, needs the migration: shortlist → approval scope (nothing sent before approval) → approve → inbox + assisted rows, audit row, `WAITING_FOR_PROVIDER` → provider inbox without customer identity → quote validation → customer sees quote + "waiting on 1" → staff contacted + quote with source note → two quotes sorted, sources labelled, no phone/note leak, collect step done → no second answer → customers can't use inbox/dispatch |

## Results: Phase 8 verification + ask more providers (2026-11-28)
All runs used a fresh production build (`next build` + `next start -p 3100`) against Supabase project `hhlsidbenfiqmhekmzgb`, with all 10 migrations applied.

| Check | Result |
| --- | --- |
| `npm run check` | ✅ typecheck, lint, **248** unit tests (17 files). New: `askMoreStatus` (none sent / still open / after declines, quotes, timeouts / cap), `latestDue`, summary wording only when possible, customer-only `→ PLANNED` guard, SQL parity for the 15-provider cap |
| `next build` | ✅ |
| `npm run test:rls` | ✅ **121/121** (117 before `20261129150000`; +4: no provider asked twice for one task, a task can return to its plan after requests went out, 15 allowed, 16th refused) |
| `npm run test:e2e-quotes` | ✅ **11/11 at 390px and 1280px**, including round two: after every reply, "Ask more providers" → `PLANNED`, plan version +1, user-actor event, earlier quotes still shown, already-asked providers not offered → a new approval naming only the new provider (nothing sent before approval) → third request queued with its own approval → `WAITING_FOR_PROVIDER`, no "ask more" while a reply is pending |
| `npm run test:e2e-providers` | ✅ 23/23 at 390px and 1280px |
| `npm run test:e2e-workspace` | ✅ at 390px and 1280px |

### Flakiness observed (environment, not code)
- Several runs failed partway with `fetch failed` / empty Supabase error codes and pages that never finished loading. The cause was an intermittent network outage between this machine and Supabase (cleanup calls failed too). Re-runs passed once connectivity returned. Failed runs left labelled fixtures, which were removed with `scripts/cleanup-test-data.mjs` (0 left at the end).
- Timing-sensitive steps: task creation + planning measured at **~37 s** (12 s to `PLANNED`, then sequential auto steps; backlog X.12), and "Search again" at ~17 s against a 30 s wait. The task-creation wait was raised from 45 s to 90 s; no assertion changed. X.12 remains the real fix.

### Windows: run Vitest from `C:\`, not `c:\`
With a lowercase drive letter as the working directory (as some VS Code terminals and Git Bash produce), every test file fails at `describe` with `TypeError: Cannot read properties of undefined (reading 'config')`, because Node loads two copies of Vitest. Run `npm run check` from a `C:\...` path (PowerShell `Set-Location 'C:\Users\...'`). Code and tests are unaffected.

## Results: Phase 9 booking (2026-11-29, migration `20261129170000` applied)
| Check | Result |
| --- | --- |
| `npm run check` | ✅ typecheck, lint, **262** unit tests (18 files). New `bookings.test.ts` (14: India-time input, visit-time limits, phone/address validation, final price, honest statuses incl. expiry and who cancelled, price wording, approval summary states payment + sharing and stays ≤ 500 chars, booking transitions and completion guard); booking tool tests (exact approved quote, no contact details in the step result) |
| `next build` | ✅ |
| `npm run test:rls` | ✅ **139/139**: no booking without an approved approval; contact details and amount must match the approval; one active booking per task; users can't write; customer + booked provider read, others don't; contact columns and customer id not readable; contact via `booking_contact()` only after confirming and only for that provider; forward-only status; confirmed needs a time; reschedule only while active and in the future; contact immutable; closing the task cancels the booking and erases contact details; anon none |
| `npm run test:e2e-bookings` | ✅ **9/9 at 390px and 1280px** on the final Phase 9 build (after the fixes below). Earlier partial run: Clean run at 390px: steps 1–3 ✅ (both providers quote; choosing a quote shows the high-risk approval with the exact phone/address and "pay directly", nothing booked before approval; approving creates the request through the audited executor, the provider sees the job without the customer's name/phone/address). Steps 4–9 (decline, customer cancel, confirm with time, reschedule, start/done, completion + erasure) **not yet passed** |

### Why steps 4–9 haven't passed yet
- One real test bug, fixed: after a provider action the page refreshes and the form holding the success message unmounts, so the test now waits for the card's new status (the lasting feedback) instead of the transient message.
- Then repeated network outages between this machine and Supabase: `fetch failed`, queries up to 27 s (p95 9.8 s at worst; even google.com ~1 s), sign-in and task-creation timeouts. Fixtures from interrupted runs were removed with `scripts/cleanup-test-data.mjs` (0 left).
- Also found and fixed during setup: one account can own only one business (`providers_owner_unique`), so the journey uses two provider accounts.

### Phase 9 verified (2026-11-29, final build)
| Journey | 390px | 1280px |
| --- | --- | --- |
| `test:e2e-bookings` | ✅ 9/9 | ✅ 9/9 |
| `test:e2e-quotes` | ✅ 11/11 | ✅ 11/11 |
| `test:e2e-providers` | ✅ 23/23 | ✅ 23/23 |
| `test:e2e-workspace` | ✅ | ✅ |

Found by these runs and fixed: quotation-only / errand / event plans showed "Track" and "Confirm it's done" as Ready (now `availabilityFor()`: only in plans that can book); the track step started before the provider confirmed; booking panel spacing and price wording. Runs that failed on network outages (`fetch failed`, multi-second queries, page loads over 15 s) were re-run once the connection was stable; leftovers were removed with `scripts/cleanup-test-data.mjs` (0 left).

## Results: Phase 10 issues (2026-11-29, migration `20261129210000` applied)
| Check | Result |
| --- | --- |
| `npm run check` | ✅ typecheck, lint, **281** unit tests (19 files). New `issues.test.ts` (18): categories per side, default severity, SLA times, overdue rule, 14-day window, status machine incl. SQL parity, outcomes never mention refunds/compensation/penalties, report and resolution validation, magic-byte upload checks (SVG/HTML/PDF/GIF refused), size limits |
| `next build` | ✅ (new routes `/app/issues/new`, `/app/issues/[id]`, `/ops/issues`, `/ops/issues/[id]`) |
| `npm run test:rls` | ✅ **171/171** (+23): no direct inserts; customer must own the task; only the owner reports as customer; provider reports need a booking; issues start open; customer + provider read, anon doesn't; hidden ids; internal notes staff-only (write and read); public events only; messages/events append-only; resolve needs outcome + note; report immutable; no return to open; closed frozen; evidence storage, shared vs team-only rows, no storage paths for users; bucket private (no user/anon download or signing); server-generated paths only; task deletion cascades |
| `npm run test:e2e-issues` | ✅ **10/10 at 390px and 1280px**: report with photo (phone number removed, 8 h SLA for high); team + provider notified, no customer identity to the provider; duplicate report redirected; provider sees report + photo without the customer's identity and replies; unrelated customer refused (issue and ops queue); operator queue, assign, internal note hidden from parties, message both parties, SLA met; awaiting provider → provider reply returns it to review; escalation alerts admins, operator refused to resolve, admin resolves (explanation required) and closes; customer sees outcome, closed timeline, no refund promise; audit trail names every staff action; provider reports pricing (different categories) and withdraws |
| Regression on the Phase 10 build | ✅ bookings 9/9, workspace 22/22, providers 23/23, quotes 11/11 (390px) |

Fixed during verification: the ops header overflowed at 390px (now scrolls); the e2e SLA check compared server and DB clocks exactly (now ±10 s); the CDP driver's page-load wait was raised to 45 s (Supabase latency spikes made 15 s page loads flaky; no assertion changed).

## Results: Phase 11 provider portal (2026-11-29)
| Check | Result |
| --- | --- |
| `npm run check` | ✅ 291 unit tests (20 files); new `portal.test.ts` (10): profile diff, review rule, pause/resume incl. team decisions and forged events, review outstanding, schema refuses name/phone/consent and needs a service, an area and a valid pin |
| `npm run test:rls` | ✅ 173/173 (+2: providers can't update their own row or forge history events) |
| `npm run test:e2e-portal` | ✅ 8/8 at 390px and 1280px: dashboard status + real count; join redirect; name/phone read-only, invalid edit refused; edit with a new service flagged and staff notified, name/phone unchanged; staff see changed fields and record the review; pause (availability cleared) + resume; team unlisting can't be undone; a non-provider sees no provider data |
| Regression | ✅ providers, bookings, issues (390px) |

Performance pass: workspace 22/22, providers 23/23, bookings 9/9 on the optimised build.

## Phase 11 regression verification (2026-11-29)
Final build (after the fixes below), with `SWADE_TIMING=1` failure logging and `scripts/diag/net-monitor.mjs` running alongside:

| Journey | 390px | 1280px |
| --- | --- | --- |
| `test:e2e-providers` | ✅ 23/23 | ✅ 23/23 |
| `test:e2e-portal` | ✅ 8/8 | ✅ 8/8 |
| `test:e2e-issues` | ✅ 10/10 | ✅ 10/10 (earlier run, same code paths) |
| `test:e2e-bookings` | ✅ 9/9 | ✅ 9/9 |
| `test:e2e-quotes` | ✅ 11/11 | — |
| `test:e2e-workspace` | ✅ 22/22 | — |

`npm run check` 291/291, `npm run test:rls` 173/173, typecheck, lint, build ✅. Every journey left **0** test providers and **0** test accounts (checked after each run).

### Failures investigated (first verification round)
| Failure | Cause | Evidence | Action |
| --- | --- | --- | --- |
| providers @1280: registration "Under review" timeout + 1 leftover provider | Latency spike: three consecutive server requests took 8.7 / 8.7 / 9.5 s; the action still completed and the dashboard rendered. The leftover was a **test bug** (id recorded only after the wait) | Server request log | Cleanup by owner; waits 60 s; explicit redirect in the action |
| providers @1280: "Search again" timeout | Same latency window; step needs ~17 s normally | Server request log | Wait 60 s |
| portal @1280: sign-in timeout | **Infrastructure**: `POST /auth/v1/token` failed `UND_ERR_CONNECT_TIMEOUT` after 10.6 s | Server log + monitor (connect timeouts 13:23–13:26 UTC) | Re-run passed |
| issues @390: sign-in + reply timeouts | **Infrastructure**: auth token and storage URL signing `UND_ERR_CONNECT_TIMEOUT` (10.6–10.7 s) | Server log + monitor (slow DNS 3–5 s, `ECONNRESET`, 13:37–13:41 UTC) | Re-run passed |

**Connectivity diagnosis:** DNS is served by `10.227.228.106` (a local router/hotspot). Between failures DNS resolves in ~1 ms and HTTPS in ~80 ms, but in bursts the monitor sees 3–5 s DNS lookups, connect timeouts and connection resets, and the server sees the same connect timeouts. Supabase itself responded normally (no 5xx, no auth/config errors), and the same requests succeed on retry. Conclusion: an **external connectivity** problem on this machine's network, not Supabase configuration, environment variables or the test runner. No `ENOTFOUND` was captured in this window (failures were connect timeouts/resets); earlier `fetch failed` errors are consistent with the same bursts.

## Results: Phase 12 + all-India discovery (2026-12-01)
- `npm run check`: 316/316 unit tests, typecheck, lint ✅. Production build ✅.
- `npm run test:api` (live): all checks pass, including auth, idempotent retries, confirmation replay/stale/hijack protection, and a Baner, Pune request placed on the map with a test provider found by distance.
- Android: 44 unit tests, lint 0 errors (3 library warnings), 4 Compose UI tests on a physical phone (Realme RMX3998, Android 16) passing on 3 consecutive runs (one earlier failure happened with the screen off).
- E2E (390 + 1280 px): providers 23/23, quotes 11/11, bookings 9/9; auth, workspace, issues, portal all passing (run on the build just before the final area-first lookup fix, which only affects discovery).
- Failures found and fixed this round: "Amrutdham" alone resolved to an apartment block near Kalyan on OpenStreetMap (real bug, fixed: listed areas first, then the saved city for bare names); provider tests updated for the new by-distance wording and the no-longer-pre-ticked area checkbox.
- Not verified: the wake word (not configured), the full spoken journey on the phone (needs the founder), and signup email delivery (SMTP failing).
