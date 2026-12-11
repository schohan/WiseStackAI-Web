# E2E Tests (Playwright)

Tests are derived from [docs/00-product/e2e-test-scenarios.md](../../docs/00-product/e2e-test-scenarios.md).

## Setup

1. Install browsers (once): `pnpm exec playwright install chromium`
2. Copy `apps/control-plane/.env.e2e.example` to `apps/control-plane/.env.e2e` (git-ignored) and fill in the logins and secrets.
3. Start the app against the e2e config: `pnpm dev:e2e` (loads `apps/control-plane/.env.e2e`, default http://localhost:4321)
4. Optional: set `PLAYWRIGHT_BASE_URL` and auth in `apps/control-plane/.env.e2e` (Playwright loads it):
   - `PLAYWRIGHT_BASE_URL=http://localhost:4321`
   - `E2E_SUPERADMIN_EMAIL`, `E2E_SUPERADMIN_PASSWORD`
   - `E2E_ORG_ADMIN_EMAIL`, `E2E_ORG_ADMIN_PASSWORD`

Seeded users (e.g. from `pnpm db:seed`) must exist for login-based tests.

## Commands

- `pnpm test:e2e` — run all E2E tests
- `pnpm test:e2e:ui` — run with Playwright UI
- `pnpm test:e2e:headed` — run in headed browser

## Structure

- `fixtures/auth.ts` — login helpers and auth credentials from env
- `superadmin.spec.ts` — F-1 to F-5 (tenant provision, manage, registry, health, billing)
- `org-admin.spec.ts` — F-6, F-7 (onboard, invite, members)
- `engineering-leader.spec.ts` — F-8 (dashboard, approve, export, decisions)
- `aiml-engineer.spec.ts` — F-9 to F-16 (registry, presets, compare, recommendations, datasets, benchmarks, share, decisions)
- `platform-lead.spec.ts` — F-17 (reports, decision history)
- `finance-user.spec.ts` — F-18 (cost, budget, export)
- `purchase-upgrade.spec.ts` — F-19 to F-21 (billing, add-ons, credits)
- `edge-tenant-isolation.spec.ts` — tenant lifecycle (suspend/reactivate) and cross-tenant isolation
