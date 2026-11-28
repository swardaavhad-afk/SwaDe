# Implementation plan

Phases run sequentially. Each one is implemented, tested and documented before the next starts.
Status: ✅ done · 🧪 built, awaiting live verification · 🔜 next · ⏳ later.

| # | Phase | Status | Exit criteria |
| --- | --- | --- | --- |
| 0 | Inspection and architecture | ✅ | Repo initialised, docs, domain core with tests |
| 1 | Design system and public website | ✅ | All public pages, working composer → `/start`, responsive, build clean |
| 2 | Authentication | ✅ | Sign-up/in/out, onboarding, profiles + prefs with RLS, protected `/app`, draft → first task |
| 3 | Customer workspace | 🧪 code complete, live verification pending | `/app` shell: sidebar, new task, conversation, task lists, settings, persisted conversations |
| 4 | AI conversation engine | 🧪 code complete, needs migration + key | Provider abstraction, intent + structured extraction, clarification, usage logging, model routing |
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

## Phase 5 detail (next after verification)
1. `task_plans` and `task_steps` tables (+ RLS, system-writer only). Steps carry `execution_mode` (direct/assisted/guided/unsupported), required permission (`ActionKind`), status and result.
2. Planner: when `requirements_complete`, build a deterministic plan per intent (find & book, quotations, arrange) from templates. AI may only fill descriptions. Transition `UNDERSTANDING → PLANNED`.
3. Task page: show the plan and step statuses. The timeline shows plan events.
4. Tests: plan templates per intent, state transitions, RLS for plans and steps, e2e (requirements complete → plan visible).
5. Because no execution tools exist yet (Phase 6–7), plan steps are honestly marked "not available yet" or "assisted (coming soon)", and no step runs.

## Sequencing notes
- Phase 7 needs a lawful provider data source. Plan: start with providers who onboard themselves (Phase 11 lite) plus operator-entered providers with recorded sources. A Places API is optional and paid, so it's evaluated later.
- Assisted (human) execution is the default for bookings and quotes until real provider integrations exist.
