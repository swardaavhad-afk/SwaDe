# Epic: SwaDe Voice & Wake Word Assistant

**Status (2026-11-29):** **Phase 12 started by founder directive** (D51), overriding the P1–P8 gate below. Built: native Android app (`android/`), push-to-talk, the wake-word framework (Porcupine) and the `/api/v1` native API. **Blocked on founder setup:** Picovoice AccessKey + trained "Hey SwaDe" keyword. **Not yet verified on a physical device.** See `android/README.md` and `docs/PROJECT_STATUS.md`.
**Original status:** Future epic, not to be started until the trigger below is met.
**Added:** 2026-11-28, by founder request.
**Platform:** native Android first. The web/PWA stays the primary product until then. iOS is a separate investigation.

---

## 1. Vision

A user who has installed the native SwaDe Android app, explicitly enabled the feature and set up the wake word can say **"Hey SwaDe"** and talk to SwaDe hands-free, without opening the app. SwaDe listens for the request, turns it into the same task input the existing engine already handles, asks clarifying questions out loud, tracks and executes supported tasks, and replies in natural speech. The user can interrupt it at any time.

### Intended capabilities
1. Wake-word detection on the device, where technically and legally feasible.
2. Custom wake word: "Hey SwaDe".
3. Background listening on Android with the right permissions, foreground-service requirements, visible indicators and OS-compliant behaviour.
4. Wake-word detection without continuously sending microphone audio to any cloud service.
5. After activation, SwaDe listens for the actual request (bounded capture window).
6. Speech-to-text turns the request into input for the existing AI task engine.
7. Understanding, clarifying questions, planning and execution all reuse the existing engine.
8. Spoken responses (text-to-speech).
9. Barge-in: the user can interrupt spoken responses.
10. Hands-free task creation, task status queries and voice conversation.
11. Voice approvals only where safe and permitted, with stronger authentication for consequential actions.
12. Full user control: enable, disable, configure, pause.
13. Clear privacy controls, microphone indicators, a visible listening state, data minimisation and security.
14. A dedicated native Android app, because the web/PWA cannot reliably listen in the background (see §4).
15. iOS investigated separately (see §5).
16. Mute control (stop listening temporarily without disabling) and a disable switch that turns the assistant off entirely and stops all capture.
17. Voice notifications: spoken read-outs of task updates (quote received, provider replied), opt-in per user and never including private details on a locked screen.
18. Once the native app exists, the assistant works without the web app being open, subject to Android's restrictions and the user's permissions.
19. No covert recording, ever: explicit consent, a visible listening indicator whenever the mic is open, and no audio retained by default.

### Founder requirements re-confirmed (2026-11-28, second directive)
The founder restated this epic as **FUTURE / DEFERRED**: do not interrupt current work, do not start native Android development, and do not add microphone permissions or background listening to the web app in the current phase. Each restated capability is covered above (items 1–19), in §6 (privacy) and §7 (architecture). The core architectural rule is unchanged: **voice is another interface to the shared task engine, authorisation, lifecycle and safety systems, never a separate execution path.**

---

## 2. Implementation trigger (when to start)

Recommend starting this epic **only when all of these are true**:

| # | Prerequisite | Roadmap phase | Status (2026-11-28) |
| --- | --- | --- | --- |
| P1 | AI engine verified live with real replies, honesty guard proven on real conversations | Phase 4 | ❌ (blocked: Gemini project eligibility) |
| P2 | Task lifecycle complete: plans, steps, timeline | Phase 5 | ✅ (verified 2026-11-28) |
| P3 | Execution engine + approval system (risk classes, approval records, single-use approvals) | Phase 6 | ✅ (verified 2026-11-28) |
| P4 | At least one real end-to-end task execution workflow (e.g. find & book or quotations via assisted ops) used by real users | Phases 7–10 | ❌ |
| P5 | Notifications for async updates (in-app + push) | Phase 13 | ❌ |
| P6 | Security baseline: core items of the security audit done (RLS review, rate limits, CSP, AI injection tests) | Phase 17 (core items) | ❌ |
| P7 | A stable, authenticated API that a native client can use (token auth, versioned endpoints) | Before native work | 🟡 built in Phase 12 (`/api/v1`, bearer tokens, idempotency); live test pending the idempotency migration |
| P8 | Paid AI tier in production (no free-tier processing of real user speech) | Launch | ❌ |

**Rule for development sessions:** when P1–P8 are all met, the development report must say explicitly that *the prerequisites for the SwaDe Voice & Wake Word Assistant have been met*, and propose starting Stage 0.

---

## 3. Proposed stages (after the trigger)

| Stage | Scope | Exit criteria |
| --- | --- | --- |
| **0. Technical evaluation** | Compare wake-word approaches (on-device open-source engines, commercial on-device SDKs, Android's system assistant/hotword APIs): accuracy for Indian accents and Hinglish, false-accept/false-reject rates, battery cost, licence terms and cost, custom-keyword training, offline support. Compare STT/TTS options (on-device vs cloud, Indian English + Hindi + Hinglish). Legal and Play-policy review. | Written decision record with measured results. No library is chosen before this |
| **1. Push-to-talk in the existing app (web/PWA)** | Mic button in the composer. Speech-to-text into the existing `createTask` / `addUserMessage` path. No background listening. | Voice requests produce the same tasks as typed ones. Privacy notice. Opt-in |
| **2. Spoken replies + barge-in (foreground)** | TTS of assistant replies (already short and plain text). Stop or interrupt control. | Replies read naturally. Interruption works. Muted by default |
| **3. Native Android app shell** | Native client on the stable API (P7): auth, task list, task conversation, push notifications. | Feature parity with the web workspace for core flows |
| **4. Wake word "Hey SwaDe" (Android, opt-in)** | On-device detection in an OS-compliant service with a persistent notification and visible listening state. Bounded capture after the wake word. | Meets the false-accept/false-reject and battery targets from Stage 0. Passes Play policy review |
| **5. Voice approvals** | Allow voice confirmation only for low/medium-risk actions per policy. High-risk actions (payments, paid bookings, cancellations, sensitive data) need on-device authentication (biometric/PIN) or completion in the app. | Policy enforced server-side, not just in the client |
| **6. iOS** | Separate track (see §5). | Own decision record |

---

## 4. Android considerations and limitations (to verify in Stage 0)

These reflect the platform as currently understood and **must be re-verified against current Android and Google Play documentation** before any work:

- **Background microphone access is restricted.** Recent Android versions require a foreground service of the microphone type with its matching permission, plus the runtime `RECORD_AUDIO` permission. Starting microphone capture from the background is heavily limited, and a persistent notification is required.
- **System privacy indicator.** Android shows a microphone-in-use indicator. SwaDe must never try to hide or work around it.
- **Assistant role.** Android's system-level hotword and voice-interaction APIs are generally reserved for the app the user picks as the default digital assistant. Whether SwaDe should request that role, or run its own detection in a foreground service, is a Stage 0 question.
- **Battery and process killing.** Doze and app-standby, plus aggressive OEM battery managers on devices common in India, can stop background services. Needs testing across manufacturers and Android versions.
- **Google Play policy.** Background microphone use, foreground-service types and permissions need declarations and justification. Policies change, so review at Stage 0 and again before release.
- **Low-end devices.** Wake-word CPU and memory cost and battery drain must fit budget Android phones.
- **Noise and languages.** Noisy households, Indian English accents, Hindi and Hinglish.

---

## 5. iOS (separate investigation)

iOS doesn't let third-party apps run always-on custom wake-word listening in the background the way the vision describes. Likely alternatives to evaluate: Siri / App Intents integration ("Hey Siri, ask SwaDe …"), Shortcuts, and in-app push-to-talk. No commitment until evaluated.

---

## 6. Privacy, safety and legal risks

| Risk | Mitigation direction |
| --- | --- |
| Continuous listening perceived as surveillance | Strictly opt-in. Wake-word detection on the device. No audio leaves the device before the wake word. Visible listening state. Easy pause and off. Clear onboarding |
| Recording bystanders, children, private conversations | Bounded capture window after the wake word. No audio retention by default. Transcripts only, minimised (existing `redactForAi()`). Delete controls |
| False activations sending unintended speech | Tune for low false-accept. Confirmation tone. Discard captures with no clear request |
| Voice used to authorise consequential actions | Voice approval only for allowed risk classes. High-risk actions need on-device authentication. Enforced on the server using the existing risk classes in `src/domain/approvals/risk.ts` |
| Voice spoofing / replay | Stronger authentication for consequential actions. Never treat voice as identity |
| Regulatory | DPDP Act 2023 consent and purpose limitation. Play policy. A paid AI tier for real user speech (P8). Legal review before release |
| Third-party processing of audio | Prefer on-device STT where quality allows. If cloud STT: paid tier, no training on data, region and retention reviewed |

---

## 7. Keeping today's architecture voice-compatible (no voice infrastructure now)

Already compatible, with nothing to build yet:
- **One entry point for user input.** Typed requests go through `createTask` / `addUserMessage` (`src/server/tasks/service.ts`). A future voice transcript should use the same functions, so validation, rate limits, emergency handling, RLS and approvals apply unchanged.
- **Speakable replies.** The assistant prompt already asks for plain text, ≤ 4 short sentences, no markdown, links or lists. That's ready for TTS.
- **Message metadata.** `task_messages.metadata` (JSON) can later record `{ "input": "voice" }` without a schema change.
- **Risk-based approvals.** `riskOf()` / `requiresApproval()` already separate low, medium and high risk. A future voice-approval policy can be a pure function on top of it.
- **Server-side AI only, with redaction.** Transcripts would follow the same path.

Explicitly **not** done now: no audio storage, no STT/TTS integrations, no mobile API, no wake-word code, no native project.

---

## 8. Testing requirements (when built)

- Wake-word accuracy: false-accept and false-reject rates across accents, noise levels and devices, measured against Stage 0 targets.
- Battery and CPU over 24 h idle listening on low-, mid- and high-end devices, across several OEMs and Android versions.
- Background survival under Doze / OEM battery managers. The service restarts correctly and shows its notification.
- Privacy: no network traffic with audio before the wake word (verified with network inspection). Indicator always shown while listening. Disable truly stops capture.
- STT quality on Indian English, Hindi and Hinglish task requests, measured end to end ("request → correct task fields").
- TTS clarity, latency and barge-in responsiveness.
- Voice approvals: the server refuses voice approval for high-risk actions. Biometric/PIN path works. Replayed audio can't approve.
- Accessibility: usable by users who can't easily type or read the screen.
- Regression: voice-created tasks behave identically to typed tasks (same e2e assertions).

---

## 9. Readiness reassessments

| Checkpoint | Met | Not met | Verdict |
| --- | --- | --- | --- |
| End of Phase 6 (2026-11-28) | P2, P3 | P1, P4–P8 | Not ready |
| End of Phase 8, quotations (2026-11-28) | P2, P3. P4 progressing: discovery → shortlist → approved dispatch → quotes → comparison is verified end to end with labelled test fixtures, but not with real users or a booking | P1 (Gemini 403), P4 (real users + booking, Phase 9), P5 (no notifications), P6 (no CSP / audit), P7 (no native API), P8 (no paid AI tier) | **Not ready.** Earliest sensible reassessment: after Phase 9 (booking) and Phase 13 (notifications) |
