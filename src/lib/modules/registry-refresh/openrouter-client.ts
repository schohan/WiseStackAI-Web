import { openRouter } from "../../config";

export interface OpenRouterModelArchitecture {
  modality?: string;
  input_modalities?: string[];
  output_modalities?: string[];
  tokenizer?: string;
  instruct_type?: string | null;
}

export interface OpenRouterModel {
  id: string;
  name: string;
  description?: string;
  context_length?: number;
  architecture?: OpenRouterModelArchitecture;
  pricing?: {
    prompt?: string;
    completion?: string;
    request?: string;
    image?: string;
  };
  top_provider?: {
    max_completion_tokens?: number | null;
    is_moderated?: boolean;
  };
  supported_parameters?: string[];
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

export async function fetchOpenRouterModels(
  signal?: AbortSignal,
): Promise<OpenRouterModel[]> {
  const headers: Record<string, string> = {
    accept: "application/json",
  };
  if (openRouter.apiKey) {
    headers.authorization = `Bearer ${openRouter.apiKey}`;
  }

  const res = await fetch(openRouter.modelsUrl, { headers, signal });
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
