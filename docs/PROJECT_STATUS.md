# Project status

_Last updated: 2026-11-28_

## Summary

| | |
| --- | --- |
| **Current phase** | Phase 2 (Authentication) **complete and verified live** → **next: Phase 3 (Customer workspace)** |
| **Deployment** | Not deployed. Code on GitHub: `swardaavhad-afk/SwaDe` (`main`). |
| **Live integrations** | Supabase project `hhlsidbenfiqmhekmzgb`: Auth + Postgres live, migration applied. Built-in email sender only (no custom SMTP). Everything else unconfigured. |
| **Tests** | 55 unit tests ✅. RLS integration 13/13 ✅. Browser auth journey 15/15 ✅. Lint and build clean. |

## Completed

### Phase 0: Inspection and architecture
- Project was empty. Initialised Next.js 16.4 (App Router, TypeScript strict, Tailwind 4, ESLint), git, Vitest.
- Documentation set in `docs/`, plus `CLAUDE.md` with session rules.
- Domain core (pure, tested, ready for later phases):
  - `src/domain/tasks/`: 17-state task machine with guarded transitions. Only the user can approve. The AI can't approve, resolve approvals or complete tasks. Completion needs evidence.
  - `src/domain/approvals/risk.ts`: low/medium/high action-risk classification and `approvalCovers()` scope, expiry and amount checks.
  - `src/domain/intents/`: intent and service-category catalogue, plus a deterministic quick-read classifier.
  - `src/domain/requests/request-schema.ts`: shared zod schema for request text.
  - `src/lib/env.ts`, `src/lib/integrations.ts`: optional env config and honest capability report.

### Phase 1: Design system and public website
- Design tokens (warm paper, charcoal ink, teal-green accent), Geist + Instrument Serif, the SwaDe mark (S-shaped route with a destination dot).
- UI primitives: Button, Badge, Container, SectionHeading, Logo.
- Homepage with all 12 sections: hero, how it works, examples, find and book, quotations, arrange, trust, execution modes, supported tasks, FAQ, CTA, footer.
- **Working request composer**: validates, then carries the request (sessionStorage only) to `/start`. There it shows a rule-based quick read: intent, service, detected timing, location, budget and quantity, what SwaDe will ask, and emergency guidance. It says clearly that no AI ran and nothing was sent.
- 7 example tasks and 3 "try this" use-case buttons, all entering the same flow.
- Content pages: about, contact (env-driven email, no invented details), careers (honest "not hiring"), help, trust, privacy (draft), terms (draft).
- 404, error boundary, PWA manifest and icons (192, 512, maskable, apple), robots, sitemap, baseline security headers.
- Responsive checks at 390px and 1280–1440px. No horizontal overflow.

### Phase 2: Authentication (verified live 2026-11-28)
- `@supabase/ssr` server and browser clients. `src/proxy.ts` refreshes the session and redirects signed-out users away from `/app` and `/onboarding` (optimistic only).
- Migration `supabase/migrations/20261128120000_profiles_and_preferences.sql`: `profiles`, `user_preferences`, sign-up trigger, RLS (owner-only), column-level grants so users can't change their `role`, coordinates allowed only with consent.
- DAL (`src/server/auth/dal.ts`): `getSessionUser` (verified with the Auth server), `requireUser`, `requireOnboardedUser`.
- Server actions: sign up, password sign-in, magic link, sign out, save onboarding/profile. All zod-validated, with generic errors (no account enumeration) and safe `next` redirects.
- Pages: `/signup`, `/signin` (password or email link), `/auth/callback`, `/onboarding` (name, optional Indian mobile, language, area/city or opt-in approximate location rounded to ~1 km), `/app` (placeholder workspace + saved draft), `/app/settings`.
- `/start` and the header show account actions only when accounts are available.
- `/auth/confirm` (token-hash links) works across devices. `/auth/callback` (PKCE) handles default email templates.

## In progress
Nothing.

## Blockers / needs from founder
1. **Recommended (5 min):** switch the Supabase email templates to the cross-device link (see INTEGRATIONS.md → Email templates). Until then, email links must be opened in the same browser that requested them.
2. **AI provider key** for Phase 4: Anthropic recommended (`AI_PROVIDER=anthropic`, `ANTHROPIC_API_KEY`).
3. **Contact inbox** address for `/contact` (`NEXT_PUBLIC_CONTACT_EMAIL`).
4. **Legal review** of privacy and terms before collecting any personal data (DPDP Act 2023).
5. Decision: **launch city / area** (affects provider sourcing in Phase 7).

## Known issues
- No offline service worker yet; the PWA is installable but has no offline mode.
- No dark mode (tokens are ready for it).
- No CSP header yet (planned with nonces in Phase 17).
- If sessionStorage is blocked (some private modes), the request doesn't carry to `/start` and the user retypes it.

- Supabase's built-in email sender only delivers to your organisation's team members and is heavily rate-limited. Real users need custom SMTP (e.g. Resend free tier) before launch.
- Account deletion isn't self-service yet (needs a server job with the service-role key). It's in the backlog.
- The draft request shows on `/app` but can't become a task until Phases 3–5.

## Next action
Phase 3: customer workspace (sidebar, new task composer, conversation, task lists, settings), with conversations persisted. Needs `conversations`/`messages` tables + RLS, and the Playwright or CDP e2e harness extended.
