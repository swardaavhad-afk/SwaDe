# Integrations

Runtime status is computed in `src/lib/integrations.ts`. Keep this table in sync with it.

| Capability | Provider (planned) | Status | Env vars | Phase |
| --- | --- | --- | --- | --- |
| Auth + DB + Storage + Realtime | Supabase (project `hhlsidbenfiqmhekmzgb`) | **Auth + DB live** (Storage/Realtime unused yet) | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server jobs only) | 2 |
| AI | Anthropic (default) / OpenAI | Not implemented | `AI_PROVIDER`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` | 4 |
| Payments | Razorpay (test mode first) | Not implemented | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` (+ webhook secret) | 12 |
| Email | Resend (free tier) or Supabase SMTP | Not implemented | `RESEND_API_KEY` | 13 |
| Push | Web Push (VAPID) | Not implemented | VAPID keys | 13 |
| SMS / WhatsApp | MSG91 / Gupshup / Meta WhatsApp Cloud API: needs DLT registration and template approval in India | Not implemented, abstraction only | — | 13 |
| Maps / geocoding | To decide (OpenStreetMap Nominatim with usage limits, or Google/Mapbox, paid) | Not implemented | — | 7 |
| Provider discovery | Self-onboarded providers + operator-entered with recorded source. No scraping | Not implemented | — | 7 / 11 |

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

## Email delivery
- Supabase's built-in sender delivers **only to members of your Supabase organisation** and only a few emails per hour. That's fine for founder testing.
- Before real users: set up custom SMTP (Authentication → Emails → SMTP settings). Resend's free tier with a verified domain is the planned option.
