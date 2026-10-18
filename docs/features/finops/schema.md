# Schema: FinOps

## Writes

| Collection | Workflow | Purpose |
| --- | --- | --- |
| `workloadProfiles` | Planning | Scoped profile (org, team, or workspace) used for cost projection. |
| `costGuardrailPolicies` | Guardrails | Warning thresholds. |
| `costGuardrailOverrides` | Guardrails | Audited decision to proceed past a warning. |

## Reads

| Collection | Workflow | Why it is not owned here |
| --- | --- | --- |
| `inferenceModels` | Planning | Model registry owns prices. Projection reads them. |
| `systemConfig` | Both | System config owns the feature flags. |
