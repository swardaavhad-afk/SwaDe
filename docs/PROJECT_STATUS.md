# Project status

_Last updated: 2026-11-28_

## Summary

| | |
| --- | --- |
| **Current phase** | Phase 1 complete → **next: Phase 2 (Authentication)** |
| **Deployment** | Not deployed. Runs locally (`npm run dev` / `npm run build && npm start`). |
| **Live integrations** | None. Supabase, AI, payments, email, SMS, WhatsApp and maps are all unconfigured or not implemented. |
| **Tests** | 30 unit tests passing. Typecheck, lint and production build clean. Manual browser checks done via headless Chrome. |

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

## In progress
Nothing.

## Blockers / needs from founder
1. **Supabase project** (free tier) for Phase 2: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Also install the Supabase CLI for local migrations (needs Docker), or use a hosted dev project.
2. **AI provider key** for Phase 4: Anthropic recommended (`AI_PROVIDER=anthropic`, `ANTHROPIC_API_KEY`).
3. **Contact inbox** address for `/contact` (`NEXT_PUBLIC_CONTACT_EMAIL`).
4. **Legal review** of privacy and terms before collecting any personal data (DPDP Act 2023).
5. Decision: **launch city / area** (affects provider sourcing in Phase 7).

## Known issues
- No offline service worker yet; the PWA is installable but has no offline mode.
- No dark mode (tokens are ready for it).
- No CSP header yet (planned with nonces in Phase 17).
- If sessionStorage is blocked (some private modes), the request doesn't carry to `/start` and the user retypes it.

## Next action
Phase 2: Supabase client setup (`@supabase/ssr`), auth (email OTP/magic link + password), onboarding, `profiles` and `user_preferences` migrations with RLS, protected `/app` routes, then carry the `/start` draft into the first task. Flip `ACCOUNTS_IMPLEMENTED` in `src/lib/integrations.ts` only once this is tested.
