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
