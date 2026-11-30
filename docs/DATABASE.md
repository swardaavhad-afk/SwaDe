# Database

## Migrations
| File | Contents | Applied to `hhlsidbenfiqmhekmzgb` |
| --- | --- | --- |
| `20261128120000_profiles_and_preferences.sql` | enums `user_role`, `preferred_language`. Tables `profiles`, `user_preferences`. `set_updated_at` and `handle_new_user` triggers. RLS policies. Column grants | ✅ 2026-11-28 (SQL Editor) |
| `20261128150000_tasks_and_messages.sql` | enums `task_state`, `message_role`, `task_actor`. Tables `task_state_transitions` (seeded), `tasks`, `task_messages`, `task_events`. Triggers: insert forces `CREATED`, transition enforcement + `closed_at`, message owner/closed check, events append-only (updates). RLS + grants | ✅ 2026-11-28 |
| `20261128170000_ai_engine.sql` | `tasks.requirements`, `tasks.requirements_complete`, table `ai_usage` (server-only) | ✅ 2026-11-28 |
| `20261128190000_task_plans.sql` | enums `plan_status`, `execution_mode`, `step_availability`, `step_status`. Tables `task_plans`, `task_steps`. One-active-plan index, owner-consistency triggers, capability/approval CHECK constraints, RLS (owner read) | ✅ 2026-11-28 |
| `20261128210000_execution_and_approvals.sql` | Transition `AWAITING_APPROVAL → PLANNED`. Enum `approval_status`. Tables `task_approvals` (guard trigger: start pending, immutable scope, forward-only status, no approval after expiry, decided_at/consumed_at; one pending per step) and `tool_runs` (append-only). RLS owner read | ✅ 2026-11-28 |
| `20261128230000_provider_directory.sql` | Enums `listing_status`, `verification_status`, `provider_source`, `demand_status`. Catalog `service_categories` (16 seeded, 12 active, `request_fields` jsonb) and `service_subcategories`. `service_areas` (seed: Amrutdham). `providers` (+ languages, years, hours), `provider_services` (FK category), `provider_subcategories`, `provider_areas`, `provider_events` (append-only). `tasks.category_details`. `service_demand`. RLS: catalog readable; listed providers' non-contact columns only; demand owner-readable, server-written. **Nearby discovery:** PostGIS, area centers, provider base location / service radius / scheduling / explicit availability (guard trigger), task service location (deleted on close), `search_nearby_providers()` | ✅ 2026-11-28 |
| `20261129100000_provider_events_actor_erasure.sql` | `provider_events_append_only()`: the only allowed update is `actor_user_id → null` (account deletion via `on delete set null`); everything else stays blocked. Fixes: staff/provider accounts with history events couldn't be deleted | ✅ 2026-11-28 |
| `20261129120000_quotations.sql` | Enum `quote_request_status`. `my_provider_ids()` (security definer). Tables `quote_requests` (guard trigger: approval coverage, owner match, immutable scope, forward-only status, no response after expiry) and `quotations` (immutable, must match an open request, staff source note). Trigger: closing a task cancels open requests. RLS: customer own; provider own (no customer id); column grants hide staff notes | ✅ 2026-11-28 |
| `20261129130000_cancel_requests_on_close_fix.sql` | Fixes found by `test:rls`/e2e: cancel-on-close trigger never fired (`update of closed_at` ignores columns set by BEFORE triggers); quotes blocked account/provider deletion (FK set-null vs immutability, now allowed for exactly those fields); `approval_id` FK `restrict` → `no action` so account-deletion cascades succeed | ✅ (confirmed 2026-11-28: `test:rls` "closing a task cancels its open requests" passes) |
| `20261129150000_quote_rounds.sql` | 8.8 ask more providers: transitions `WAITING_FOR_PROVIDER → PLANNED`, `OPTIONS_READY → PLANNED` (customer only, checked in `checkTransition`). Trigger `quote_requests_cap()`: at most 15 requests per task (advisory lock per task; row-level so multi-row inserts count). Keep in sync with `MAX_PROVIDERS_PER_TASK` (parity test) | ✅ 2026-11-28 (`test:rls` 121/121) |
| `20261129170000_bookings.sql` | Phase 9. Transition `CONFIRMED → OPTIONS_READY`. Enum `booking_status`. Table `bookings` (guard trigger: approval coverage incl. amount and exact contact details, matches its quote, quote valid, starts requested, forward-only status, no confirmation after expiry, immutable scope with erasures allowed, reschedule only while active and in the future; one active per task). `booking_contact()` (security definer: provider only, confirmed/in progress only). Trigger: closing a task cancels the active booking and erases contact details. RLS: customer own, provider own; column grants exclude customer id, contact details, staff notes | ✅ 2026-11-29 (`test:rls` 139/139) |
| `20261129190000_notifications.sql` | Phase 13 lite. Table `notifications` (recipient, kind, title ≤ 140, body ≤ 400, in-app link only, optional task). Guard: content immutable, `read_at` set once. RLS: recipient reads and marks read own; grants: select (no `user_id`), update (`read_at`) only; inserts server-only | ✅ 2026-11-29 (`test:rls` 148/148) |
| `20261129210000_issues.sql` | Phase 10. Enums `issue_category`, `issue_severity`, `issue_status`, `issue_outcome`. Tables `issues` (guard: customer = task owner, booking belongs to the task, reporter checks, starts open/unassigned, immutable scope with erasures, status machine, resolve/close need outcome + note, closed is frozen, first response once; one open issue per booking per side), `issue_messages` (parties/internal; internal only by staff), `issue_events` (audit, public flag), `issue_evidence` (server-generated paths, image types, ≤ 3 MB). Append-only triggers (cascade deletes allowed). `is_issue_party()`. RLS: customer/provider read their issues; parties read party messages, public events, shared evidence. Grants hide customer, reporter and assignee ids and storage paths. Private Storage bucket `issue-evidence` (no client policies) | ✅ 2026-11-29 (`test:rls` 171/171) |
| `20261129230000_api_idempotency.sql` | Phase 12. Table `api_idempotency` (user, client request key `^[A-Za-z0-9-]{8,64}$`, endpoint, pending/done, stored response; pk user+key). Server-only: RLS on with no policies, all grants revoked from anon/authenticated. Rows older than 24 h are pruned by the server | ✅ 2026-11-29 |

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

## Phase 7 tables (catalog + provider directory)
| Table | Purpose | RLS / grants |
| --- | --- | --- |
| `service_categories` | Category id (slug), label, description, `request_fields` (jsonb array of `{key,label,type:text\|number\|select,…}`), active, sort | Signed-in read. No user writes (admin via server) |
| `service_subcategories` | Specialities per category (slug, label, active) | Signed-in read |
| `service_areas` | Locality + city + state (unique). Seed `nashik-amrutdham` | Signed-in read of active areas |
| `providers` | Public: name, description, provider-stated languages / years / hours, source, statuses. **Private:** contact name, phone (unique), email, source note, consent_at (required), owner, created_by | Listed rows, non-contact columns only (column grants) |
| `provider_services` | Provider × category (FK) + provider-stated charges | Listed providers only |
| `provider_subcategories` | Provider × speciality | Listed providers only |
| `provider_areas` | Provider × area | Listed providers only |
| `provider_events` | Append-only audit | Server only |
| `service_demand` | Unmet demand: user, task (unique), category, area text/area, status `open → recruiting → fulfilled → closed` | Owner read. Server-written. Owner must match the task |
| `tasks.category_details` | Validated values for the category's request fields | (tasks RLS) |
| `service_areas.center_lat/lng`, `center` (generated geography), `radius_km`, `center_source` | Approximate area center for distance matching and the area fallback. Seed: OSM Nominatim reference point (ODbL) | Signed-in read |
| `providers.base_lat/lng`, `base_location` (generated), `service_radius_km` (0.5–50), `accepts_scheduling`, `available_until`, `availability_confirmed_at/by` | Private base location and reach. "Available now" ≤ 8 h ahead, must say who confirmed (`provider`/`staff`), cleared on unlisting (trigger `providers_availability_guard`) | **Not granted** to customers. Exposed only via the RPC, rounded |
| `tasks.service_lat/lng` (3 decimals), `location_source` (`device`/`map_pin`/`area`), `search_radius_km` (1–50) | The consented service location. Both-or-neither constraint. Nulled when the task closes (trigger `tasks_forget_location_on_close`) | Owner read (tasks RLS). Server-written |
| RPC `search_nearby_providers(p_category, p_lat, p_lng, p_radius_km)` | Security definer, `search_path=''`. Listed providers only, no contact columns, distance rounded 0.1 km, position rounded 2 decimals, live availability only. Execute: `authenticated` only | — |

Requires the **PostGIS** extension (`create extension if not exists postgis with schema extensions`, included in the migration).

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

## Phase 8 tables (quotations)
| Table | Purpose | RLS / grants |
| --- | --- | --- |
| `quote_requests` | One per approved provider per task: approval, provider (+ name snapshot), brief snapshot, channel `provider_inbox`/`assisted`, status `queued → sent → quoted/declined`, `cancelled`; `sent_at`/`sent_by`, internal `contact_note`, `responded_at`, `decline_reason`, `expires_at` (48 h) | Customer: own rows. Provider: rows addressed to their business. Granted columns exclude `user_id`, `sent_by`, `contact_note`. Server-written |
| `quotations` | One per request: `price_type` fixed/estimate/inspection_first, amount and visit charge (paise), scope, materials, timing, exclusions, warranty, `valid_until`, notes, `source` provider/staff, internal `recorded_by`/`source_note` | Customer: own. Provider: own. Granted columns exclude `user_id`, `recorded_by`, `source_note`. Immutable |

## Phase 9 tables (booking)
| Table | Purpose | RLS / grants |
| --- | --- | --- |
| `bookings` | One per booking request: quote, provider (+ name snapshot), approval, channel, status `requested → confirmed → in_progress → completed` / `declined` / `cancelled` (+ `cancelled_by`), price snapshot (type, approved amount, visit charge), preferred time, contact name/phone/address (shared after confirmation, erased on close), `scheduled_for`, provider note, proposed new time + note, decline/cancel reason, provider-stated final price + `provider_done_at`, internal `sent_by`/`contact_note`, `expires_at` (24 h), timestamps | Customer: own. Provider: bookings addressed to their business. Granted columns exclude `user_id`, `approval_id`, contact details, `sent_by`, `contact_note`. Contact via `booking_contact()` only. Server-written |

## Phase 13 lite tables (notifications)
| Table | Purpose | RLS / grants |
| --- | --- | --- |
| `notifications` | One row per recipient: kind, title, body, in-app link, optional task, `read_at` | Recipient: select own (no `user_id` column), update `read_at` only (once). Server-written |

## Phase 10 tables (issues)
| Table | Purpose | RLS / grants |
| --- | --- | --- |
| `issues` | A reported problem: task, booking, customer, provider snapshot, reporter + role, category, severity, status, assignee, SLA due, first response, escalation/resolution/close times, outcome + resolution note | Customer: own. Provider: issues about their business. Granted columns exclude `customer_user_id`, `reporter_user_id`, `assigned_to`. Server-written |
| `issue_messages` | Timeline messages: `parties` (customer, provider, staff) or `internal` (staff only) | Parties read `parties` messages; no author ids. Append-only |
| `issue_events` | Audit trail of every action; `public` events appear on the parties' timeline | Parties read public events; no actor ids. Append-only |
| `issue_evidence` | Photo metadata; files in the private `issue-evidence` bucket | Parties read `parties` evidence (no storage paths); files only via server-signed URLs. Append-only |
