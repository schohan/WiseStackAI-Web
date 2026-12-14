# Runbook: Platform setup (providers, default models, feature flags)

## What and when

A superadmin connects model providers, checks the default models every org starts with, and turns features on or off. Do this once per environment, then again whenever a provider or key changes. Superadmin only.

## Code path

1. Provider connections: `/app/admin/registry?tab=sources` (`apps/control-plane/src/pages/app/admin/registry.astro`; the old `/app/admin/providers` page redirects there) → `apps/control-plane/src/pages/api/admin/provider-connections/index.ts`. A model is callable only if an active connection covers it (OpenRouter covers any `vendor/model` id).
2. Model catalog refresh: `/app/admin/jobs` schedules registry refreshes. See `docs/features/model-ingestion.md`.
3. Default models: `apps/control-plane/src/pages/app/admin/platform-models.astro` → `apps/control-plane/src/pages/api/admin/platform-models/index.ts` → `apps/control-plane/src/lib/modules/platform-models/platform-models.ts`.
   - Resolution order in `resolvePlatformModel`: org choice → superadmin choice → `SYNTHESIS_INFERENCE_ID` (Text only) → stored default → none.
   - `pickDefaultModel` picks the default the first time it is needed: a preferred cheap model, else the cheapest paid model that suits the input. It is stored under `platformModels.defaults.<useCase>`.
   - Image and Audio / video accept only chat models that read that input (`modelServesModality`).
4. Feature flags: `apps/control-plane/src/pages/app/admin/features.astro` → `apps/control-plane/src/pages/api/admin/features/index.ts` → `SystemConfigService.isFeatureEnabled` in `apps/control-plane/src/lib/modules/system-config/system-config.service.ts`.

## Data

| Collection or key | Notes |
| --- | --- |
| `providerConnections` | Status must be `active` |
| `inferenceModels` | The catalog; `capabilities` decide what an input type can use |
| `systemConfig` `platformModels.<useCase>` (global) | Superadmin's choice |
| `systemConfig` `platformModels.defaults.<useCase>` (global) | The automatic default |

## Settings

`SYNTHESIS_INFERENCE_ID` (optional Text override), `INFERENCE_MODE` (`mock` or `live`), and `OPENROUTER_API_KEY` as the fallback key for OpenRouter models.

## Test it

- Unit: `npx vitest run apps/control-plane/src/test/modules/platform-models`.
- E2E: `pnpm test:e2e superadmin.spec.ts`.
- Manual: on Admin → Default models, Text shows a model with source "Default". Search "gemini" on the Image row; only image-reading models appear. Choose one, then "Reset to default".

## Debug it

- `db.systemConfig.find({key:/^platformModels/})` shows what is stored.
- `db.providerConnections.find({}, {slug:1, status:1})` shows what can be called.
- The top of the Default models page shows whether inference is mock or live.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| "No model is available for drafting…" | No active provider connection, so no default can be picked | Add one, then "Pick the default again" |
| The Default models page warns that no default can be picked | Same as above | Same |
| "This model does not write text…" | The model only transcribes or makes images | Choose a chat model |
| Drafting works in mock mode but fails in live mode | The provider connection's key is missing or wrong | Fix the connection; no restart needed, the worker reads it per call |

## Undo

"Reset to default" or "Clear" on each row removes the superadmin's choice. Delete `platformModels.defaults.*` to force a fresh automatic pick.
