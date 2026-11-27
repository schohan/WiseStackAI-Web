# Workflow: Source management

## Trigger and actor

A superadmin manages provider connections from admin provider settings. The HTTP entry points are under `/api/admin/provider-connections`.

## Steps

1. Authorize with `requireAuth` and `requireSuperadmin`.
2. Create, update, import, or delete a `providerConnections` document. `slug` is unique. Adapters are `openrouter`, `openai-compatible`, `anthropic`, and `artificial-analysis`.
3. Encrypt API secrets with AES-256-GCM under `PROVIDER_CREDENTIALS_KEY` before they are stored. API responses use `ProviderConnectionView`, which omits ciphertext and plaintext.
4. Append an audit entry through the audit module.
5. Resolve a key at refresh time from the stored secret, then from the matching environment variable.

## Invariants

- Plaintext secrets are not stored on the connection document and are not returned by the API.
- Aggregate adapters are `openrouter` and `artificial-analysis`. Direct adapters carry `catalogProviderSlug`.
- Status is `active` or `inactive`. Inactive connections are not selected for a refresh.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/provider-connections` | List connections |
| POST | `/api/admin/provider-connections` | Create a connection |
| GET | `/api/admin/provider-connections/:connectionId` | Read one connection |
| PUT | `/api/admin/provider-connections/:connectionId` | Update a connection |
| DELETE | `/api/admin/provider-connections/:connectionId` | Delete a connection |
| POST | `/api/admin/provider-connections/import` | Import connections |

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/model-ingestion/workflows/source-management/provider-connection.schema.ts` | Collection name, adapter union, document shape |
| `apps/control-plane/src/lib/features/model-ingestion/workflows/source-management/provider-connection.service.ts` | Create, update, import, delete |
| `apps/control-plane/src/lib/features/model-ingestion/workflows/source-management/provider-connection.repository.ts` | Mongo access |
| `apps/control-plane/src/lib/features/model-ingestion/workflows/source-management/provider-connection.view.ts` | Secret-free API shape |
| `apps/control-plane/src/lib/features/model-ingestion/workflows/source-management/credentials-crypto.ts` | AES-256-GCM |
| `apps/control-plane/src/lib/features/model-ingestion/workflows/source-management/resolve-credentials.ts` | Key resolution for refresh and inference |
| `apps/control-plane/src/pages/api/admin/provider-connections/` | Routes. Stay under `apps/control-plane/src/pages/` |
| `apps/control-plane/src/lib/db/migrations/026-provider-connections.ts` | Index migration. Stays under `apps/control-plane/src/lib/db/migrations/` |
