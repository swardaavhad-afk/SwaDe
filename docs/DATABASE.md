# Database

## Migrations
| File | Contents | Applied to `hhlsidbenfiqmhekmzgb` |
| --- | --- | --- |
| `20261128120000_profiles_and_preferences.sql` | enums `user_role`, `preferred_language`. Tables `profiles`, `user_preferences`. `set_updated_at` and `handle_new_user` triggers. RLS policies. Column grants | ✅ 2026-11-28 (SQL Editor) |
| `20261128150000_tasks_and_messages.sql` | enums `task_state`, `message_role`, `task_actor`. Tables `task_state_transitions` (seeded), `tasks`, `task_messages`, `task_events`. Triggers: insert forces `CREATED`, transition enforcement + `closed_at`, message owner/closed check, events append-only (updates). RLS + grants | ✅ 2026-11-28 |
| `20261128170000_ai_engine.sql` | `tasks.requirements`, `tasks.requirements_complete`, table `ai_usage` (server-only) | ✅ 2026-11-28 |
| `20261128190000_task_plans.sql` | enums `plan_status`, `execution_mode`, `step_availability`, `step_status`. Tables `task_plans`, `task_steps`. One-active-plan index, owner-consistency triggers, capability/approval CHECK constraints, RLS (owner read) | ✅ 2026-11-28 |
| `20261128210000_execution_and_approvals.sql` | Transition `AWAITING_APPROVAL → PLANNED`. Enum `approval_status`. Tables `task_approvals` (guard trigger: start pending, immutable scope, forward-only status, no approval after expiry, decided_at/consumed_at; one pending per step) and `tool_runs` (append-only). RLS owner read | ✅ 2026-11-28 |

**How to apply:** Supabase Dashboard → SQL Editor → paste the file → Run. (Or, once the Supabase CLI is linked: `npx supabase db push`.)
Applied migrations are never edited. Changes go in a new file.

## Conventions
- Postgres via Supabase. Migrations in `supabase/migrations/<timestamp>_<name>.sql`, applied with the Supabase CLI. No manual changes without a migration.
- `id uuid primary key default gen_random_uuid()`, `created_at` / `updated_at timestamptz` (trigger-maintained).
- Money in **minor units** (`bigint` paise) plus a `currency` column (`'INR'`).
- Enums as Postgres enums mirroring TypeScript constants (`TASK_STATES`, `ACTION_KINDS`).
- RLS **enabled on every table**. The default is deny, and policies are written per table.
- Soft delete (`deleted_at`) only where history matters (tasks, providers). User deletion cascades or anonymises per the retention policy.

## Phase 2 tables (implemented)

| Table | Key columns | RLS |
| --- | --- | --- |
| `profiles` | `id` (= auth.users.id, cascade), `full_name` (1–120), `phone` (E.164 check), `preferred_language`, `role` (default `customer`), `onboarded_at` | Owner select and update only. Column grant limits updates to `full_name, phone, preferred_language, onboarded_at`, so `role` can't be self-assigned. No insert or delete for users |
| `user_preferences` | `user_id` (cascade), `location_label`, `city`, `latitude/longitude` (CHECK: only with `location_consented_at`), `allow_medium_risk_without_prompt`, `memory_enabled` | Owner select and update only. Column-level update grant |

Rows for both tables are created by the `on_auth_user_created` trigger (`security definer`, empty `search_path`). Checked by `npm run test:rls` (13 checks).

## Phase 6 tables
| Table | Purpose | RLS / grants |
| --- | --- | --- |
| `task_approvals` | What the user is asked to approve: action, risk, summary (verbatim), details, amount (paise), expiry, status, decided/consumed time | Owner select. No user writes. Decisions go through a server action, then the system writer, re-checked by the trigger |
| `tool_runs` | Audit of every execution attempt: tool, action, approval used, outcome, refusal reason, duration | Owner select. No user writes. Append-only for everyone |

## Phase 5 tables
| Table | Purpose | RLS / grants |
| --- | --- | --- |
| `task_plans` | Versioned plan per task: template id, status `active`/`superseded`, requirements snapshot. Unique `(task_id, version)`. At most one active plan per task | Owner select. No user writes |
| `task_steps` | Ordered steps: kind, title, description, action_kind, risk, requires_approval, execution_mode, availability, status, depends_on, result (e.g. the brief). CHECK: `done`/`in_progress` only if `available`. CHECK: `risk = high` ⇒ `requires_approval` | Owner select. No user writes |

## Phase 3–4 tables (applied)
| Table | Purpose | RLS / grants |
| --- | --- | --- |
| `tasks` | One per request: title, request text, `state`, intent, category, quick read, requirements, requirements_complete, closed_at | Owner select. Owner insert of `user_id, title, request_text` only. No user update or delete |
| `task_messages` | Conversation: role `user` / `assistant` / `system`, content ≤ 4000, metadata | Owner select. Owner insert with role `user` only, and not on closed tasks (trigger) |
| `task_events` | Append-only audit: type, actor, from/to state, data | Owner select. No user writes. Updates blocked for everyone (trigger) |
| `task_state_transitions` | Allowed (from, to) pairs. A unit test keeps them identical to `TRANSITIONS` | Read-only for signed-in users |
| `ai_usage` | Per-call model, tier, outcome, tokens, cost (micro-USD), latency. No prompt text | No access for anon or authenticated (server only) |

## Planned (later phases)
- **Later in 3.x**: `task_attachments` (private Storage bucket).
- **Phases 7–9**: `providers`, `provider_services`, `provider_areas`, `provider_sources` (attribution), `quotations`, `quotation_items`, `bookings`, `booking_events`.
- **Phases 10–11**: `operator_assignments`, `operator_notes`, `provider_documents` (private bucket), `provider_verifications`.
- **Phases 12–14**: `payments`, `refunds`, `commissions`, `subscriptions`, `notifications`, `notification_preferences`, `reviews`, `disputes`.
- **Cross-cutting**: `audit_logs` (append-only, operator/admin actions), `integrations`, `analytics_events`.

Tables are added only when their phase needs them.
