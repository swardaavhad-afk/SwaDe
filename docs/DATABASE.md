# Database

## Migrations
| File | Contents | Applied to `hhlsidbenfiqmhekmzgb` |
| --- | --- | --- |
| `20261128120000_profiles_and_preferences.sql` | enums `user_role`, `preferred_language`. Tables `profiles`, `user_preferences`. `set_updated_at` and `handle_new_user` triggers. RLS policies. Column grants | ✅ 2026-11-28 (SQL Editor) |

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

## Planned (later phases)
- **Phases 3–5**: `conversations`, `messages`, `tasks` (state enum, intent, category, location, budget_minor, preferred window, execution_mode), `task_events` (append-only), `task_plans`, `task_steps`, `task_attachments` (Storage bucket, private).
- **Phase 6**: `task_approvals` (mirrors `ApprovalRecord`), `tool_runs` (audit of every tool execution), `ai_usage`.
- **Phases 7–9**: `providers`, `provider_services`, `provider_areas`, `provider_sources` (attribution), `quotations`, `quotation_items`, `bookings`, `booking_events`.
- **Phases 10–11**: `operator_assignments`, `operator_notes`, `provider_documents` (private bucket), `provider_verifications`.
- **Phases 12–14**: `payments`, `refunds`, `commissions`, `subscriptions`, `notifications`, `notification_preferences`, `reviews`, `disputes`.
- **Cross-cutting**: `audit_logs` (append-only, operator/admin actions), `integrations`, `analytics_events`.

Tables are added only when their phase needs them.
