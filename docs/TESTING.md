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

## Known failures
None.
