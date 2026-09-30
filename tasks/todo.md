# Org operational settings & background jobs

## Plan (awaiting confirmation)

### A. Audit log retention (org settings)
- [ ] Schema: `settings.operational.auditLogRetentionWeeks` override (`null`/absent = plan default)
- [ ] Plan defaults (weeks): free=1, starter=2, growth=4, business=12, enterprise=26
- [ ] Resolver: `resolveAuditLogRetentionWeeks(org)` via `normalizeOrganizationPlan`
- [ ] Docs: update audit retention to weeks-based plan defaults

### B. Feature flags, rate limits, maintenance window (systemConfig org scope)
- [ ] Reuse existing `SystemConfigService` merge (plan/tier → org override); do **not** drive runtime flags from `organizations.featureFlags`
- [ ] Expose on tenant detail: all `FEATURE_FLAG_KEYS` (effective + org override state)
- [ ] Expose platform knobs with org override: `apiRateLimitPerMinute`, `maintenanceWindowCron` (fall back `PLATFORM_DEFAULTS` / global / tier)
- [ ] Clear-override deletes org-scoped `systemConfig` rows (revert to plan/global)

### C. Superadmin API + UI
- [ ] Enrich `getOrganizationDetail` with `operational` payload: retention, featureFlags, rateLimit, maintenanceWindow (defaults, overrides, effective)
- [ ] Add `PUT /api/admin/organizations/[orgId]/operational` that:
  - writes retention → `organizations.settings.operational`
  - upserts/deletes org-scoped systemConfig for flags + rate limit + maintenance window
  - audits via existing org.update / system.config_update paths
- [ ] `TenantDetail.svelte`: Operational controls section (retention, flags toggles, rate limit, maintenance cron; show plan/default vs override; clear override)

### D. Background jobs backlog (TODO only — not implemented this PR)
- [ ] Document ops jobs in this file: audit log cleanup by retention, invite/orphan prune (existing TTL note), future maintenance-window aware pause
- [ ] Cleanup will hook `/api/internal/maintenance` beside drift/webhooks

### E. Tests
- [ ] Retention defaults / override / clear
- [ ] Operational PUT: flag override + clear; rate/maintenance upsert + clear
- [ ] Detail payload includes effective values

## Implementation notes
- Retention: store override only (plan upgrades change effective weeks unless overridden).
- Flags/rate/maintenance: persist as `systemConfig` `{ scope: "org", scopeId: orgId }` — matches runtime `getFeatureFlagsForOrg` / `getConfigForOrg` (see lessons.md).
- Superadmin-only; do not expose operational PUT on tenant org-admin routes.
- Keep `organizations.featureFlags` untouched for now (legacy stamp-at-create); runtime continues via SystemConfigService.

## Review
- (pending)

---

# Model Matcher Results: Compare & Rate UX


## Plan
- [x] Dual-pane fixed-height comparator (sync scroll, pickers, expand/focus)
- [x] Pairwise vote bar + optional stars; persist judgments (user + llm_judge)
- [x] Live leaderboard (Elo + W–L); Confirm winner → setWinner
- [x] Gallery mode with truncated cards → Open in Compare

## Review
- Schema: `judgments[]` on match docs; `POST .../judgments` API
- Ranking: `matcher-preference-ranking.ts` (Elo + champ-vs-unrated queue)
- UI: Compare (55vh panes, sticky vote bar) + Gallery + Leaderboard + Save winner
- Tests: ranking unit + flow `addJudgment` (18 passing)

## Phase 0: Economic Foundation

### Plan
- [x] Centralize explicit projected, observed test-run, and platform-credit semantics
- [x] Persist scoped workload profiles and pricing snapshots
- [x] Reuse workload math in analysis, recommendations, evaluations, and budgets
- [x] Add migration, API, compatibility fields, documentation, and focused tests

### Review
- Added org/team/workspace profile precedence with tenant-scoped storage.
- Removed evaluation test-cost scaling as a monthly projection.
- Verified 10 focused and evaluation integration tests; changed-file lint is clean.
- Full Astro check remains blocked by 83 pre-existing repository errors.

## Phase 2: Portfolio Guardrails

### Plan
- [x] Persist scoped cost guardrails and override records
- [x] Build org-level planning aggregation and optimization signals
- [x] Add Planning route, navigation, RBAC, and guardrail controls
- [x] Enforce warning-first guardrails at recommendation/champion selection
- [x] Add migration, focused tests, and FinOps documentation
- [x] Run focused tests, lint, and repository checks

### Review
- Added org/team/workspace guardrail inheritance, warning-first selection enforcement, and audited overrides.
- Added the Planning page/API with champion economics, workload profiles, distinct credit/test-run categories, constrained alternatives, and overlap signals.
- Focused FinOps tests pass (11/11); changed-file lint is clean; `git diff --check` passes.
- Full Vitest run passes 611/614 tests; three unrelated existing suites fail (audit action casing, Stripe credit expectation, and sample dataset cap).
- Full Astro check remains blocked by pre-existing repository-wide type errors; no Phase 2 file diagnostics were reported.

## Phase 3: Governance Foundation

### Plan
- [x] Add tenant-scoped compliance policy CRUD and shared evaluator
- [x] Enforce policy across matching, recommendations, evaluations, and planning
- [x] Add org audit API/UI and unified decision timeline
- [x] Add compliance posture dashboard and Governance navigation
- [x] Add RBAC, feature enforcement, migrations, tests, and docs
- [x] Run focused and repository checks

### Review
- Added HIPAA/GDPR/SOC2 policy CRUD with region/provider allow/deny rules and manual review for unknown metadata; EU AI Act is intentionally excluded.
- Applied the shared evaluator to workspace matching, Model Matcher, recommendations, evaluation candidates, and portfolio alternatives.
- Added the org Governance route with current-policy/current-registry champion posture, drilldowns, policy administration, and append-only audit filters.
- Unified recommendation, winner, champion, override, policy, and role audit events in decision timelines; added tenant-safe indexes and RBAC backfill.
- Governance regression suite passes 95/95 and the broader affected suite passes 80/80. Full Vitest is 618/620 with two unrelated existing billing/dataset failures.
- `git diff --check` and changed-file diagnostics pass (two pre-existing Tailwind suggestions remain). Full build/check remain blocked by unrelated existing synthesis import and repository type errors.
