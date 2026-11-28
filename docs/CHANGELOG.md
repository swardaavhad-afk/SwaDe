# Changelog

## 2026-11-28: Phase 2 verified live

### Added
- `/auth/confirm` token-hash link handler (works across devices; enables testing without sending email).
- `scripts/lib/cdp.mjs` CDP driver and `scripts/e2e-auth.mjs` (`npm run test:e2e-auth`), a 15-step browser journey.

### Verified
- Migration applied to `hhlsidbenfiqmhekmzgb`. `npm run test:rls` 13/13, `npm run test:e2e-auth` 15/15.

## 2026-11-28: Phase 2 (authentication, code complete)

### Added
- GitHub remote `swardaavhad-afk/SwaDe`.
- Supabase SSR clients, `src/proxy.ts` session refresh and optimistic protection of `/app` and `/onboarding`.
- Migration: `profiles`, `user_preferences`, sign-up trigger, owner-only RLS, column grants, consent constraint on coordinates.
- DAL (`getSessionUser`, `requireUser`, `requireOnboardedUser`), auth server actions, `/auth/callback`.
- Pages: `/signup`, `/signin` (password or email link), `/onboarding`, `/app`, `/app/settings`.
- UI: `Field`/`TextField`/`SelectField`/`FormAlert`, `SubmitButton`.
- Auth schemas with Indian mobile normalisation and open-redirect-safe `next` (25 new tests).
- `scripts/test-rls.mjs` (`npm run test:rls`).

### Changed
- `ACCOUNTS_IMPLEMENTED = true`. Accounts still appear only when Supabase keys are configured.
- `/start` and the site header offer account actions when available.

### Fixed during build
- The Supabase server client checked config before `cookies()`, which broke prerendering. It now reads cookies first, and the DAL returns no user when unconfigured.

## 2026-11-28: Phase 0 + Phase 1

### Added
- Next.js 16.4 app (App Router, TS strict, Tailwind 4, ESLint, Cache Components), Vitest.
- Domain core: task state machine (17 states, guarded transitions), action-risk and approval checks, intent catalogue, rule-based quick-read classifier, request schema. 30 unit tests.
- Env and integration-status modules with honest capability reporting.
- Design system: tokens, Geist + Instrument Serif, Button, Badge, Container, SectionHeading, Logo.
- Public website: homepage (12 sections), `/start` quick-read flow, about, contact, careers, help, trust, privacy (draft), terms (draft), 404, error boundary.
- Working request composer with validation, example chips and example cards.
- PWA manifest, icons (rendered from SVG with headless Chrome), robots, sitemap.
- Security headers. `poweredByHeader` off.
- `scripts/screenshot.mjs`: dependency-free responsive screenshots and scripted flows via CDP.
- Documentation set in `docs/`, `CLAUDE.md`, `.env.example`.

### Fixed during QA
- The logo read as a question mark. Redesigned it as an S-shaped route.
- Emergency requests showed a normal booking flow under the alert. That flow is now suppressed.
- Quantity chip said "options" for quotation requests. It now says "quotations".
