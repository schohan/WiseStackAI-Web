import { artificialAnalysis } from "../../config";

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

export async function fetchArtificialAnalysisModels(
  signal?: AbortSignal,
): Promise<ArtificialAnalysisModel[]> {
  if (!artificialAnalysis.apiKey) {
    throw new ArtificialAnalysisClientError(
      "ARTIFICIAL_ANALYSIS_API_KEY is not configured",
    );
  }

  const res = await fetch(artificialAnalysis.modelsUrl, {
    headers: {
      accept: "application/json",
      "x-api-key": artificialAnalysis.apiKey,
    },
    signal,
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new ArtificialAnalysisClientError(
      `Artificial Analysis models API failed (${res.status}): ${body.slice(0, 200)}`,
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
