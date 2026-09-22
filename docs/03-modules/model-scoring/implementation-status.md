# Model Scoring — implementation status

**Phase:** A (catalog ranking + superadmin UI). Live trial runs are not implemented yet.

## Supported

- Weighted composite score (benchmarks, cost, context, general performance, recency)
- Per-model `manualBoost` (0–100) visible and editable by superadmin
- Category-scoped ranking using registry capability labels
- Persist `scoring` on `inferenceModels`
- Superadmin Scoring tab on `/app/admin/registry?tab=scoring`
- Tenant `GET /api/orgs/:orgId/trials/preview`
- Recompute after registry refresh, profile save (manual button), and boost edit

## Gaps

- Model Trials create/run UI and execution-plane jobs (Phase B/C)
- TTS/image live inference
- LLM-as-judge
- Platform Ops trials tab
