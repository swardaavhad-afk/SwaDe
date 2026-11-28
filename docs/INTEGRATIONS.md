# Integrations

Runtime status is computed in `src/lib/integrations.ts`. Keep this table in sync with it.

| Capability | Provider (planned) | Status | Env vars | Phase |
| --- | --- | --- | --- | --- |
| Auth + DB + Storage + Realtime | Supabase | Not implemented | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server jobs only) | 2 |
| AI | Anthropic (default) / OpenAI | Not implemented | `AI_PROVIDER`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` | 4 |
| Payments | Razorpay (test mode first) | Not implemented | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` (+ webhook secret) | 12 |
| Email | Resend (free tier) or Supabase SMTP | Not implemented | `RESEND_API_KEY` | 13 |
| Push | Web Push (VAPID) | Not implemented | VAPID keys | 13 |
| SMS / WhatsApp | MSG91 / Gupshup / Meta WhatsApp Cloud API: needs DLT registration and template approval in India | Not implemented, abstraction only | — | 13 |
| Maps / geocoding | To decide (OpenStreetMap Nominatim with usage limits, or Google/Mapbox, paid) | Not implemented | — | 7 |
| Provider discovery | Self-onboarded providers + operator-entered with recorded source. No scraping | Not implemented | — | 7 / 11 |

## Rules
- An integration counts as available only once it's implemented **and** configured. The UI never offers a capability whose status isn't `configured`.
- Phase 1 note: `ACCOUNTS_IMPLEMENTED = false` keeps all sign-in UI hidden, even if Supabase env vars are present.
- Sandbox or test credentials only until production approval. Never simulate successful payments or messages.
