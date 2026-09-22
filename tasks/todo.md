# Model Trials — implementation plan

**Status:** Phase C complete; Phase D (PRD / UC docs) not started  
**Approved:** 2026-09-22

Product name: **Model Trials**. A prompt-and-context bake-off against the top 10 ranked models in a category. Sibling to Evaluations inside a workspace — not a new sidebar item, not an evaluation document.

Evaluations stay dataset-backed, metric-scored, champion/drift jobs. Trials are one prompt, auto-picked models, live outputs. Catalog Compare (`CompareView` / UC-1.4) stays a spreadsheet of published scores.

**Locked defaults**
- IA: Trials live inside a workspace, sibling to Evaluations
- V1 live run: text generation only (Text-to-text / Chat). Scoring/ranking work for every category; live TTS/image is later
- Real OpenRouter chat inference in Phase C (mock fallback for tests)
- Superadmin Scoring tab on `/app/admin/registry`

---

## Plan

### Phase A — Scoring + admin (no live calls)
- [x] Scoring schema, formula, persist `scoring` on `inferenceModels`
- [x] `systemConfig` key `modelScoring` (weights, topN, recency half-life, category benches)
- [x] Recompute after registry refresh, profile save, and manual boost
- [x] Superadmin Scoring tab (weights + model table + inline `manualBoost`)
- [x] Admin scoring APIs
- [x] Tenant preview top-N API (`GET /api/orgs/:orgId/trials/preview`)
- [x] Unit tests for formula (normalization, recency, boost pins to top, category isolation)
- [x] Module docs stub (`docs/03-modules/model-scoring/`)
- [x] RBAC `trial.read` / `trial.run`, flag `enableModelTrials`

### Phase B — Trial jobs (mock inference)
- [x] `modelTrials` collection + workspace Trials tab/wizard/results
- [x] Credits, poll, cancel, winner → shortlist
- [x] Platform Ops Trials tab
- [x] Mock execution-plane `/trials/run`

### Phase C — Real text inference
- [x] OpenRouter chat client, feature/env flag, partial failure handling

### Phase D — Documentation
- [ ] Feature PRD `docs/00-product/model-trials.md`
- [ ] UC-1.13 / UC-0.7, glossary, eval pipeline, e2e, README, LLM context

### Later (not V1)
- [ ] TTS/image live run, LLM-as-judge, replace top 10 by hand, top-level nav

---

## Score formula

```
computedScore = 100 * (
  wBench  * benchNorm +
  wCost   * (1 - costNorm) +
  wCtx    * contextNorm +
  wPerf   * generalPerfNorm +
  wRecency * recencyNorm
)
finalScore = computedScore + manualBoost   # manualBoost 0–100, default 0
```

Default weights: benches 0.40, cost 0.20, context 0.15, general perf 0.15, recency 0.10. Recency exponential decay, half-life 180 days; unknown date = 0.3. Missing factors use cohort median. Sort by `finalScore` desc, then cheaper, then newer. Top N = 10.

---

## Review

Phase C shipped: Execution Plane OpenRouter `chat/completions` (TS mock used by `dev:full`, plus Python `/trials` parity), gated by `FEATURE_OPENROUTER_TRIALS` + `OPENROUTER_API_KEY`. `metadata.mock_scenario` still forces mock. Mixed per-model errors complete the job and keep credits; all-fail refunds. Winner picker only accepts successful outputs. Next is Phase D (PRD / UC-1.13).

Trials tab: `enableModelTrials` now resolves from current plan ids (`starter`, `growth`, `business`, `enterprise`). A Starter org no longer misses the flag because system config still keyed `team` / `platform`.

---

# Prior completed work

## PRD docs: golden synthesis + Platform Ops
- [x] Canonical product specs and module docs

## Admin Ops UI — Execution Plane Visibility
- [x] `/admin/*` ops dashboard, eval runs, synthesis, registry refresh
