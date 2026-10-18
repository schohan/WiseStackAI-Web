# Config: Model matcher

| Key | Kind | Required | Used by | Effect when unset |
| --- | --- | --- | --- | --- |
| `enableModelMatcher` | flag | no | Matcher | Workflow stays unavailable for the org. |
| `FEATURE_OPENROUTER_MODEL_MATCHER` | env | no | Matcher | Live OpenRouter chat stays off. Legacy `FEATURE_OPENROUTER_TRIALS` is still accepted. |

Live runs also need the OpenRouter key resolved by model ingestion.
