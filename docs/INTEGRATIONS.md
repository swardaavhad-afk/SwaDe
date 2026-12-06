# Integrations

Runtime status is computed in `src/lib/integrations.ts`. Keep this table in sync with it.

| Capability | Provider (planned) | Status | Env vars | Phase |
| --- | --- | --- | --- | --- |
| Auth + DB + Storage + Realtime | Supabase (project `hhlsidbenfiqmhekmzgb`) | **Auth + DB live** (Storage/Realtime unused yet) | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server jobs only) | 2 |
| AI | **Gemini (default for dev)**, Anthropic (optional), OpenAI (interface only) | Gemini: implemented, key configured, **project rejected for the free tier (403)**. Anthropic: implemented, no key. OpenAI: not implemented | `AI_PROVIDER=gemini\|anthropic\|none`, `GEMINI_API_KEY`, `GEMINI_TIER=free\|paid`, `ANTHROPIC_API_KEY`, optional `AI_MODEL_FAST`, `AI_MODEL_SMART`, `AI_MAX_CALLS_PER_TASK`, `AI_MAX_CALLS_PER_USER_PER_DAY` | 4 |
| Payments | Razorpay (test mode first) | Not implemented | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` (+ webhook secret) | 12 |
| Email | Resend (free tier) or Supabase SMTP | Not implemented | `RESEND_API_KEY` | 13 |
| Push | Web Push (VAPID) | Not implemented | VAPID keys | 13 |
| SMS / WhatsApp | MSG91 / Gupshup / Meta WhatsApp Cloud API: needs DLT registration and template approval in India | Not implemented, abstraction only | — | 13 |
| Maps / geocoding | OpenStreetMap Nominatim (free, public instance) | ✅ Place search on the task page and provider forms; written/spoken locations are looked up automatically before a provider search | `NOMINATIM_URL` (optional, default public instance), `NOMINATIM_EMAIL` (optional contact sent with lookups) | 12 |
| Provider discovery | Self-onboarded providers + operator-entered with recorded source. No scraping | Not implemented | — | 7 / 11 |
| Wake word (Android) | Picovoice Porcupine, on the device | Implemented in `android/`; **not configured** (needs a founder Picovoice account, an AccessKey and a trained "Hey SwaDe" `.ppn`). The app reports it unavailable until configured | `android/local.properties`: `swade.picovoiceAccessKey`; file `android/app/src/main/assets/hey_swade_android.ppn` (gitignored) | 12 |
| Speech-to-text / text-to-speech (Android) | Android `SpeechRecognizer` / `TextToSpeech` (on the device, free) | Implemented; depends on the device's speech services | — | 12 |

## Rules
- An integration counts as available only once it's implemented **and** configured. The UI never offers a capability whose status isn't `configured`.
- Accounts appear only when `ACCOUNTS_IMPLEMENTED` (now `true`) **and** the Supabase URL and anon key are set. `NEXT_PUBLIC_*` values are inlined at build time, so restart `npm run dev` or rebuild after changing them.
- Supabase dashboard settings needed: Auth → URL Configuration → Site URL = your site, Redirect URLs include `<site>/auth/callback`. For production, add custom SMTP (the built-in sender only reaches team members and is rate-limited).
- Sandbox or test credentials only until production approval. Never simulate successful payments or messages.

## Supabase email templates (recommended)
Default templates send PKCE links (`/auth/callback`), which only work in the browser that requested them.
For links that work on any device, edit **Authentication → Emails → Templates**:

| Template | Replace `{{ .ConfirmationURL }}` with |
| --- | --- |
| Confirm signup | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/onboarding` |
| Magic link | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/app` |

Both routes stay supported.

## Mobile number sign-in (Supabase Phone Auth)
- Built (2026-12-06): Android (welcome → number → 6-digit SMS code → setup), website `/signin` ("Mobile number" tab), change of verified number in the app's Profile (code sent to the new number), `POST /api/v1/account/phone` copies the Supabase-verified number to the profile, `/me` returns it.
- Shown only when Supabase reports phone sign-in as enabled (`GET /auth/v1/settings`), so nothing appears that can't work. Today it's **off** (`phone_provider_disabled`).
- Founder setup:
  1. Pick an SMS provider supported by Supabase (Twilio Verify, MessageBird, Vonage or Textlocal). For Indian numbers, complete **DLT registration** (entity, sender ID/header and the OTP template) with your provider; unregistered SMS to Indian numbers are blocked by carriers.
  2. Supabase → Authentication → Sign In / Providers → **Phone**: enable, choose the provider, paste its credentials, and set the SMS template to include `{{ .Code }}` (matching your DLT template).
  3. Optional for testing without sending SMS: in the same page add **test phone numbers** with fixed codes (e.g. `919999999999=123456`). Remove them before launch.
  4. Rate limits: Authentication → Rate Limits → SMS per hour.
- One account per number (Supabase enforces unique phones). Signing in with a new number creates the account; setup (name, city, terms) follows.

## Email delivery
- Supabase's built-in sender delivers **only to members of your Supabase organisation** and only a few emails per hour. That's fine for founder testing.
- Before real users: set up custom SMTP (Authentication → Emails → SMTP settings). Resend's free tier with a verified domain is the planned option.

## AI (Anthropic)
- Official SDK `@anthropic-ai/sdk`. Messages API with structured outputs (`output_config.format`), server-side refusal fallbacks (`server-side-fallback-2026-07-01`, `fallbacks: "default"`) on models that support it, and a cached system prompt.
- Per-call usage and estimated cost are logged in `ai_usage`. Prices in `src/domain/ai/pricing.ts` are indicative (from the API reference, 2026-11-03).
- Without a key, AI is off and the workspace uses rule-based replies. Nothing pretends the assistant answered.
- Setup: create a key at console.anthropic.com, **set a monthly spend limit**, then put `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY=...` in `.env.local` (and later in Vercel env vars). Restart the server.

## AI (Google Gemini)
- Official SDK `@google/genai` (3.6.1), Interactions API (`ai.interactions.create`), the style Google's current docs use.
- Request: `system_instruction`, multi-turn `input` steps, `response_format: { type: "text", mime_type: "application/json", schema }` generated from the engine's zod schema with `z.toJSONSchema`, `generation_config.max_output_tokens`, `store: false`, `automatic_continuation: false`. Options: `timeout_ms: 20000`, `retries: { strategy: "none" }`.
- The response is parsed and re-validated with zod. Status `incomplete` → truncated, empty output → treated as a refusal, HTTP 429 → quota (circuit breaker), 401/403 → setup error (circuit breaker), 5xx/timeouts → one escalation to the smart model.
- Models (Google docs, checked 2026-11-28; "Stable" with "Free of charge" on the pricing page): `gemini-3.5-flash-lite` (fast), `gemini-3.8-flash` (smart). Avoid `gemini-2.5-flash` / `gemini-2.5-pro`: they reroute to other models from 2026-12-01.
- Free-tier rate limits aren't published as a fixed table. See https://aistudio.google.com/rate-limit. Limits apply per project, and daily quotas reset at midnight Pacific.
- **Free-tier data terms:** Google may use prompts and responses to improve its products, and human reviewers may read them. "Do not submit sensitive, confidential, or personal information to the Unpaid Services." Free tier = development with test data only. In the EEA, Switzerland and the UK only paid services may be offered to users.
- **Eligibility:** decided per Google Cloud project. If Google returns "free tier is not available for this project", verify the project at https://aistudio.google.com/projects ("Verify project", QR scan with a phone), use a new AI Studio project and verify it, or enable billing (`GEMINI_TIER=paid`). A new key in the same project doesn't help.
- Cost logging: free-tier calls are logged in `ai_usage` with cost 0. On the paid tier, cost is recorded as unknown (null) until Gemini prices are added to `src/domain/ai/pricing.ts`.

## Maps (Leaflet + OpenStreetMap tiles)
- **Status: configured** (no key). Leaflet 1.9.4 renders the map in the browser only. Default tiles: `https://tile.openstreetmap.org/{z}/{x}/{y}.png` with the required "© OpenStreetMap contributors" attribution.
- **Policy:** OSM's tile servers are donated, so heavy use is not allowed (see the OSM Tile Usage Policy). Fine for a low-traffic pilot. Before scaling, set `NEXT_PUBLIC_MAP_TILE_URL` and `NEXT_PUBLIC_MAP_ATTRIBUTION` to a tile provider (free tiers exist) or self-hosted tiles.
- **Place search: OpenStreetMap Nominatim** (`src/server/geo/geocode.ts`, D55). Used when a user searches a place, or when a task has a written location ("Baner, Pune") but no point, so discovery works by distance anywhere in India (`countrycodes=in`).
- Usage policy compliance: one request at a time per server instance with ≥1.1 s between requests, an identifying User-Agent, results cached 24 h (in memory, per instance), no per-keystroke autocomplete. Lookups are rate-limited per user (10/min). When traffic grows, point `NOMINATIM_URL` at a self-hosted or commercial Nominatim-compatible service.
- Data minimisation: only the place text is sent, after `cleanPlaceQuery()` removes phone numbers, emails, ID numbers and house/flat/building parts. Queries are never logged. Results are rounded to ~100 m like every stored point. Attribution "© OpenStreetMap contributors" is shown with search results and on the map.
- If the service is unreachable, the user is told plainly and can pin the spot on the map or share their location; searches fall back to listed-area matching.
- The browser fetches tiles directly from the tile host, which sees the visitor's IP and the viewed map area (like any embedded map). Coordinates are never sent to the tile host as parameters.

## Provider data sources
- Allowed: direct onboarding by SwaDe staff with the provider's consent, voluntary self-registration (`/providers/join`), partnerships with consent, data sources whose terms permit this use. Each record stores its source, a note and the consent time.
- Not allowed: scraping websites, maps or directories, copying listings, inventing providers, contact details, credentials, ratings or availability.
- No external directory API is integrated.

## Diagnostics
- `SWADE_TIMING=1` (server-only, optional): logs each Supabase request's method, path, status and duration. Never logs bodies, headers or query values. Leave unset in production unless investigating latency.

## Android app configuration (Phase 12)
`android/local.properties` (gitignored, template `android/local.properties.example`) holds public values only:
- `swade.apiBaseUrl`: the web app (emulator: `http://10.0.2.2:<port>`; release builds need HTTPS).
- `swade.supabaseUrl` and `swade.supabaseAnonKey`: the same public values as `NEXT_PUBLIC_*`. **The service-role key must never go here.**
- `swade.picovoiceAccessKey`: optional. Picovoice's model ships the AccessKey inside the app, and usage is counted per device against the account's free-tier limits.
