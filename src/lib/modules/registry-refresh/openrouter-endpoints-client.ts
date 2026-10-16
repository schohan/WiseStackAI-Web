import {
  OpenRouterClientError,
  openRouterApiRoot,
  resolveOpenRouterApiKey,
} from "./openrouter-client";
import { providerRequestFailureMessage } from "./provider-http-error";

export interface OpenRouterPublicEndpoint {
  name?: string;
  model_id?: string;
  model_name?: string;
  provider_name: string;
  tag: string;
  context_length?: number;
  max_completion_tokens?: number | null;
  max_prompt_tokens?: number | null;
  pricing?: Record<string, unknown>;
  quantization?: string;
  status?: number;
  supported_parameters?: string[];
  supports_implicit_caching?: boolean;
  uptime_last_5m?: number | null;
  uptime_last_30m?: number | null;
  uptime_last_1d?: number | null;
  latency_last_30m?: Record<string, number> | null;
  throughput_last_30m?: Record<string, number> | null;
}

interface OpenRouterEndpointsResponse {
  data?: {
    id?: string;
    endpoints?: OpenRouterPublicEndpoint[];
  };
}

export function openRouterEndpointsUrl(modelId: string, apiRoot?: string): string {
  const base = (apiRoot?.trim() || openRouterApiRoot()).replace(/\/$/, "");
  const [author, ...slugParts] = modelId.split("/");
  const slug = slugParts.join("/");
  return `${base}/models/${author}/${slug}/endpoints`;
}

export async function fetchOpenRouterEndpoints(
  modelId: string,
  signal?: AbortSignal,
  apiKey?: string | null,
  apiRoot?: string,
): Promise<OpenRouterPublicEndpoint[]> {
  const headers: Record<string, string> = {
    accept: "application/json",
  };
  const key = resolveOpenRouterApiKey(apiKey);
  if (key) {
    headers.authorization = `Bearer ${key}`;
  }

  const url = openRouterEndpointsUrl(modelId, apiRoot);
  const res = await fetch(url, { headers, signal });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new OpenRouterClientError(
      providerRequestFailureMessage({
        status: res.status,
        body,
        during: `fetching endpoints for ${modelId}`,
        url,
      }),
      res.status,
    );
  }

  const payload = (await res.json()) as OpenRouterEndpointsResponse;
  const endpoints = payload.data?.endpoints;
  if (!Array.isArray(endpoints)) {
    return [];
  }
  return endpoints.filter((e) => typeof e.provider_name === "string");
}

/** Run async tasks with bounded concurrency. */
export async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
  signal?: AbortSignal,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (nextIndex < items.length) {
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const index = nextIndex++;
      results[index] = await fn(items[index]!, index);
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => worker(),
  );
  await Promise.all(workers);
  return results;
}
