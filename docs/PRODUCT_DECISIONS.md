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