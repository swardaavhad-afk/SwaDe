# Implementation plan

Phases run sequentially. Each one is implemented, tested and documented before the next starts.
Status: ✅ done · 🧪 built, awaiting live verification · 🔜 next · ⏳ later.

| # | Phase | Status | Exit criteria |
| --- | --- | --- | --- |
| 0 | Inspection and architecture | ✅ | Repo initialised, docs, domain core with tests |
| 1 | Design system and public website | ✅ | All public pages, working composer → `/start`, responsive, build clean |
| 2 | Authentication | ✅ | Sign-up/in/out, onboarding, profiles + prefs with RLS, protected `/app`, draft → first task |
| 3 | Customer workspace | ✅ | `/app` shell: sidebar, new task, conversation, task lists, settings, persisted conversations |
| 4 | AI conversation engine | 🧪 verified except a live AI reply (Gemini project eligibility) | Provider abstraction, intent + structured extraction, clarification, usage logging, model routing |
| 5 | Task engine | ✅ | `tasks`, `task_events`, `task_plans`, `task_steps`. Transitions only via the state machine, timeline UI |
| 6 | Execution engine | 🔜 | Tool registry, schema validation, approval system, execution log, modes (direct/assisted/guided/unsupported) |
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

## Future epics (not scheduled)
| Epic | Status | Trigger | Detail |
| --- | --- | --- | --- |
| **SwaDe Voice & Wake Word Assistant** ("Hey SwaDe", hands-free voice on native Android; iOS investigated separately) | Recorded 2026-11-28. **Do not start** | When the AI engine is verified live, the task lifecycle, execution + approvals, at least one real end-to-end execution workflow, notifications, the security baseline, a native-ready API and a paid AI tier are all in place (P1–P8) | [docs/epics/VOICE_ASSISTANT.md](epics/VOICE_ASSISTANT.md) |

The web/PWA is the initial product. Native Android is a future expansion driven mainly by this epic.

## Phase 5 (implemented)
- `task_plans` (versioned, one active per task) and `task_steps` (mode, availability, risk, approval, status, result). The DB forbids "done" steps without an available capability, and high-risk steps without approval.
- Deterministic templates for find & book, quotations, arrange and event planning (`src/domain/plans/templates.ts`). The capability registry (`capabilities.ts`) is the only source of availability.
- Steps SwaDe really completes today: confirm requirements, the **quotation/vendor brief** (built from the user's details only), and safeguards notes for errands.
- "Add the missing details" form (server-validated). Rule-based seeding of details from the request. AI-completed details also trigger planning.
- States: `→ UNDERSTANDING → NEEDS_INFORMATION ↔ UNDERSTANDING → PLANNED`. Edits after planning create a new plan version. Removing required details after planning is refused.

## Phase 6 detail (next)
1. `task_approvals` table (mirrors `ApprovalRecord`: action, amount, expiry, status, single-use) + RLS. Users create approvals through a server action that re-checks the step and task.
2. Approval UI on plan steps that need it: a clear statement of what is approved, the cost (when known), expiry, approve or decline. Declining keeps the task open.
3. Tool registry: tools declare `ActionKind`, zod input/output, integration status, timeout. `execute()` checks the capability, approval (`approvalCovers`), task state and rate limits, then writes a `tool_runs` audit row. Only tools with real integrations are registered. None exist yet for external actions, so execution of external steps stays "not available".
4. Tests: approval validity (scope, expiry, amount, reuse), the server refusing execution without approval, RLS for approvals and tool runs, e2e approving and declining.

## Sequencing notes
- Phase 7 needs a lawful provider data source. Plan: start with providers who onboard themselves (Phase 11 lite) plus operator-entered providers with recorded sources. A Places API is optional and paid, so it's evaluated later.
- Assisted (human) execution is the default for bookings and quotes until real provider integrations exist.
