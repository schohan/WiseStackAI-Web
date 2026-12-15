import { artificialAnalysis } from "../../../../config";
import { providerRequestFailureMessage } from "./provider-http-error";

export interface ArtificialAnalysisCreator {
  id?: string;
  name: string;
  slug: string;
}

export interface ArtificialAnalysisModel {
  id: string;
  name: string;
  slug: string;
  release_date?: string;
  model_creator?: ArtificialAnalysisCreator;
  evaluations?: Record<string, number>;
  pricing?: {
    price_1m_input_tokens?: number;
    price_1m_output_tokens?: number;
    price_1m_blended_3_to_1?: number;
  };
  median_output_tokens_per_second?: number;
  median_time_to_first_token_seconds?: number;
  median_time_to_first_answer_token?: number;
}

interface ArtificialAnalysisModelsResponse {
  status?: number;
  data?: ArtificialAnalysisModel[];
}

export class ArtificialAnalysisClientError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ArtificialAnalysisClientError";
  }
}

/** Explicit key wins. An empty override falls back to ARTIFICIAL_ANALYSIS_API_KEY. */
export function resolveArtificialAnalysisApiKey(override?: string | null): string | undefined {
  const trimmed = override?.trim();
  if (trimmed) return trimmed;
  return artificialAnalysis.apiKey;
}

export async function fetchArtificialAnalysisModels(
  signal?: AbortSignal,
  apiKey?: string | null,
  modelsUrl?: string | null,
  request: typeof fetch = fetch,
): Promise<ArtificialAnalysisModel[]> {
  const key = resolveArtificialAnalysisApiKey(apiKey);
  if (!key) {
    throw new ArtificialAnalysisClientError(
      "Artificial Analysis API key is not configured",
    );
  }

  const url = modelsUrl?.trim() || artificialAnalysis.modelsUrl;
  const res = await request(url, {
    headers: {
      accept: "application/json",
      "x-api-key": key,
    },
    signal,
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new ArtificialAnalysisClientError(
      providerRequestFailureMessage({
        status: res.status,
        body,
        during: "listing models",
        url,
      }),
      res.status,
    );
  }

  const payload = (await res.json()) as ArtificialAnalysisModelsResponse;
  if (!Array.isArray(payload.data)) {
    throw new ArtificialAnalysisClientError(
      "Artificial Analysis models API returned unexpected payload",
    );
  }

  return payload.data.filter((m) => typeof m.slug === "string" && m.slug.length > 0);
}
