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
| 6 | Execution engine | ✅ | Tool registry, schema validation, approval system, execution log, modes (direct/assisted/guided/unsupported) |
| 7 | Discovery | ✅ verified live (multi-category pilot, Amrutdham, Nashik, live nearby discovery) | Provider schema, search with source attribution, comparison, one category in one area |
| 8 | Quotations | ✅ verified live 2026-11-28 (incl. "ask more providers") | Request brief, matching, sending with consent, recording responses, normalised comparison |
| 9 | Booking | ✅ verified live 2026-11-29 | Booking lifecycle with provider confirmation, modification and cancellation (with approval) |
| 10 | Human operations | ✅ verified live 2026-11-29 (issues, disputes, escalation, audit, evidence) | Ops queue, assignment, notes, escalation, audited operator actions, role checks |
| 11 | Provider portal | ✅ verified live 2026-11-29 (dashboard, profile self-edit, review flag, pause/resume) | Provider onboarding, profile, services, availability, quotes, bookings |
| 12 | Payments and revenue | ⏳ | Razorpay sandbox, transactions, refunds, commission logic, subscription model |
| 13 | Notifications | 🧪 in-app part pulled forward and verified live 2026-11-29. Email, live badge (Realtime) and push later | In-app (Supabase Realtime), email, push. SMS/WhatsApp abstraction only |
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

## Phase 6 (implemented)
- `task_approvals`: scope (task, step, action, risk, summary, amount, expiry) immutable after creation. Status forward-only (`pending → approved|declined|expired|revoked`, `approved → consumed|expired|revoked`). An expired request can't be approved (DB check). One pending request per step.
- `tool_runs`: append-only audit of every execution attempt (success, failed, refused + reason).
- Tool registry (`src/domain/execution/tools.ts`): internal tools implemented (record requirements, prepare brief, safeguard check). External tools are declared but not implemented, and refuse. Test: capability available ⇔ tool implemented.
- Execution gate (`checkExecution`) + executor (`src/server/execution/executor.ts`): task state, dependencies, capability, tool, approval coverage (scope/expiry/amount/unused), rate limit (60/h). Atomic step claim. Consumes the approval. Audits every attempt.
- Plans now start all steps pending. The executor runs SwaDe's own steps right after planning.
- Approvals service: requests only for actions SwaDe can actually perform. Approve/decline as an explicit user action (high risk also needs "I understand"). Approve → `APPROVED`, then the engine attempts the action. Decline/expiry → back to `PLANNED`. New transition `AWAITING_APPROVAL → PLANNED`.
- Details can't be edited while an approval is pending or the task is under way.

## Phase 7 (implemented, revised to multi-category)
- Pilot area Amrutdham, Nashik. 12 active catalog categories plus specialities and category-specific request fields, all in the database.
- Directory with consent-first records, provider-stated profile, private contact details, listing/verification statuses, events.
- Entry: staff onboarding and self-registration, validated against the live catalog. Admin catalog and areas management at `/ops/catalog`.
- Category-independent search and comparison (audited), honest gaps, demand capture and the staff demand view (provider acquisition).

## Phase 8 detail (built; choosing a quote moves to Phase 9)
1. The user selects providers from the comparison (shortlist) → approval request "Send your brief to N providers" (`send_quotation_request`, medium risk) now that a real path exists.
2. Sending channel: **assisted** (a SwaDe team member contacts the providers and records it). Needs an ops queue (Phase 10-lite: `ops_tasks`, assignment, notes) or an approved WhatsApp/SMS integration. Pick assisted first (no paid API).
3. `quotations` + `quotation_items`: recorded by staff or submitted by providers, normalised for comparison (cost, scope, materials, timing, exclusions, warranty, validity).
4. User chooses a quote → approval (`contractual_commitment`) → hand over to booking (Phase 9).

## Sequencing notes
- Phase 7 needs a lawful provider data source. Plan: start with providers who onboard themselves (Phase 11 lite) plus operator-entered providers with recorded sources. A Places API is optional and paid, so it's evaluated later.
- Assisted (human) execution is the default for bookings and quotes until real provider integrations exist.
