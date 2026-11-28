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

## Phase 3: Customer workspace (code complete)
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
