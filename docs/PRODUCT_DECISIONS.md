# Product and technical decisions

## D1: Next.js 16 with Cache Components kept on (2026-11-28)
- **Decision:** Keep `cacheComponents` and `partialPrefetching` from the scaffold.
- **Why:** Marketing pages become instant static shells. Next.js says both will be the default in the next major release, so adopting now avoids a migration.
- **Consequence:** Session reads must live inside `<Suspense>`. Middleware is `proxy.ts`.

## D2: Homepage request goes to a rule-based quick read before sign-in
- **Decision:** The composer works without an account. `/start` shows a deterministic read (intent, service, details, what's missing).
- **Why:** The brief requires a functional, non-decorative input. Rules cost nothing, run instantly and protect the AI budget. The same classifier later pre-routes LLM calls (cheap model when confident).
- **Alternatives:** Call the LLM anonymously (costly, open to abuse). Send straight to sign-up (feels like a bait-and-switch).
- **Consequence:** It is always labelled "Quick read", with "no AI used, nothing sent".

## D3: Draft carried in sessionStorage, not the URL
- **Why:** Request text can contain personal details. Keeping it out of URLs keeps it out of server logs and history.
- **Trade-off:** It's lost if storage is blocked. Acceptable for now.

## D4: No sign-in UI until Phase 2 is real
- **Decision:** `ACCOUNTS_IMPLEMENTED` flag. Until then, `/start` explains that sign-ups aren't open.
- **Why:** Rule: no placeholder buttons that look operational.

## D5: Extra task state `UNSUPPORTED`
- **Decision:** Added a terminal `UNSUPPORTED` state alongside the brief's list.
- **Why:** An unsupported request is not a failure (nothing went wrong) and not a cancellation (the user didn't cancel). Separating them keeps metrics honest.

## D6: Intent separated from service category
- **Why:** Workflows (find and book, quotations, arrange) are reused across categories (painting, AC, tutors). Adding a category doesn't need a new workflow.

## D7: Emergencies are never tasks
- **Decision:** Emergency keywords trigger 112/101/108/1906 guidance, and the task flow is hidden.
- **Why:** User safety. SwaDe must not delay emergency help.

## D8: Own lightweight UI primitives instead of shadcn/ui for now
- **Why:** Phase 1 needs only a few primitives. Avoiding Radix dependencies keeps the bundle small. shadcn components can be added per need (dialogs, menus) in Phase 3.

## D9: Docs live in `docs/`
- **Why:** Keeps the repo root clean. `CLAUDE.md` at the root points to them.

## D10: Visual identity
- Warm paper and charcoal with a single deep teal-green accent. Instrument Serif headlines for a human, editorial feel, which avoids the generic "AI startup" look. The logo is an S drawn as a route reaching a destination: request → outcome.

## D11: Tasks carry their own conversation (no separate `conversations` table)
- **Why:** SwaDe is task-centric: every conversation exists to get one task done. `task_messages` keyed by task keeps RLS and queries simple. A general chat can be added later if needed.

## D12: System writer (service role) for system-authored records
- **Decision:** Users write only their own task rows and `user` messages. Assistant/system messages, state changes and events are written by the server with the service role, after authentication and an RLS ownership check.
- **Why:** Anything a user's JWT can write, the user can forge through the REST API. Trustworthy assistant messages and audit events need a credential the user doesn't hold. The DB trigger still enforces transitions for the service role.
- **Replaces:** the earlier rule "never use the service role on a user request path", which was too broad.

## D13: Database enforces the state machine
- **Why:** Defence in depth. A bug or a compromised server path still can't jump `CREATED → COMPLETED` or reopen a closed task. A unit test keeps the SQL and TS transition tables identical.

## D14: AI extracts and drafts, code decides
- **Decision:** The model returns schema-validated JSON (intent, category, requirements, next question, reply). Code computes what's missing, the state changes and whether the reply is safe. The model can't close a task (a model "unsupported" keeps it open).
- **Why:** Honest execution (§ 4.3) can't depend on model behaviour. It also makes the engine testable without API calls.

## D15: Model routing: Haiku 5.5 first, Opus 5.5 on escalation
- **Why:** The founder's budget constraint and § 33. Information gathering is routine, and Haiku 5.5 costs ~$0.10 / $0.50 per million tokens. One escalation to Opus 5.5 handles malformed or failed outputs. Both are configurable via env. To be revisited with an eval of real conversations (backlog 4.8).

## D16: Requirements complete ≠ planned
- **Decision:** When all required details are in, the task stays `UNDERSTANDING` with `requirements_complete = true`. It moves to `PLANNED` only when Phase 5 creates a real plan.
- **Why:** `PLANNED` must mean a plan exists. The UI shows "All the details SwaDe needs are in."

## D17: Gemini free tier for development, paid tier before launch
- **Decision:** `AI_PROVIDER=gemini` is the development default. Anthropic stays an optional provider behind the same interface.
- **Why:** The founder wants no AI spend during development. Google's free tier fits that.
- **Constraint:** Google's terms for unpaid services allow product-improvement use and human review, and ask not to submit personal information. So the free tier is for test data only. Real users need `GEMINI_TIER=paid` (billing) or Anthropic. Redaction runs for every provider regardless.

## D18: Gemini via the Interactions API
- **Why:** It's what Google's current docs and SDK (3.6.1) recommend. The older `generateContent` JSON config is marked deprecated in favour of `response_format`. `store: false` keeps interactions off Google's storage.

## D19: Circuit breakers instead of retry storms
- **Why:** Retrying a 429 burns a small free quota and slows every request. A paused provider falls back to rule-based replies instantly, and the UI stops promising an assistant while it's paused.

## D20: Voice & wake word is a gated future epic, native Android first
- **Decision:** Record "SwaDe Voice & Wake Word Assistant" as a future epic ([docs/epics/VOICE_ASSISTANT.md](epics/VOICE_ASSISTANT.md)). Don't build it until prerequisites P1–P8 are met. Don't pick wake-word, STT or TTS technology before a measured evaluation (Stage 0).
- **Why:** Hands-free execution only makes sense once SwaDe can actually execute tasks safely. Background listening needs native Android (the web/PWA can't listen in the background reliably). iOS restricts custom wake words. Always-on microphones carry high privacy, regulatory and Play-policy risk.
- **Consequence now:** No architecture changes. Existing seams (single input path, speakable replies, message metadata, risk-based approvals, server-side redacted AI) keep future voice support compatible.

## D21: A short details form alongside the conversation
- **Decision:** Tasks show "Add the missing details" with only the required fields (plus optional budget and quote count), pre-filled from what's known.
- **Why:** Planning shouldn't depend on AI being available or paid for. A 2–4 field form is faster than several chat turns, costs nothing, and gives validated data. The conversation stays for anything else.

## D22: Deterministic plans with a capability registry
- **Decision:** Plans come from fixed templates per intent. Each step's mode and availability come only from `capabilities.ts`. The DB refuses "done" without capability and high-risk without approval.
- **Why:** The plan is what users trust most, so it must never overstate. Shipping a capability is a one-line, reviewable change.

## D23: Plans are versioned, required details are edit-only after planning
- **Why:** The state machine doesn't allow `PLANNED → NEEDS_INFORMATION`. Keeping a plan consistent with its details means edits create a new version, and removing a required detail is refused with an explanation.

## D24: No approval requests for actions SwaDe can't perform
- **Decision:** `requestApproval` refuses unless the gated action's tool is implemented. Until external tools exist (Phases 7–10), users see no approval requests. Approval steps explain that SwaDe will ask "once there's something concrete to approve".
- **Why:** An approval button for something that can't happen is a fake control (Rule 4) and erodes trust in approvals when they matter.
- **Testing:** e2e seeds an approval request directly (as the system would) to exercise the real UI, server checks, DB guards and the engine's refusal.

## D25: Declining returns to the plan
- **Decision:** New transition `AWAITING_APPROVAL → PLANNED` (user or system on expiry). The AI still can't resolve a pending approval (except cancel).
- **Why:** Approvals on plan steps aren't choices between options, so going back to `OPTIONS_READY` would mislabel the task.

## D26: The approved action runs immediately through the same gate
- **Why:** One path for all execution. If the action can't run (as now), the refusal is audited and nothing happens. The approval stays unused, so it can't be applied to something else later.

## D27: Forms must work before JavaScript loads
- **Decision:** Auth forms get their query values from the server page as props (no `useSearchParams` in forms), so they render as working HTML. An e2e step signs in with JavaScript disabled.
- **Why:** Many users in India are on slow or low-end phones. A form that only appears after scripts load looks broken, and a click before hydration did nothing.

## D28: Pilot = Amrutdham, Nashik, multi-category (revised by the founder)
- **Decision:** One locality, 12 everyday home-service categories. Areas and categories are database rows. Matching ranks locality matches above city-wide ones and labels city-level matches "not confirmed for your locality".
- **Why:** Customers need many services. Categories are a catalog entry, not code. Thin coverage is handled honestly and turned into recruiting demand.
- **Superseded:** the first cut that restricted the pilot to plumbing.

## D29: Consent-first provider records; contact details never shown to customers in discovery
- **Decision:** Every record needs a source, a note and a consent time. Customers see name, services, areas, provider-stated charges and source, never phone or email. Sharing contact details or contacting providers will be an approved action (Phase 8+).
- **Why:** Lawful acquisition, provider privacy, and keeping SwaDe in the loop so approvals and records stay meaningful.

## D30: Discovery doesn't change task state yet
- **Decision:** Search and comparison complete as plan steps. The task stays `PLANNED`. `DISCOVERY` / `OPTIONS_READY` states will be used when selecting a provider becomes an action (Phase 8–9).
- **Why:** Avoid states that imply choices SwaDe can't act on yet.
## D31: Catalog in the database, classifier keywords in code
- **Decision:** Labels, active flags, specialities and category-specific request fields live in `service_categories` / `service_subcategories`. The browser-side rule-based classifier keeps keywords in `catalog.ts`. A parity test enforces matching ids and labels.
- **Why:** Configurable without per-category code. The classifier must run without a database round trip. Users can always pick any active category manually, so new categories work before keywords are added.

## D32: Coverage gaps become recruiting demand, never filler results
- **Decision:** When no providers are listed, customers see why (not offered / none listed / area not covered) and can "Ask SwaDe to find providers". That records demand that staff act on. No placeholder or suggested-but-unlisted providers are ever shown.
- **Why:** Honest UX plus a real acquisition loop, which tells the team where to recruit first.

## D33: Contact, quotes, availability, verification, feedback are designed now, built in their phases
- **Why:** Each needs a real mechanism (approval-gated contact channel, provider responses, confirmed slots, document review, completed tasks). Shipping their tables or buttons earlier would be unused or misleading (Rule 4, Rule 5).

## D34: Live nearby discovery, with honest availability
- **Decision:** Customers can share their location (device, map pin or area) to find providers nearby. The search widens 3 → 6 → 12 → 25 km (50 km on request). Ranking combines availability, verification and distance (reliability and feedback count once real data exists). "Available now" is shown only while an explicit confirmation from the provider (directly, or to SwaDe staff) is live, max 8 hours. Otherwise: "Accepts scheduled requests (provider-stated)" or "Serves this area: availability not confirmed".
- **Why:** Rapido-like immediacy without faking presence. Providers in the pilot don't run an app with live GPS, so presence is an opt-in, time-boxed confirmation rather than tracking. Exact provider locations stay private (rounded distance and ~1 km markers only).
- **Not done (by design):** continuous provider GPS tracking, ETA estimates, auto-dispatch. Dispatch and quotes come in Phase 8.

## D35: Free map stack
- **Decision:** Leaflet + OpenStreetMap tiles, PostGIS in Supabase, no paid maps or geocoding API. Tile URL configurable for scale.
- **Why:** Budget. The pilot's traffic fits OSM's usage policy, and switching tile providers is a config change.

## D36: Quotations go through an inbox or a SwaDe team member, never an unapproved message
- **Decision:** After the customer approves recipients and the exact brief, providers with a SwaDe account get it in `/providers/inbox`; others are called by a SwaDe team member (`/ops/dispatch`) who records the reply and how it was obtained. No SMS/WhatsApp yet (no paid API; Phase 13 notifications).
- **Why:** A real, lawful channel today at zero cost, honest about who is doing what (per-provider status says "inbox" or "SwaDe team").

## D37: The customer's identity and budget stay private by default
- **Decision:** Providers see the job (service, details, written location, timing), not the customer's name, phone, email or map pin. The budget is shared only if the customer opts in. Contact details are exchanged only at booking (Phase 9), with approval.
- **Why:** Privacy, and quotes that aren't anchored to the budget.

## D38: Quotes are immutable; choosing one is Phase 9
- **Decision:** A submitted quote can't be edited (a new quote needs a new request). Choosing a quote is the booking approval (`confirm_paid_booking`), which SwaDe won't ask for until it can actually book (Phase 9).
- **Why:** What the customer compares must be exactly what was offered; and no approval for an action SwaDe can't perform (D24).

## D39: Ask more providers only between rounds, at most 15 per task
- **Decision:** After every provider in a round has answered or timed out, the customer may start another round (fresh search, providers already asked excluded, new approval). Never while replies are pending, never more than 15 providers per task (DB-enforced).
- **Why:** Controlled dispatch: no overlapping waves or provider spam, and every contact is still the customer's explicit choice.

## D40: Contact details reach the provider only after they confirm (founder, 2026-11-29)
- **Decision:** The booking approval lists the exact name, phone and address that will be shared. They're stored on the booking but readable by the provider only through `booking_contact()`, only while the booking is confirmed or in progress, and erased when the task closes. If the provider declines or doesn't reply in 24 h, nothing is shared.
- **Why:** Minimum exposure: providers who don't take the job never see who the customer is or where they live.

## D41: Customers pay providers directly; SwaDe takes no payment yet (founder, 2026-11-29)
- **Decision:** A booking states "you pay the provider directly; SwaDe doesn't take payment". The approved amount is the provider's quote (labelled fixed / estimate / after inspection); the provider may record the final price when marking the job done, shown as "stated by the provider". Payments come with Phase 12.
- **Why:** No simulated payments, and no money moves through SwaDe before a properly secured integration exists.

## D42: Cancelling a booking is free at any time, with explicit confirmation (founder, 2026-11-29)
- **Decision:** The customer can cancel a pending or confirmed booking at any time, free; it needs a ticked confirmation and is recorded as a `cancel_booking` approval. The provider is told. Accepting a provider's new time is likewise a recorded `modify_booking` approval. Once work has started, cancelling goes through SwaDe (not self-service).
- **Why:** No money has moved, so no fee is justified; high-risk actions still need an explicit, auditable decision.

## D43: Only the customer completes a booking
- **Decision:** The provider can mark a job started and done (with an optional final price), but the task is completed only when the customer confirms the work is done (`userConfirmedCompletion`).
- **Why:** Completion must never be claimed on the customer's behalf (state machine guard).

## D44: Issues resolve with an outcome, never with money
- **Decision:** A resolved issue records one of a fixed set of outcomes (agreement, provider returns, no fault, not substantiated, withdrawn, referred to authorities, other) plus an explanation both parties read. SwaDe never issues refunds, compensation or penalties through an issue.
- **Why:** SwaDe doesn't handle payments (D41); promising money it can't move would be misleading.

## D45: Both parties see the same case; the team's deliberations stay internal
- **Decision:** Customer and provider see the report, each other's replies, the team's messages, shared photos and public events. Internal notes, assignment, severity changes and staff identities are team-only. Contact details and ID numbers are stripped from party text.
- **Why:** Fair handling needs both sides to see what they're answering; privacy needs the customer's identity to stay with confirmed bookings only.

## D46: Operators handle issues; admins decide escalations
- **Decision:** Operators triage, message, escalate and resolve ordinary issues. Resolving an escalated issue and reopening a resolved one need an admin. Every team action is audited with the actor's id.
- **Why:** A second pair of eyes on contested cases, with accountability for every decision.

## D47: Issues don't change task or booking states
- **Decision:** Reporting or resolving an issue never moves the task or booking; it's a parallel case with its own lifecycle, linked to both.
- **Why:** The booking lifecycle (Phase 9) stays predictable and verified; outcomes that need a booking change are a later, explicit capability.

## D48: Providers edit their own profile, except name and phone
- **Decision:** Providers self-edit everything customers see except the business name; the private phone number also changes only through the SwaDe team.
- **Why:** Customers already hold quotes and bookings under that name, and the phone is how SwaDe reaches the provider; both need a human check.

## D49: New services or areas stay live but get a team review
- **Decision:** A listed provider who adds services or areas keeps their listing; the team is notified and records a review with a note.
- **Why:** Providers shouldn't be taken offline for a routine change, but new services are where mistakes or misrepresentation would appear.

## D50: Providers can pause and resume themselves, not override the team
- **Decision:** A provider can take their listing out of new searches and bring it back; if the SwaDe team unlisted them, only the team can relist.
- **Why:** Self-service for holidays or busy weeks, without letting a provider undo a moderation decision.

## D51: The founder lifted the voice-epic gate (Phase 12)
- **Decision:** On 2026-11-29 the founder directed Phase 12, "Hey SwaDe" native Android voice assistant, overriding the "do not build until P1–P8" gate in `docs/epics/VOICE_ASSISTANT.md`. The epic's design rules still apply: voice is another interface to the shared engine, never a separate execution path.
- **Why:** Founder priority call. The gate existed to stop premature work, and the founder has now explicitly asked for the work.

## D52: Voice can't approve high-risk actions; spoken "yes" is strict
- **Decision:** Paid bookings, booking cancellation and accepting a new visit time need an on-screen tap plus an "I understand" acknowledgement; a spoken yes is refused by the server (`428`). Medium/low-risk approvals accept only an exact whole-utterance yes ("yes", "go ahead", "confirm"…); anything hedged is treated as unclear and nothing happens. Declining is always allowed by voice.
- **Why:** Speech recognition errors and background speech must never commit the user to money or a provider's time.

## D53: Native app uses the website for forms and photos
- **Decision:** Steps that need a form, photos or a detailed comparison (choosing providers, choosing a quote, reporting a problem with evidence) are handed off to the website ("opens the website") rather than re-built natively in Phase 12.
- **Why:** One implementation of each consequential flow; the voice assistant covers conversation, status and confirmations.

## D54: The wake word needs founder-provided Picovoice configuration
- **Decision:** "Hey SwaDe" detection uses Picovoice Porcupine on the device. It needs a Picovoice AccessKey and a custom keyword file trained in the Picovoice Console (founder account). Until both are supplied the app says the wake word is unavailable and push-to-talk works.
- **Why:** No free, on-device, custom-wake-word engine works without a vendor account; faking detection (e.g. continuous cloud speech recognition) would break the privacy promise.

## D55: SwaDe is available anywhere in India; locations via OpenStreetMap (founder, 2026-12-01)
The founder asked for the service to work for everyone, not only the Amrutdham pilot. Discovery is by distance:
a written or spoken place is looked up on OpenStreetMap Nominatim (free) and stored as an approximate point; users can
also search a place, pin the map or share their device location. Providers anywhere can list by pinning a base location
and service radius; listed areas become optional. Honesty is unchanged: where no providers are listed nearby, SwaDe says
so and offers a wider search or a request for SwaDe to find providers. Supersedes the area restriction in D28 (the
Amrutdham area stays as data). Nominatim's public instance has a 1 request/second policy; a self-hosted or paid
instance is needed before high traffic.
