# API

_No application API endpoints exist yet. Phase 1 is fully static, and the request quick read runs client-side with no network calls._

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
