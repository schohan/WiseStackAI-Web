# Config: Model scoring

| Key | Kind | Required | Used by | Effect when unset |
| --- | --- | --- | --- | --- |
| `modelScoring` | `systemConfig` | no | Scoring | The service uses the built-in profile. Weights must be non-negative and sum to 1 (±0.001) when a profile is saved. |
| `enableModelMatcher` | flag | no | Scoring preview | Tenant preview stays closed when the flag is off. |

No scoring-specific env var.
