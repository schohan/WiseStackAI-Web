# Access: FinOps

| Check | Who | Workflows | Where it is enforced |
| --- | --- | --- | --- |
| `enableTcoDashboard` | Organization | Planning | `requireFinOpsPlanning` in `finops-access.ts` |
| `enableCostGuardrails` | Organization | Guardrails | `requireCostGuardrails` in `finops-access.ts` |

Both flags are org-scoped `systemConfig` feature flags. A disabled flag throws `FinOpsFeatureDisabledError`.
