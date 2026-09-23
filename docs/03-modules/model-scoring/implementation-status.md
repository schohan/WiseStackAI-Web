# Model Scoring — implementation status

**Phase:** A (catalog ranking + superadmin UI). Live trial **jobs** live in the Model Matcher module (Phase C OpenRouter chat, mock fallback). Scoring itself remains ranking-only.

## Supported

- Weighted composite score (benchmarks, cost, context, general performance, recency)
- Per-model `manualBoost` (0–100) visible and editable by superadmin
- Category-scoped ranking using registry capability labels
- Persist `scoring` on `inferenceModels`
- Superadmin Scoring tab on `/app/admin/registry?tab=scoring`
- Tenant `GET /api/orgs/:orgId/model-matcher/preview`
- Recompute after registry refresh, profile save (manual button), and boost edit

## Gaps

- TTS/image live inference (trial runs still reject those categories)
- LLM-as-judge
- OpenRouter-backed scoring signals
