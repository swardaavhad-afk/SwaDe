# Implementation plan

Phases run sequentially. Each one is implemented, tested and documented before the next starts.
Status: ✅ done · 🔜 next · ⏳ later.

| # | Phase | Status | Exit criteria |
| --- | --- | --- | --- |
| 0 | Inspection and architecture | ✅ | Repo initialised, docs, domain core with tests |
| 1 | Design system and public website | ✅ | All public pages, working composer → `/start`, responsive, build clean |
| 2 | Authentication | 🔜 | Sign-up/in/out, onboarding, profiles + prefs with RLS, protected `/app`, draft → first task |
| 3 | Customer workspace | ⏳ | `/app` shell: sidebar, new task, conversation, task lists, settings, persisted conversations |
| 4 | AI conversation engine | ⏳ | Provider abstraction, intent + structured extraction, clarification, usage logging, model routing |
| 5 | Task engine | ⏳ | `tasks`, `task_events`, `task_plans`, `task_steps`. Transitions only via the state machine, timeline UI |
| 6 | Execution engine | ⏳ | Tool registry, schema validation, approval system, execution log, modes (direct/assisted/guided/unsupported) |
| 7 | Discovery | ⏳ | Provider schema, search with source attribution, comparison, one category in one area |
| 8 | Quotations | ⏳ | Request brief, matching, sending with consent, recording responses, normalised comparison |
| 9 | Booking | ⏳ | Booking lifecycle with provider confirmation, modification and cancellation (with approval) |
| 10 | Human operations | ⏳ | Ops queue, assignment, notes, escalation, audited operator actions, role checks |
| 11 | Provider portal | ⏳ | Provider onboarding, profile, services, availability, quotes, bookings |
| 12 | Payments and revenue | ⏳ | Razorpay sandbox, transactions, refunds, commission logic, subscription model |
| 13 | Notifications | ⏳ | In-app (Supabase Realtime), email, push. SMS/WhatsApp abstraction only |
| 14 | Feedback and trust | ⏳ | Verified reviews, moderation, provider verification workflow, disputes |
| 15 | Admin platform | ⏳ | Admin dashboard with server-side role enforcement |
| 16 | Analytics | ⏳ | Event pipeline, funnels, AI cost, operational metrics |
| 17 | Security audit | ⏳ | RLS review, CSP, rate limits, upload hardening, AI injection tests |
| 18 | QA and deployment | ⏳ | E2E journeys 1–5, performance, Vercel + Supabase production setup |

## Phase 2 detail (next)
1. `src/lib/supabase/{server,client}.ts` using `@supabase/ssr`. `src/proxy.ts` refreshes the session cookie (optimistic check only).
2. Migrations in `supabase/migrations/`: `profiles`, `user_preferences` (+ trigger to create a profile on sign-up), RLS policies.
3. Routes: `/signin`, `/signup` (email + password, magic-link/OTP), `/auth/callback`, `/onboarding` (name, optional phone, language, manual location or opt-in geolocation), `/app` (protected).
4. DAL: `getCurrentUser()` server-only, called inside Suspense (cacheComponents).
5. `/start`: when accounts are available, a "Continue" button goes to sign-up and then puts the draft into the new-task composer.
6. Tests: zod schemas for onboarding. Integration tests for RLS (user A can't read user B's profile) against a local Supabase.
7. Google/phone auth only if configured (hidden otherwise).

## Sequencing notes
- Phase 7 needs a lawful provider data source. Plan: start with providers who onboard themselves (Phase 11 lite) plus operator-entered providers with recorded sources. A Places API is optional and paid, so it's evaluated later.
- Assisted (human) execution is the default for bookings and quotes until real provider integrations exist.
