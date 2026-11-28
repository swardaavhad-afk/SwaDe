# Task backlog

Priority: P0 (blocks next phase) · P1 (this phase) · P2 (soon) · P3 (later).

## Phase 2: Authentication (in verification)
| # | Task | Pri | Depends on | Status |
| --- | --- | --- | --- | --- |
| 2.1 | Supabase project created, URL in `.env.local` | P0 | founder | Done |
| 2.1b | Founder: anon key + service-role key in `.env.local`, run migration SQL, set Site URL and redirect URL | P0 | founder | **Blocked (founder)** |
| 2.2 | Supabase clients + `src/proxy.ts` session refresh | P0 | — | Done |
| 2.3 | Migration: `profiles`, `user_preferences`, trigger, RLS, column grants | P0 | — | Done (not applied) |
| 2.4 | `/signup`, `/signin` (password + magic link), `/auth/callback`, sign-out | P0 | — | Done (unverified live) |
| 2.5 | `/onboarding` + `/app/settings` (shared profile form) | P1 | — | Done (unverified live) |
| 2.6 | DAL + protected `/app` layout | P0 | — | Done |
| 2.7 | `/start` → sign-up → draft shown on `/app` (becomes a task in Phases 3–5) | P1 | — | Done |
| 2.8 | RLS integration test `npm run test:rls` | P1 | 2.1b | Written, not run |
| 2.9 | Manual auth journey verification + fixes | P0 | 2.1b | Todo |
| 2.10 | Self-service account deletion (server job with service role, plus confirmation) | P2 | 2.9 | Todo |
| 2.11 | Custom SMTP (Resend free) before real users | P1 | domain | Todo |
| 2.12 | Google sign-in (only if founder configures OAuth) | P3 | founder | Todo |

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
