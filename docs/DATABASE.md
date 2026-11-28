# Database

_No migrations exist yet. Schema work starts in Phase 2. This file holds the planned design and becomes the source of truth as migrations land._

## Conventions
- Postgres via Supabase. Migrations in `supabase/migrations/<timestamp>_<name>.sql`, applied with the Supabase CLI. No manual changes without a migration.
- `id uuid primary key default gen_random_uuid()`, `created_at` / `updated_at timestamptz` (trigger-maintained).
- Money in **minor units** (`bigint` paise) plus a `currency` column (`'INR'`).
- Enums as Postgres enums mirroring TypeScript constants (`TASK_STATES`, `ACTION_KINDS`).
- RLS **enabled on every table**. The default is deny, and policies are written per table.
- Soft delete (`deleted_at`) only where history matters (tasks, providers). User deletion cascades or anonymises per the retention policy.

## Phase 2 tables

| Table | Key columns | RLS |
| --- | --- | --- |
| `profiles` | `id` (= auth.users.id), `full_name`, `phone`, `preferred_language`, `role` (`customer`/`operator`/`admin`/`provider`), `onboarded_at` | User reads and updates own row. `role` is not user-updatable (column privilege / trigger) |
| `user_preferences` | `user_id`, `location_label`, `city`, `lat/lng` (optional, consented), `allow_medium_risk_without_prompt`, `memory_enabled` | Owner only |

## Planned (later phases)
- **Phases 3–5**: `conversations`, `messages`, `tasks` (state enum, intent, category, location, budget_minor, preferred window, execution_mode), `task_events` (append-only), `task_plans`, `task_steps`, `task_attachments` (Storage bucket, private).
- **Phase 6**: `task_approvals` (mirrors `ApprovalRecord`), `tool_runs` (audit of every tool execution), `ai_usage`.
- **Phases 7–9**: `providers`, `provider_services`, `provider_areas`, `provider_sources` (attribution), `quotations`, `quotation_items`, `bookings`, `booking_events`.
- **Phases 10–11**: `operator_assignments`, `operator_notes`, `provider_documents` (private bucket), `provider_verifications`.
- **Phases 12–14**: `payments`, `refunds`, `commissions`, `subscriptions`, `notifications`, `notification_preferences`, `reviews`, `disputes`.
- **Cross-cutting**: `audit_logs` (append-only, operator/admin actions), `integrations`, `analytics_events`.

Tables are added only when their phase needs them.
