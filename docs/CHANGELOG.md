# Changelog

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
