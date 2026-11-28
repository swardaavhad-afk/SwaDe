# Project status

_Last updated: 2026-11-28_

## Summary

| | |
| --- | --- |
| **Current phase** | **Phase 2 (Authentication): code complete, live verification pending** (needs anon key + migration applied) |
| **Deployment** | Not deployed. Code on GitHub: `swardaavhad-afk/SwaDe` (`main`). |
| **Live integrations** | Supabase project `hhlsidbenfiqmhekmzgb` connected by URL. Anon key not yet provided, migration not yet applied. Everything else unconfigured. |
| **Tests** | 55 unit tests passing. Lint and production build clean. RLS integration test (`npm run test:rls`) written but **not yet run** (needs keys + migration). |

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

### Phase 2: Authentication (code complete, not yet verified live)
- `@supabase/ssr` server and browser clients. `src/proxy.ts` refreshes the session and redirects signed-out users away from `/app` and `/onboarding` (optimistic only).
- Migration `supabase/migrations/20261128120000_profiles_and_preferences.sql`: `profiles`, `user_preferences`, sign-up trigger, RLS (owner-only), column-level grants so users can't change their `role`, coordinates allowed only with consent.
- DAL (`src/server/auth/dal.ts`): `getSessionUser` (verified with the Auth server), `requireUser`, `requireOnboardedUser`.
- Server actions: sign up, password sign-in, magic link, sign out, save onboarding/profile. All zod-validated, with generic errors (no account enumeration) and safe `next` redirects.
- Pages: `/signup`, `/signin` (password or email link), `/auth/callback`, `/onboarding` (name, optional Indian mobile, language, area/city or opt-in approximate location rounded to ~1 km), `/app` (placeholder workspace + saved draft), `/app/settings`.
- `/start` and the header show account actions only when accounts are available.

## In progress
Live verification of Phase 2. Blocked on the founder steps below.

## Blockers / needs from founder
1. **Supabase setup** (project `hhlsidbenfiqmhekmzgb`):
   - Put the **anon / publishable key** in `.env.local` (`NEXT_PUBLIC_SUPABASE_ANON_KEY`).
   - Put the **service_role / secret key** in `.env.local` yourself (never share it). It's only used by `npm run test:rls`.
   - Run the migration SQL in Dashboard → SQL Editor.
   - Authentication → URL Configuration: Site URL `http://localhost:3000`, and add redirect URL `http://localhost:3000/auth/callback`.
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
1. Founder completes the Supabase steps above.
2. Run `npm run test:rls`, then manually sign up, confirm, onboard, sign out, sign in (password and link), and edit settings. Fix anything found and mark Phase 2 complete.
3. Then Phase 3: customer workspace.
