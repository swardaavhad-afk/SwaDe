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