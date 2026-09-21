import { openRouter } from "../../config";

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

export interface OpenRouterModelBenchmarks {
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
  benchmarks?: OpenRouterModelBenchmarks;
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

function openRouterHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    accept: "application/json",
  };
  if (openRouter.apiKey) {
    headers.authorization = `Bearer ${openRouter.apiKey}`;
  }
  return headers;
}

export async function fetchOpenRouterModels(
  signal?: AbortSignal,
): Promise<OpenRouterModel[]> {
  const res = await fetch(openRouter.modelsUrl, {
    headers: openRouterHeaders(),
    signal,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new OpenRouterClientError(
      `OpenRouter models API failed (${res.status}): ${body.slice(0, 200)}`,
      res.status,
    );
  }

  const payload = (await res.json()) as OpenRouterModelsResponse;
  if (!Array.isArray(payload.data)) {
    throw new OpenRouterClientError("OpenRouter models API returned unexpected payload");
  }

  return payload.data.filter((m) => typeof m.id === "string" && m.id.includes("/"));
}
