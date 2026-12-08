# Config: Model ingestion

Defined in `apps/control-plane/src/lib/config.ts`. No ingestion-specific `systemConfig` key and no ingestion feature flag.

| Key | Kind | Required | Used by | Effect when unset |
| --- | --- | --- | --- | --- |
| `PROVIDER_CREDENTIALS_KEY` | env | yes, to store or decrypt secrets | Source management | Credential encrypt and decrypt throw. The value is a 32-byte key, base64-encoded. |
| `OPENROUTER_API_KEY` | env | no | Job management | OpenRouter calls fall back to the key stored on the provider connection. Missing both leaves the source without a key. |
| `OPENROUTER_MODELS_URL` | env | no | Job management | Defaults to `https://openrouter.ai/api/v1/models`. |
| `ARTIFICIAL_ANALYSIS_API_KEY` | env | no | Job management | Artificial Analysis calls fall back to the key stored on the provider connection. Without a key and an Artificial Analysis connection, models only get the indexes OpenRouter carries, and most scores fall back to the no-data prior (see model scoring). |
| `ARTIFICIAL_ANALYSIS_MODELS_URL` | env | no | Job management | Defaults to `https://artificialanalysis.ai/api/v2/data/llms/models`. |
