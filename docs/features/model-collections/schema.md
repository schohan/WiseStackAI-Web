# Schema: Model collections

## Writes

| Collection | Workflow | Purpose |
| --- | --- | --- |
| `modelCollections` | Collections | Named list: `inferenceIds`, optional resolved `modelIds`, sharing scope. |

## Reads

| Collection | Workflow | Why it is not owned here |
| --- | --- | --- |
| `inferenceModels` | Collections | Model registry owns the live catalog. Resolver reads it to map inference ids to catalog model ids. |
