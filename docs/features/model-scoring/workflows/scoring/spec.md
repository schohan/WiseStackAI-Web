# Workflow: Scoring

## Trigger and actor

A superadmin changes the scoring profile or a boost. A registry refresh calls recompute when ingest succeeds.

## Steps

1. Load the `modelScoring` profile.
2. Extract scoring subjects from inference documents.
3. Rank with the pure formula.
4. Persist `scoring` on each inference document.

## Invariants

- Profile weights are non-negative and sum to 1 (±0.001).
- `finalScore` includes `manualBoost`. `computedScore` does not.
- Scoring does not create or delete catalog rows.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/scoring/profile` | Read the global profile |
| PUT | `/api/admin/scoring/profile` | Save the profile |
| POST | `/api/admin/scoring/recompute` | Recompute all scores |
| GET | `/api/admin/scoring/models` | Scored model list |

Tenant preview is `POST /api/orgs/:orgId/quick-compare/preview`.

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/model-scoring/workflows/scoring/model-scoring.schema.ts` | Profile and persisted scoring shape |
| `apps/control-plane/src/lib/features/model-scoring/workflows/scoring/model-scoring.formula.ts` | Pure ranking |
| `apps/control-plane/src/lib/features/model-scoring/workflows/scoring/model-scoring.extract.ts` | Inference document to scoring subject |
| `apps/control-plane/src/lib/features/model-scoring/workflows/scoring/model-scoring.service.ts` | Persist, preview, boost |
| `apps/control-plane/src/components/admin/AdminScoringPanel.svelte` | Scoring tab. Stays under `apps/control-plane/src/components/` |
