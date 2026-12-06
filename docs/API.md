# API

## Auth (Phase 2)
| Entry point | Type | Input (zod) | Result |
| --- | --- | --- | --- |
| `signUpAction` | Server action | `signUpSchema` {fullName, email, password 8–72} + `next` | `check_email`, or redirect to `/onboarding` when confirmation is off. Same response for existing emails (no enumeration) |
| `signInAction` | Server action | `signInSchema` | redirect to safe `next` (default `/app`), or a generic error |
| `magicLinkAction` | Server action | `magicLinkSchema` | `check_email` |
| `signOutAction` | Server action | — | redirect `/` |
| `saveOnboardingAction` | Server action (auth required) | `onboardingSchema` (Indian mobile normalised to +91, coords only with consent, rounded) | redirect to safe `next` |
| `GET /auth/callback?code&next` | Route handler | PKCE code | exchanges the code for a session cookie, then redirects. Failure → `/signin?error=link` |
| `GET /auth/confirm?token_hash&type&next` | Route handler | token hash + allow-listed OTP type | `verifyOtp`, then redirect. Single-use. Failure → `/signin?error=link`. Works cross-device |

All `next` values pass through `safeNextPath()` (same-site paths only). Email links are built from `NEXT_PUBLIC_SITE_URL`, never the Host header.

## Tasks (Phase 3–4)
| Entry point | Type | Input (zod) | Result |
| --- | --- | --- | --- |
| `createTaskAction` | Server action (onboarded user) | `request` (`requestTextSchema`), `notEmergency` | `emergency` (needs confirmation) or `error`, or redirect `/app/tasks/:id`. 20/h. Writes the task + user message (user client). Quick read, event and first reply (AI or rules) go through the system writer |
| `addMessageAction` | Server action | `taskId` (uuid), `content` 1–2000 | `sent` or `error`. 60/h. Rejected on closed tasks. Triggers an AI turn when AI is configured |
| `cancelTaskAction` | Server action | `taskId` | `sent` or `error`. Validated by `checkTransition` (user), compare-and-set on state, event + system message |
| `saveRequirementsAction` | Server action | `taskId`, then only the rendered fields of `requirementsInputSchema` (location, timing, scope, pickup/drop, budget 100–1e7, quantity 1–10) | `saved` (with remaining missing fields) or `error` (field messages). Moves the task state, and plans when complete. Refuses removing required details after planning |
| `ensurePlan` (internal) | Server function | userId, taskId | `created`, `updated`, `unchanged`, `not_ready`, `not_plannable` or `failed` |
| `runAssistantTurn` (internal) | Server function | userId, taskId | `replied`, `unavailable`, `limit_task`, `limit_user`, `failed` or `skipped`. Never throws for AI errors |

Reads (`listMyTasks`, `getMyTask`) use the RLS client. Unknown, malformed or foreign ids → `notFound()`.

## Quotations (Phase 8)
| Entry point | Type | Input (zod) | Result |
| --- | --- | --- | --- |
| `shortlistAction` | Server action (customer) | `taskId`, `providerIds` 1–5 uuids (must be in the plan's search results), `includeBudget` | Creates the approval request (scope: providers + brief). Task must be `PLANNED`. Refuses providers already asked for this task and anything over 15 per task |
| `askMoreProvidersAction` | Server action (customer) | `taskId` | Starts another round: only when no request is open and fewer than 15 providers were asked. `WAITING_FOR_PROVIDER`/`OPTIONS_READY → PLANNED` (customer only, compare-and-set), new plan version, fresh audited search. Sends nothing |
| `providerQuoteAction` | Server action (provider owning the request) | `requestId`, `quoteInputSchema` (price type, amount ₹1–1 crore unless after-inspection, visit charge, scope 3–1000, materials, timing, exclusions, warranty, valid 1–90 days, notes) | `done` or field errors. Refused after expiry or if already answered |
| `providerDeclineAction` | Server action (provider) | `requestId`, optional reason ≤300 | `done` |
| `markContactedAction` | Server action (staff) | `requestId`, note 5–500 | queued → sent |
| `staffQuoteAction` / `staffDeclineAction` | Server action (staff) | as above + `sourceNote` (how the answer was obtained) | Recorded with `source = staff` |
| `dispatchQuoteRequests` (internal) | Executor effect | approved scope | Inbox or assisted rows, one statement |

Reads: customer via `getMyTask` (granted columns), provider via `loadInbox()` (RLS + `my_provider_ids()`), staff via `dispatchQueue()` (after `requireStaff`).

## Conventions (applies from Phase 2)
- Mutations use **Server Actions** for UI flows and **Route Handlers** (`src/app/api/**/route.ts`) for webhooks and external callers.
- Every entry point: (1) authenticate via the DAL, (2) authorise (ownership/role), (3) validate input with zod, (4) call a domain/service function, (5) return a typed result.
- Result shape: `{ ok: true, data } | { ok: false, error: { code, message } }`. `message` is user-safe. Internal details are logged server-side only.
- Error codes: `UNAUTHENTICATED`, `FORBIDDEN`, `VALIDATION`, `NOT_FOUND`, `CONFLICT` (e.g. invalid state transition), `RATE_LIMITED`, `INTEGRATION_UNAVAILABLE`, `INTERNAL`.
- Webhooks (Razorpay, email) verify signatures and are idempotent (store event ids).

## Static routes (Phase 1)
| Route | Notes |
| --- | --- |
| `/manifest.webmanifest`, `/robots.txt`, `/sitemap.xml`, `/icon.svg`, `/apple-icon.png` | Metadata routes |
| `chooseQuoteAction` | Server action (customer) | `taskId`, `chooseQuoteSchema` {quotationId, phone (Indian mobile → +91), address 5–300, preferredTime ≤ 200} | Creates the high-risk booking approval (scope: quote, price, pay directly, exact contact details shared after confirmation). Task `OPTIONS_READY` (or `WAITING_FOR_PROVIDER` with quotes); one active booking per task; quote not expired |
| `customerBookingAction` | Server action (customer, owner via RLS) | `bookingId`, `op` = `cancel` (+ `confirm=yes`, reason) · `accept_time` (+ `confirm=yes`) · `keep_time` · `complete` (+ `confirm=yes`) | Cancel and accept-time record a high-risk approval; complete moves the task to `COMPLETED` with the customer's confirmation |
| `providerBookingAction` | Server action (provider owning the booking) | `bookingId`, `op` = `confirm` (scheduledFor India time, note) · `decline` (reason) · `start` · `done` (finalAmount) · `propose` (proposedFor, note) · `cancel` (+ `confirm=yes`, reason) | Booking + task transitions, system message to the customer |
| `staffBookingAction` | Server action (staff) | Same as provider + `sourceNote` (how they reached the provider, 5–500) | Assisted bookings only |
| `reportIssueAction` | Server action (customer: task owner via RLS; provider: owner of the booked business) | `as`, `taskId`/`bookingId`, `reportSchema` {category (allowed for that side), summary 5–140, description 10–2000, shareEvidence}, `evidence` files (≤ 3 images, ≤ 3 MB, real type checked) | Creates the issue (redacted), audit event, task event, evidence; notifies the team and the other party; redirects to `/app/issues/:id`. 5/day; one open per booking per side |
| `partyMessageAction` | Server action (issue party) | `issueId`, `body` 1–2000 and/or `evidence`, `shareEvidence` | Redacted message; awaited party's reply returns the issue to review; notifies. 30/hour |
| `withdrawIssueAction` | Server action (reporter) | `issueId`, `confirm=yes`, note | Closes with outcome `customer_withdrew` (not while escalated) |
| `staffIssueAction` | Server action (`requireStaff`) | `issueId`, `op` = `assign_me` · `assign` (assigneeId) · `severity` · `status` (under_review / awaiting_customer / awaiting_provider; reopen = admin) · `escalate` (note ≥ 10) · `message` / `note` (+ evidence) · `resolve` (outcome + note ≥ 10; escalated = admin) · `close` | Audited (`issue_events` with the staff id); public changes notify both parties |
| `updateProfileAction` | Server action (provider owning a business) | `providerProfileSchema` (no business name, phone or consent): contact, email, description, categories + specialities (live catalog), charges, languages, years, hours, base pin, radius, scheduling, areas | Updates own business only; records `profile_updated`; new services/areas while listed → `profile_review_needed` + staff notified |
| `pauseListingAction` / `resumeListingAction` | Server action (provider) | pause: `confirm=yes` | Pause: listed → unlisted, availability cleared. Resume: only after the provider's own pause |
| `markProfileReviewedAction` | Server action (`requireStaff`) | `providerId`, `note` 5–500 | Records `profile_reviewed` (clears the review banner) |

## Native API `/api/v1` (Phase 12, Android app)
JSON route handlers for the native app. They sit **outside** the cookie session proxy (`src/proxy.ts` matcher excludes `api/v1/`).

**Common rules**
- **Auth:** `Authorization: Bearer <Supabase access token>` (the app signs in with the public anon key). `withApiUser` validates it with `auth.getUser(token)` and runs the handler inside an AsyncLocalStorage identity. In that context `createSupabaseServerClient()` returns an anon-key client carrying the user's token, so **every existing service and query runs unchanged under RLS**. The service-role key is used only by `systemWriter()`, exactly as for the web.
- **Profile:** a profile is required (`403 FORBIDDEN`), and so is onboarding (`403 NOT_ONBOARDED`).
- **Errors:** `{ error: { code, message } }`, with codes and statuses `UNAUTHENTICATED` 401, `FORBIDDEN`/`NOT_ONBOARDED` 403, `NOT_FOUND` 404, `VALIDATION` 400, `CONFLICT` 409, `CONFIRMATION_REQUIRED` 428, `RATE_LIMITED` 429 (+ `retry-after`), `UNAVAILABLE` 503, `INTERNAL` 500. Responses are `cache-control: no-store`.
- **Tracing:** every response carries `x-request-id` (a valid client id is reused). Errors log the request id and message only. **Transcripts and bodies are never logged.**
- **Rate limits:** per user, sliding window, in memory per server instance.
  - voice turn: 20/min
  - task reads: 60/min
  - approval decisions: 10/min
  - booking writes: 10/min
- **Idempotency:** mutating calls require a client `requestId` (8–64 chars `[A-Za-z0-9-]`).
  - The first call stores its result in `api_idempotency`; a retry with the same id returns it (`replayed: true`) without acting again.
  - Reusing an id on a different endpoint returns `409`. A retry while the first call is still running returns `409` with `retry-after: 3`.
  - If the table is missing (migration not applied), the endpoint returns `503`.
- **Body size:** at most 16 KB.

| Route | Body | Does |
| --- | --- | --- |
| `GET /api/v1/me` | – | `{ id, fullName, role }` |
| `GET /api/v1/tasks` | – | The user's tasks (RLS), newest activity first: `{ tasks: [{ id, title, state, stateLabel, open, updatedAt }] }` |
| `GET /api/v1/tasks/:id` | – | `{ task, summary, expectingField, pendingAction, handoff, plan, requests, quotes, bookings, issues }`. `summary` is what SwaDe would say; another user's task returns 404 |
| `POST /api/v1/voice/turn` | `{ text 1–1000, taskId?, expectingField?, locale?, requestId }` | One utterance (a transcript or typed text, never audio), handled by `src/server/voice/service.ts`. Details below. Returns `VoiceReply { reply, command, task, expectingField, pendingAction, handoff, replayed }` |
| `POST /api/v1/approvals/:id/decide` | `{ decision approve/decline, confirmToken, via tap/voice, acknowledgeHighRisk?, requestId }` | The token must match the approval as shown, otherwise 409 (changed, already decided or replayed). A high-risk approve needs `via=tap` and `acknowledgeHighRisk=true`, otherwise 428. Then `decideApproval` runs (the existing single-use, expiry and audit path) |
| `POST /api/v1/bookings/:id/cancel` | `{ confirmToken, acknowledge: true, reason?, requestId }` | Customer cancel through the existing lifecycle (`customerCancelBooking`). Ownership via RLS (404); stale token 409 |
| `POST /api/v1/bookings/:id/proposal` | `{ accept, confirmToken, acknowledge?, requestId }` | Accept (needs `acknowledge`, otherwise 428) or keep the original time, via `respondToProposal` |

**What a voice turn does**
- **Wake phrase:** stripped from the start of the text.
- **Answers:** when `expectingField` is set, the text is treated as the answer to that question. It goes through `addUserMessage` (the AI path), or through `saveRequirements` from the form path when the AI is off.
- **Commands:** routed with `routeUtterance`:
  - **new request:** `createTask`;
  - **lists and status:** status, quotes and list read from the read queries;
  - **cancel and reschedule:** return a `pendingAction` only, never an executed change;
  - **report a problem:** returns a `handoff` to the website form.
- **Consequential actions are never executed in a turn.**

**Confirmation tokens** (`src/server/voice/confirm.ts`): `sha256(kind, id, status, summary/expiry or schedule)`. Any change to the approval or booking invalidates the token.


## SwaDe Partner API (`/api/v1/partner/*`, 2026-12-06)
Bearer auth like the rest of `/api/v1`. Every endpoint authorises ownership under RLS (the signed-in user owns the business, request or booking) and then calls the **same services as the website's provider portal**: one booking record, one status machine (enforced by the database), one notification path.

| Method | Path | Does |
| --- | --- | --- |
| GET | `/partner/me` | `{ registered, business, counts }`: listing and verification status, availability, services, radius; counts to answer, active jobs, next visit |
| GET | `/partner/jobs` | Quote requests and bookings for the business (customer contact only while a booking is confirmed/in progress) |
| POST | `/partner/requests/{id}` | `{ op: "quote", priceType, amount, visitCharge, scope, ... }` or `{ op: "decline", reason }` (website validation) |
| POST | `/partner/bookings/{id}` | `{ op: "confirm", scheduledFor }`, `decline`, `start`, `done` (`finalAmount`), `propose` (`proposedFor`), `cancel` (`confirm: true`). Times are `YYYY-MM-DDTHH:mm` IST |
| POST | `/partner/availability` | `{ hours: 1 \| 2 \| 4 \| 8 }` or `{ hours: null }` (listed businesses only) |
| POST | `/partner/listing` | `{ op: "pause" \| "resume" }` |
| POST | `/partner/register` | Self-registration (consent required; starts `pending`, reviewed by SwaDe); one business per account |
