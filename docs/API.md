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
