# Testing

## Strategy
| Layer | Tool | Scope |
| --- | --- | --- |
| Unit | Vitest (`src/**/*.test.ts`) | Pure domain logic: state machine, risk/approvals, intents, schemas, pricing/commission (later) |
| Integration | Vitest + local Supabase (Phase 2+) | RLS, DB operations, server actions |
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

## Known failures
None.
