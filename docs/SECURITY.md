# Security

## Threat model (summary)

| Asset | Threats | Controls (✅ in place · ⏳ planned) |
| --- | --- | --- |
| User data (tasks, addresses, phone) | Cross-user access, operator over-access, leakage to providers | ✅ RLS owner-only on `profiles`/`user_preferences` (test written, not yet run live). ✅ column grants block role escalation. ⏳ least-privilege operator views. ⏳ share-on-selection only |
| Money and commitments | Unauthorised payment or booking, AI acting without consent, replayed approvals | ✅ risk classification + `approvalCovers()` (scope, expiry, amount). ✅ state machine blocks non-user approval. ✅ approvals recorded only from an explicit user action ("I understand" for high risk), scope immutable, single use, expiry enforced in the DB. ✅ execution gate re-checks approval coverage before any action. ✅ atomic step claim (no double execution). ✅ append-only `tool_runs` audit incl. refusals |
| Task integrity | False "completed" or "confirmed" states | ✅ completion requires evidence or user confirmation, and the AI can never complete. ⏳ `task_events` append-only audit |
| AI layer | Prompt injection via user text, files, provider data. Tool misuse. Runaway calls. Overclaiming | ✅ AI has no DB access: it returns schema-validated JSON and code decides everything. ✅ context is this task only, and SwaDe context is labelled as facts, not instructions. ✅ honesty guard blocks claims of booking, payment, contact or completion, invented prices, links and phone numbers. ✅ per-task (30) and per-user daily (100) call limits and one escalation retry max. ✅ the model can't close or advance tasks beyond the information-gathering states. ⏳ tool registry (Phase 6) |
| Accounts | Session theft, credential stuffing, open redirect, enumeration | ✅ Supabase Auth (PKCE, cookie sessions refreshed in `proxy.ts`). ✅ server-verified user (`getUser`) in the DAL. ✅ `safeNextPath`. ✅ generic sign-in/sign-up errors. ✅ email links from configured site URL. Supabase built-in auth rate limits. ⏳ CAPTCHA if abuse appears |
| Uploads | Malware, oversized files, public exposure | ⏳ private buckets, signed URLs, MIME and size validation |
| Secrets | Leakage into client bundle or git | ✅ `.env*` gitignored. ✅ server env only via `serverEnv()` (throws in browser). ✅ only `NEXT_PUBLIC_*` reach the client |
| Web | Clickjacking, sniffing, XSS | ✅ `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS, no `x-powered-by`. ✅ React escaping, no `dangerouslySetInnerHTML`. ⏳ nonce CSP |

## Practices
- Validate all input server-side with the same zod schemas used on the client (`requestTextSchema` strips control characters).
- Never expose internal errors. The root error boundary shows a generic message.
- Request drafts stay in sessionStorage (tab-scoped). They never go in URLs, so they don't land in logs.
- Emergency requests are detected and answered with 112 guidance. They're never queued as tasks.
- Location: approximate coordinates are rounded to ~1 km in the browser and on the server, and stored only with a consent timestamp (DB constraint).
- `proxy.ts` is an optimistic redirect only. Authorisation happens in the DAL and RLS.
- **Service-role key (system writer):** used only through `systemWriter()` in `src/server/**`, to write system-authored records (assistant/system messages, task state, events, AI usage) after the DAL authenticated the user and an RLS-scoped read confirmed ownership. It is never used to read data for display. The DB trigger still enforces task transitions for it. Test scripts also use it to create and delete throwaway users.
- Users can't forge assistant messages, change task state, write events or pick a task's initial state (RLS + column grants + triggers, covered by `test:rls`).
- `ai_usage` stores no prompt or reply text.
- **Provider data:** acquired only by staff onboarding with consent, partnership or permitted source (source + note required), or self-registration. `consent_at` is NOT NULL. Customers can't read provider phone, email, consent or source notes (column grants, verified by `test:rls`) and the customer page HTML is checked for leaks in e2e. `verified` is refused by a DB constraint until real verification exists.
- **Staff access:** `/ops` requires role `operator`/`admin` (server-side `requireStaff()`, 404 otherwise). Catalog and area changes are **admin-only**. Roles can only be changed in the database.
- **Catalog-driven input:** category-specific fields are validated server-side against the database definition (type, options, ranges). Invalid configs are dropped, never trusted. Provider categories and specialities are checked against the active catalog.
- **Location privacy (nearby discovery):** the customer's service location is shared only after they tap "Use my current location" (browser permission) or place a pin / pick an area. It's rounded to ~110 m in the browser and on the server, readable only by the owner, and deleted when the task closes (DB trigger). Provider base coordinates are never granted to customers: the RPC returns only rounded distance (0.1 km) and a ~1 km position, and e2e checks the page HTML for the exact values. The RPC is security definer with an empty `search_path`, is not executable by `anon`, and returns listed providers only.
- **Presence:** "Available now" exists only as an explicit, attributed confirmation that expires within 8 hours (DB trigger), is cleared on unlisting, is logged in `provider_events`, and is re-checked at render time so it's never shown stale. Customers can't change it (no grant).
- **Quotation requests (Phase 8):** nothing is sent without an explicit approval whose immutable scope names the providers and the exact brief; the database refuses requests the approval doesn't cover, and the engine refuses approvals without a scope. Providers never see the customer's name, phone, email, user id or map location (column grants + e2e HTML check); customers never see provider phones or staff notes. The budget is shared only if the customer ticks it. Quotes are immutable and staff-recorded quotes must state how they were obtained. Answers after the 48 h deadline are refused by the database.
- **Demand records** contain no contact data and are server-written. The staff demand view shows aggregates (service × area, counts), not customer identities.
- Plans and steps are written only by the system writer. The DB prevents marking a step done without an available capability and prevents high-risk steps without approval, so even a server bug can't show fake progress.
- The details form doesn't ask for contact details. Requirements sent to the AI still pass `redactForAi()`.
- **Data sent to AI providers** is limited to this task's messages (newest within 12k chars), a factual state summary and the user's saved area/city. Never names, emails or account data. `redactForAi()` strips phone numbers, emails, Aadhaar, PAN, card numbers and UPI IDs from every message first (unit-tested).
- **Gemini free tier is development-only:** its terms permit product-improvement use and human review of content. Gemini interactions are sent with `store: false`.
- AI keys are server-only (`serverEnv()`, `server-only` modules, lazy imports). A build scan of `.next/static` found no keys, key names, AI SDKs or provider endpoints.

## Known limitations
- No CSP header yet.
- Rate limits: tasks 20/h, user messages 60/h, AI calls 30/task and 100/user/day. These are DB-count based (no distributed limiter yet). Supabase Auth applies its own auth limits.
- AI circuit breakers (quota 429, setup errors 401/403), native API rate limits and the place-search throttle/cache are in memory per server instance.
- Privacy and terms are drafts and not legally reviewed.

## Checklist per phase
- [ ] RLS enabled and tested for every new table (positive and negative cases)
- [ ] Every server entry point: authn → authz → zod → service
- [ ] No service-role key on user paths
- [ ] Consequential actions gated by approval
- [ ] Audit log for operator/admin actions
- [ ] No secrets or PII in logs

## Booking (Phase 9)
- Customer contact details (name, phone, address) are stored on the booking with **no column grant**; the provider reads them only through `booking_contact()` while the booking is confirmed or in progress, and they're erased when the task closes (DB trigger). Staff see them only for assisted bookings after confirmation.
- The database refuses a booking unless an approved `confirm_paid_booking` approval names that quote with the same amount **and the same contact details**, so the server can't share anything the customer didn't approve.
- Customer-side consequential actions (cancel, accept a new time) are recorded as high-risk approvals; completion needs the customer's explicit confirmation (state machine).
- Ownership: customers via an RLS read of the task; providers via `my_provider_ids()`; staff via `requireStaff()` and assisted bookings only.

## Notifications (Phase 13 lite)
- Server-written only; recipients can read their own and mark them read (once), nothing else (guard trigger + column grants).
- Links are in-app paths only (DB check + server-side redirect validation), so a notification can't send anyone to an external site.
- Provider- and staff-facing notifications carry job-level facts only: never the customer's name, phone or address (asserted in `test:e2e-bookings`). Provider rows don't link the customer's task id.

## Issues and evidence (Phase 10)
- Authorisation: customers via an RLS read of the task, providers via `my_provider_ids()`, staff via `requireStaff()`; admin-only for resolving escalated issues and reopening. The database re-checks reporter identity, booking/task consistency, the status machine and immutability.
- Privacy: column grants hide customer, reporter and assignee ids and storage paths; RLS hides internal notes, team-only events and team-only photos; party text is redacted of phone numbers, emails, ID and card numbers.
- Uploads: magic-byte type check (JPEG/PNG/WebP only; SVG, HTML, PDF and GIF refused), ≤ 3 MB, ≤ 3 per submission and 10 per person per issue; server-generated paths (DB regex); private bucket, no client storage policies; 2-minute signed URLs after authorisation. `serverActions.bodySizeLimit` is 10 MB for this.
- Abuse: 5 reports/day, 30 messages/hour, one open report per booking per side, duplicate redirect.
- Audit: every staff action is an append-only `issue_events` row with the actor's id.

## Provider portal (Phase 11)
- Providers can't write `providers` or `provider_events` from the client (RLS checks); every self-service change goes through the server after resolving the business owned by the signed-in user.
- Business name and phone aren't self-editable; listing decisions by the team can't be undone by the provider; verification can't be set by anyone until Phase 14 (DB).
- Profile history records changed field names, not values. Profile saves are limited to 20 per provider per day; staff review notifications go out only when a review newly opens.

## Native app API and voice (Phase 12)
- `/api/v1/*` uses bearer tokens only (no cookies, no CORS), so the proxy excludes it; `withApiUser` validates the token with Supabase Auth (network errors → 503, never treated as a rejection) and runs the existing services under RLS with the user's own token. The service-role key is never accepted as a user token (live test).
- Mutating calls need a client request id (idempotency table, server-only, RLS with no policies); reuse for a different action is refused (409).
- Confirmations are bound to the exact approval/booking state with a sha256 token; stale or replayed tokens get 409. High-risk actions need an on-screen tap plus acknowledgement (428 otherwise); a spoken "yes" is accepted only for medium risk and only from a strict word list (D52).
- Per-user rate limits on the native API are in memory per server instance (a shared store is needed when scaling out).
- Android: no service-role key or other backend secret in the app; tokens are encrypted with an AndroidKeyStore AES-GCM key; no transcript logging; `allowBackup=false`; cleartext HTTP only in debug builds; the exported activity's "talk" intent requires a per-process secret, so other apps can't make SwaDe start listening.
- Idempotency rows keep the reply (task title and spoken reply, not the raw transcript) for 24 h.

## Place search (D55)
- Only the place description is sent to OpenStreetMap Nominatim, after phone numbers, emails, ID numbers and house/flat/building parts are removed (`cleanPlaceQuery`, unit-tested). Queries are never logged; results are rounded to ~100 m.
- The search action requires a signed-in user and is limited to 10 lookups per minute per user; lookups are serialised to ≤1/s per instance (Nominatim policy). Task points from place lookups are written only after an RLS-scoped read of the task, and are cleared when the written location changes.
