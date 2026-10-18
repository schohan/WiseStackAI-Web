# Schema: Model registry

## Writes

| Collection | Workflow | Purpose |
| --- | --- | --- |
| `providers` | Catalog | Provider metadata. Ingestion also creates and updates rows during refresh. |
| `inferenceModels` | Catalog, staged promote | Live catalog. Promote inserts or updates a row from staging. |
| `stagedModels` | Staged promote | Staging area. Ingestion upserts rows. Promote and demote read them and update promotion state. |

## Reads

| Collection | Workflow | Why it is not owned here |
| --- | --- | --- |
| `modelCollections` | Catalog | Model collections owns named lists. The registry UI links to that tab. |
| `registryRefreshJobs` | Staged promote | Model ingestion owns the run record. Provenance reads it. |
