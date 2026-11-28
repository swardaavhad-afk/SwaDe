# Task backlog

Priority: P0 (blocks next phase) · P1 (this phase) · P2 (soon) · P3 (later).

## Phase 2: Authentication (next)
| # | Task | Pri | Depends on | Status |
| --- | --- | --- | --- | --- |
| 2.1 | Founder creates a Supabase project and adds keys to `.env.local` | P0 | founder | Blocked |
| 2.2 | `src/lib/supabase/{server,client}.ts` (@supabase/ssr), `src/proxy.ts` session refresh | P0 | 2.1 | Todo |
| 2.3 | Migrations: `profiles`, `user_preferences`, sign-up trigger, RLS | P0 | 2.1 | Todo |
| 2.4 | `/signup`, `/signin` (password + magic link/OTP), `/auth/callback`, sign-out | P0 | 2.2 | Todo |
| 2.5 | `/onboarding`: name, phone (optional), language, manual location or opt-in geolocation | P1 | 2.3 | Todo |
| 2.6 | DAL `getCurrentUser()` + protected `/app` layout (Suspense) | P0 | 2.2 | Todo |
| 2.7 | `/start` → sign-up → draft carried into the new task | P1 | 2.4 | Todo |
| 2.8 | RLS integration tests (local Supabase) | P1 | 2.3 | Todo |
| 2.9 | Flip `ACCOUNTS_IMPLEMENTED`, update docs | P1 | all | Todo |

## Carry-over / cross-cutting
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
- Phase 0: repo, docs, domain core + 30 tests.
- Phase 1: design system, public site, composer → `/start`, PWA manifest and icons, security headers.
