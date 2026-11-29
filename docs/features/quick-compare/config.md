# Config: Quick Compare

| Key | Kind | Required | Used by | Effect when unset |
| --- | --- | --- | --- | --- |
| `enableQuickCompare` | flag | no | Quick Compare | Workflow stays unavailable for the org. |
| `FEATURE_OPENROUTER_QUICK_COMPARE` | env | no | Quick Compare | Live OpenRouter chat stays off. Legacy `FEATURE_OPENROUTER_TRIALS` is still accepted. |

Live runs also need the OpenRouter key resolved by model ingestion.
