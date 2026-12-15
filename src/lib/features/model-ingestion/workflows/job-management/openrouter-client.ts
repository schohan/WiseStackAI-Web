import { openRouter } from "../../../../config";
import { providerRequestFailureMessage } from "./provider-http-error";

export interface OpenRouterModelArchitecture {
  modality?: string;
  input_modalities?: string[];
  output_modalities?: string[];
  tokenizer?: string;
  instruct_type?: string | null;
}

export interface OpenRouterModelPricing {
  prompt?: string;
  completion?: string;
  request?: string;
  image?: string;
  image_output?: string;
  image_token?: string;
  audio?: string;
  audio_output?: string;
  web_search?: string;
  internal_reasoning?: string;
  input_cache_read?: string;
  input_cache_write?: string;
  input_cache_write_1h?: string;
  input_audio_cache?: string;
  discount?: number;
  [key: string]: unknown;
}

export interface OpenRouterModelReasoning {
  mandatory?: boolean;
  default_enabled?: boolean;
  default_effort?: string;
  supported_efforts?: string[];
  supports_max_tokens?: boolean;
}

export interface OpenRouterModelLeaderboardScores {
  artificial_analysis?: {
    intelligence_index?: number;
    coding_index?: number;
    agentic_index?: number;
  };
  [key: string]: unknown;
}

export interface OpenRouterModel {
  id: string;
  canonical_slug?: string;
  name: string;
  description?: string;
  created?: number;
  context_length?: number;
  architecture?: OpenRouterModelArchitecture;
  pricing?: OpenRouterModelPricing;
  top_provider?: {
    context_length?: number;
    max_completion_tokens?: number | null;
    is_moderated?: boolean;
  };
  per_request_limits?: Record<string, unknown> | null;
  supported_parameters?: string[];
  default_parameters?: Record<string, unknown> | null;
  supported_voices?: string[] | null;
  knowledge_cutoff?: string | null;
  expiration_date?: string | null;
  hugging_face_id?: string | null;
  reasoning?: OpenRouterModelReasoning;
  benchmarks?: OpenRouterModelLeaderboardScores;
  links?: { details?: string };
}

export interface OpenRouterModelsResponse {
  data: OpenRouterModel[];
}

export class OpenRouterClientError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "OpenRouterClientError";
  }
}

/** Explicit key wins. An empty override falls back to OPENROUTER_API_KEY. */
export function resolveOpenRouterApiKey(override?: string | null): string | undefined {
  const trimmed = override?.trim();
  if (trimmed) return trimmed;
  return openRouter.apiKey;
}

/**
 * Root for one OpenRouter source. A models URL or base URL stored on the
 * provider connection wins over OPENROUTER_MODELS_URL.
 */
export function openRouterApiRoot(input?: {
  modelsUrl?: string | null;
  apiBaseUrl?: string | null;
}): string {
  const models = input?.modelsUrl?.trim();
  if (models) return models.replace(/\/models\/?$/, "").replace(/\/$/, "");
  const base = input?.apiBaseUrl?.trim();
  if (base) return base.replace(/\/$/, "");
  return openRouter.modelsUrl.replace(/\/models\/?$/, "").replace(/\/$/, "");
}

/**
 * The models and endpoints catalogs are public: a missing or rejected bearer
 * token still returns HTTP 200. GET /key is the authenticated check.
 */
export async function verifyOpenRouterApiKey(
  apiKey: string,
  apiRoot: string,
  signal?: AbortSignal,
  request: typeof fetch = fetch,
): Promise<void> {
  const key = apiKey.trim();
  if (!key) {
    throw new OpenRouterClientError("OpenRouter API key is missing");
  }
  const root = apiRoot.replace(/\/$/, "");
  const res = await request(`${root}/key`, {
    headers: {
      accept: "application/json",
      authorization: `Bearer ${key}`,
    },
    signal,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new OpenRouterClientError(
      providerRequestFailureMessage({
        status: res.status,
        body,
        during: "verifying the API key",
        url: `${root}/key`,
      }),
      res.status,
    );
  }
}

function openRouterHeaders(apiKey?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    accept: "application/json",
  };
  const key = resolveOpenRouterApiKey(apiKey);
  if (key) {
    headers.authorization = `Bearer ${key}`;
  }
  return headers;
}

/**
 * OpenRouter defaults `GET /models` to text output. `all` includes embeddings,
 * image, audio, speech, transcription, rerank, and decision models.
 */
export function openRouterModelsListUrl(root: string): string {
  return `${root.replace(/\/$/, "")}/models?output_modalities=all`;
}

export async function fetchOpenRouterModels(
  signal?: AbortSignal,
  apiKey?: string | null,
  apiRoot?: string,
  request: typeof fetch = fetch,
): Promise<OpenRouterModel[]> {
  const root = (apiRoot?.trim() || openRouterApiRoot()).replace(/\/$/, "");
  const url = openRouterModelsListUrl(root);
  const res = await request(url, {
    headers: openRouterHeaders(apiKey),
    signal,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new OpenRouterClientError(
      providerRequestFailureMessage({
        status: res.status,
        body,
        during: "listing models",
        url,
      }),
      res.status,
    );
  }

  const payload = (await res.json()) as OpenRouterModelsResponse;
  if (!Array.isArray(payload.data)) {
    throw new OpenRouterClientError("OpenRouter models API returned unexpected payload");
  }

  return payload.data.filter((m) => typeof m.id === "string" && m.id.includes("/"));
}
