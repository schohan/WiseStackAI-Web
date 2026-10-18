# Config: FinOps

| Key | Kind | Required | Used by | Effect when unset |
| --- | --- | --- | --- | --- |
| `enableTcoDashboard` | flag | no | Planning | Planning routes throw `FinOpsFeatureDisabledError`. |
| `enableCostGuardrails` | flag | no | Guardrails | Guardrail checks are skipped as disabled. |

No FinOps-specific env var.
