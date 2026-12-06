# SwaDe platform transformation: audit and phased plan

_Written 2026-12-06 in response to the founder's "Complete Premium Platform Transformation" brief._
_Companion to [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md); phase numbers there stay valid._

## 1. Ground rules for this transformation

- **Keep the real stack.** SwaDe is Next.js 16 (App Router, `cacheComponents`) + Supabase (Postgres, Auth, RLS, PostGIS, Storage) + a native Kotlin/Compose Android app. The brief mentions Express/Prisma/Vite; those aren't in this repo and won't be introduced.
- **Nothing fake.** Prices, ratings, reviews, availability, offers, ETAs and provider locations appear only when they come from real records. Until then the UI says so plainly (e.g. "No ratings yet", "Ask for a quote"). This is both a project non-negotiable and a rule in the brief.
- **Consequential actions need explicit approval**, enforced on the server (existing approval system, D52 for voice).
- **External services need the founder's accounts and credentials.** Code is built against test/sandbox modes and reports honest status until configured (`src/lib/integrations.ts`).

## 2. Audit: what exists today

| Area | Status | Where |
| --- | --- | --- |
| Accounts | ✅ Email + password, magic link (web); in-app signup with 6-digit email code, reset by code, in-app setup (Android, 2026-12-06) | `src/server/auth/`, `android/.../auth/` |
| Email delivery | ❌ Supabase custom SMTP configured but failing ("Error sending confirmation email") | Founder: Supabase Auth logs |
| Service catalog | ✅ 12 active categories + specialities, admin-managed, request fields per category | `service_categories`, `/ops/catalog` |
| Discovery | ✅ Distance search anywhere in India (OSM place lookup, device location, map pin), ranking, comparison, honest gaps | `search_nearby_providers()`, `src/domain/geo/` |
| Requests and AI | ✅ Conversational task engine, clarification, plans, audited execution (AI reply needs an eligible Gemini project) | `src/server/ai/`, `src/server/execution/` |
| Quotes | ✅ Request quotes from chosen providers (with approval), compare, more rounds | `quote_requests`, `quotations` |
| Booking | ✅ Approve a quote → booking request → provider confirms a visit time → in progress → completed with a final price; reschedule, cancel | `bookings` (`requested/confirmed/declined/cancelled/in_progress/completed`) |
| Provider portal | ✅ Dashboard, inbox (quotes and bookings), profile self-edit, availability, pause | `/providers` |
| Admin / ops | ✅ Providers (consent, listing), catalog, demand, dispatch, issues and disputes with audit | `/ops` |
| Issues | ✅ Report a problem with photos, staff handling, escalation | `issues*` |
| Notifications | ✅ In-app with unread badge; ❌ live updates (Realtime), push, SMS, email | `notifications` |
| Maps | ✅ Leaflet + OpenStreetMap tiles, approximate provider positions | `src/components/geo/` |
| Voice | ✅ Android app: push-to-talk, speech in/out, clarification, safe confirmations; wake word built but **not configured** (Picovoice) | `android/` |
| Payments | ❌ None (Razorpay env names reserved only) | — |
| Reviews / ratings | ❌ None (Phase 14) | — |
| Live provider tracking | ❌ None | — |
| Phone OTP login | ❌ None | — |
| Saved addresses, favourites | ❌ None (one saved city/location in preferences) | `user_preferences` |
| Web design | 🟡 Clean but plain; the Android app got the new premium design system on 2026-12-06 | `src/components/`, `android/.../ui/design/` |

## 3. What the founder needs to set up (and roughly what it costs)

| Integration | Needed for | Founder action | Cost (approx.) |
| --- | --- | --- | --- |
| SMS provider for Supabase Phone Auth (Twilio Verify, MessageBird, Vonage or Textlocal) | Mobile OTP login (phase T3), SMS alerts | Create account; in India, **DLT registration** of the sender ID and OTP template is mandatory; paste credentials in Supabase → Auth → Phone | Paid per SMS (≈ ₹0.15–0.60 each) + DLT fees |
| Razorpay | Pay after service (T6) | Sign up; test keys now (free); live mode needs business KYC | Test free; live ≈ 2% per transaction |
| Firebase Cloud Messaging | Push notifications (T7) | Create a Firebase project, add the Android app, download `google-services.json`, create a server key | Free |
| Routing/ETA (Mapbox Directions or Google Routes) | Route line and ETA in live tracking (T5) | Create account and key | Free tiers, then paid |
| Picovoice | "Hey SwaDe" wake word | AccessKey + trained `.ppn` | Free tier available |
| Gemini paid tier (or Anthropic) | Live AI replies with real user data | Enable billing | Usage-based |
| Working SMTP / Resend | Email codes, receipts | Fix Gmail App Password or use Resend | Free tiers |

## 4. Phases

Each phase: build → unit/RLS/API/e2e tests → docs → founder review → commit. A phase that depends on an external account is built in test mode and marked "awaiting credentials" until verified live.

### T1. Premium design system: Android ✅ built 2026-12-06 (verification in progress)
- Midnight/violet/coral palette, light and dark, glass cards over an animated aurora backdrop, floating glass tab bar.
- Home: greeting, ask bar, "Just say it" voice card, illustrated service grid from the live catalog, open requests, honest trust points.
- In-app signup with email code, password reset by code, in-app account setup; restyled assistant (mic orb, bubbles, suggestions), requests, profile.
- APIs: `GET /api/v1/catalog`, `POST /api/v1/onboarding`, `/me` reports `onboarded`.

### T2. Premium design system: web
- Port the same tokens (midnight, violet, coral, lavender) to the web design system, light/dark, glass surfaces, service illustrations, page transitions with reduced-motion support.
- Dashboard: greeting, current area (from preferences or device, with consent), search, voice shortcut (Web Speech API push-to-talk where the browser supports it; browsers can't do a background wake word, and the UI will say so), services, open requests, recently booked.
- Search: live suggestions over the real catalog and specialities, search by provider name (listed providers only), filters on fields that exist (distance, availability confirmed, verification), sorting, recent searches stored on the device.
- No "special offers" or "seasonal recommendations" until there's real data behind them.

### T3. Mobile number OTP (web + Android) 🧪 built 2026-12-06, awaiting the SMS provider
- Supabase Phone Auth: enter number (+91 validation), send code, 6-box entry, resend with countdown, verify, then setup. Handles expired/invalid codes, rate limits and delivery failures with clear messages.
- Existing email accounts can add and verify a phone number (Supabase phone change flow); email becomes optional.
- One account per number (Supabase enforces unique phone); recovery by phone code.
- Built: Android number → code → setup, change number in Profile; web `/signin` mobile tab with resend countdown; verified number flows into the profile; honest "not switched on yet" when Supabase phone auth is off.
- Tested: unit (number parsing, web + Android), live API (`/me` phone, profile number only from a verified phone), auth e2e 15/15 (email unaffected). **Not tested live: sending and verifying a real SMS** (provider off).
- Blocked on: SMS provider + DLT (founder).

### T4. Booking experience and journey timeline
- Step-by-step booking: service → details (catalog request fields, photos) → date and time → address → review → approval. Reuses the task, quote and booking engine; nothing new is booked without approval.
- Prices: provider-stated charges and real quotes only. Optional **provider packages** (provider-defined name, inclusions, price; new table, RLS) so a service can show "from ₹X" when a provider has actually set it.
- Animated journey timeline driven by real booking events, extended with new backend states: `en_route`, `arrived` (provider-set), and payment states from T6. Live updates via Supabase Realtime on bookings and notifications (also delivers the live unread badge, backlog 13.4).

### T5. Live provider tracking (Rapido-style)
- Provider shares location only for an accepted booking while travelling (provider portal on the phone's browser using geolocation with permission; native provider app later). Updates every ~15 s; sharing stops automatically on arrival, cancellation or completion.
- `provider_locations` table: the customer of that booking can read it only while the booking is `en_route`; rows are deleted when tracking ends.
- Customer map: service address, provider position and movement, distance remaining; route line and ETA from a routing service once the key is configured (straight-line distance with a clear label until then).
- No location → a clear status ("Provider hasn't shared location; last update…"), never a made-up position.
- Call (number revealed only after confirmation, as today), in-app messages per booking, support.

### T6. Pay after service (Razorpay, test mode first)
- Provider submits the final bill (exists: final price) → customer reviews and confirms → Razorpay order created on the server → Checkout (web Checkout.js, Android Razorpay SDK) → payment verified on the server (signature) and by **webhook** → receipt.
- `payments` table with idempotency (one successful payment per booking, webhook dedupe), statuses, refunds started by staff, transaction history, invoice PDF/HTML. Cash: provider records, customer confirms.
- Never stores card data; never trusts a frontend "success".
- Blocked on: Razorpay test keys (founder, free).

### T7. Notifications: realtime, push, SMS, voice
- Realtime in-app centre (exists, gains live updates in T4), Android push via FCM for booking and payment events, SMS for critical events once T3's provider exists, spoken announcements in the app when enabled.

### T8. Reviews, ratings and provider verification (IMPLEMENTATION_PLAN phase 14)
- One verified review per completed booking, moderation, provider replies; ratings then appear in discovery and on cards (with review counts).
- Provider document verification by staff (Storage, private), verified badge only after review.

### T9. Profile and personalisation
- Saved addresses (labelled, with map pin), favourite services and providers, booking and payment history, monthly spend from real payments, notification preferences, voice settings, help and support.
- Recommendations from the user's own history (e.g. "Book Ravi Plumbing again"), with a switch to turn them off.

### T10. Provider and admin upgrades
- Provider: accept/reject with reasons, active job with navigation (opens Google Maps), journey updates (`en_route`, `arrived`), earnings from real payments, reviews.
- Admin (`/ops`): payments, refunds, reviews moderation, provider verification, analytics (funnels from real events), platform configuration; role checks on the server as today.

### Voice assistant across phases
- Already: requests by voice, clarification, status, quotes, bookings, safe confirmations, cancellation with confirmation.
- T4–T6 add: "Where is my provider?", "How long will they take?" (from tracking data), "How much did I spend this month?" (from payments), "Connect me to support" (opens an issue or support contact).
- "Suggest the best-rated…" waits for T8 (real ratings).

## 5. Recommended order

T1 (finish verification) → T2 → T4 (booking flow + timeline + Realtime) → T6 (payments, test mode) → T5 (tracking) → T8 (reviews) → T9 → T10 → T7; **T3 starts as soon as the SMS provider and DLT are ready** (it's independent).

## 6. Categories in the brief that SwaDe doesn't list yet

"Salon and beauty" and "Car and bike services": `car_service` exists but is inactive; salon/beauty isn't in the catalog. Adding a category is a seed/migration plus request fields, then an admin activates it once providers exist for it.


## SwaDe Partner (founder brief, 2026-12-06)
Brand decision: both apps keep the navy + blue palette (founder choice over the brief's violet/coral). SwaDe Partner shares the design system and adds the amber "PARTNER" lockup and a navy icon.

- **Built (P1):** shared `core` module; SwaDe Partner app (sign-in/setup shared, register business, Today with availability, Jobs with every booking and quote action, Profile); `/api/v1/partner/*` reusing the portal services; logo mark + Partner lockup + both app icons.
- **Tested:** 11 live API checks (registration rules, availability only when listed, pause/resume, ownership: other businesses' bookings/requests → 404, customers without a business → 404); Android build, lint 0 errors, unit tests; on a phone: welcome, sign-in, registration screen. Not yet on a phone: Today/Jobs/Profile with a listed business and a real booking.
- **Next (P2):** booking-specific **arrival OTP** (customer shows a code, partner enters it; new migration, founder applies), `en_route`/`arrived` journey states, live location while travelling (T5), push notifications (FCM) for new requests, earnings once payments exist (T6), document verification (T8).
