# SwaDe

**You ask. We make it happen.** An AI-powered task execution and orchestration platform, starting in India.

> Status: early development. Phases 0–3, 5 (task plans) and 6 (approvals + execution engine) verified live. Phase 4 (AI assistant, Gemini or Anthropic) is built; a live AI reply awaits an eligible Gemini project.
> The AI engine and task execution are not built yet. See [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md).

## Quick start

Requires Node.js ≥ 22 (developed on 24).

```bash
npm install
cp .env.example .env.local   # optional: everything works without credentials
npm run dev                  # http://localhost:3000
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / serve |
| `npm run check` | Typecheck + lint + unit tests |
| `npm test` | Unit tests (Vitest) |
| `npm run test:rls` | RLS integration test against Supabase (needs service-role key) |
| `npm run test:e2e-auth` | Browser auth journey (needs a running server + service-role key) |
| `npm run test:e2e-workspace` | Browser workspace journey (`WIDTH=1280` for desktop) |
| `node scripts/screenshot.mjs <url> <out.png> [w] [h]` | Responsive screenshot using local Chrome |

## Documentation

| Doc | Purpose |
| --- | --- |
| [PROJECT_STATUS](docs/PROJECT_STATUS.md) | Where things stand, blockers, next action |
| [IMPLEMENTATION_PLAN](docs/IMPLEMENTATION_PLAN.md) | Phased roadmap |
| [TASK_BACKLOG](docs/TASK_BACKLOG.md) | Prioritised pending work |
| [ARCHITECTURE](docs/ARCHITECTURE.md) | System, AI and execution architecture |
| [DATABASE](docs/DATABASE.md) | Schema, migrations, RLS |
| [DESIGN_SYSTEM](docs/DESIGN_SYSTEM.md) | Tokens, typography, components |
| [API](docs/API.md) | Endpoints and contracts |
| [SECURITY](docs/SECURITY.md) | Threat model and checklist |
| [TESTING](docs/TESTING.md) | Test strategy and results |
| [INTEGRATIONS](docs/INTEGRATIONS.md) | Integration status and credentials |
| [PRODUCT_DECISIONS](docs/PRODUCT_DECISIONS.md) | Decision log |
| [COSTS](docs/COSTS.md) | Infrastructure cost estimate |
| [CHANGELOG](docs/CHANGELOG.md) | Changes by phase |
