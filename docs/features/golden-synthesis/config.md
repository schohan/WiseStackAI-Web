# Config: Golden synthesis

| Key | Kind | Required | Used by | Effect when unset |
| --- | --- | --- | --- | --- |
| `FEATURE_GOLDEN_SYNTHESIS` | env | no | Synthesis | In production the feature stays off unless the value is `true` or `1`. Outside production it defaults on. |
| `SYNTHESIS_INFERENCE_ID` | env | no | Synthesis | No model is attached to the job. Live mode then fails with `model_required`. |
| `platformModels.goldenSynthesis` | systemConfig, global | no | Synthesis | When set, this inference id is used instead of `SYNTHESIS_INFERENCE_ID`. Superadmin edits it on Platform models. |
| `INFERENCE_MODE` | control plane env | no | Synthesis, Quick Compare | `mock` (default outside production) writes sample rows and does not call the model. `live` calls the resolved model. |

File size limits use the shared file-storage settings.

The Platform models page shows the synthesis mode. A saved model is stored on the job either way. Mock mode records that the model was not called.
