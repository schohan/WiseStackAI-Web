import type {
  InferenceModelDocument,
  RegistryExtendedPricing,
  RegistryHostingEndpoint,
  RegistryModelEnrichment,
  RegistryPriceRange,
} from "./inference-model.schema";
import type {
  ModelDocument,
  OpenRouterEndpoint,
  OpenRouterModelMeta,
  ProviderDocument,
} from "./model-registry.schema";

function numFromUnknown(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const x = Number(v);
    return Number.isFinite(x) ? x : null;
  }
  return null;
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

function perTokenToPer1m(perToken: number | null): number {
  return perToken == null ? 0 : perToken * 1_000_000;
}

const openRouterHostAliases = new Map([
  ["amazon-bedrock", { slug: "aws-bedrock", name: "Amazon Bedrock" }],
  ["amazon bedrock", { slug: "aws-bedrock", name: "Amazon Bedrock" }],
]);

function mapEndpoint(e: OpenRouterEndpoint): RegistryHostingEndpoint {
  const prompt = numFromUnknown(e.pricing?.prompt);
  const completion = numFromUnknown(e.pricing?.completion);
  const host = openRouterHostAliases.get(e.tag?.split("/")[0]?.toLowerCase())
    ?? openRouterHostAliases.get(e.providerName?.trim().toLowerCase());
  return {
    providerName: host?.name ?? e.providerName,
    providerSlug: host?.slug,
    tag: e.tag,
    inputPer1mTokens: perTokenToPer1m(prompt),
    outputPer1mTokens: perTokenToPer1m(completion),
    uptimeLast30m: e.uptimeLast30m,
    maxCompletionTokens: e.maxCompletionTokens,
    quantization: e.quantization,
  };
}

/**
 * OpenRouter lists one provider more than once when only the routing tag
 * changes (a region pin versus the default route). Those rows share a
 * provider, quantization, and price, so they are one host.
 */
export function dedupeOpenRouterEndpoints(
  endpoints: readonly OpenRouterEndpoint[],
): OpenRouterEndpoint[] {
  const order: string[] = [];
  const byKey = new Map<string, OpenRouterEndpoint>();

  for (const endpoint of endpoints) {
    const key = hostingCodeKey(endpoint);
    const existing = byKey.get(key);
    if (!existing) {
      order.push(key);
      byKey.set(key, endpoint);
      continue;
    }
    byKey.set(key, preferHostingEndpoint(existing, endpoint));
  }

  return order.map((key) => byKey.get(key)!);
}

function hostingCodeKey(endpoint: OpenRouterEndpoint): string {
  return [
    endpoint.providerName.trim().toLowerCase(),
    normalizeQuantization(endpoint.quantization),
    pricingSignature(endpoint.pricing),
  ].join("\u0000");
}

function normalizeQuantization(value: string | undefined): string {
  const quantization = value?.trim().toLowerCase() ?? "";
  if (!quantization || quantization === "unknown" || quantization === "none") return "";
  return quantization;
}

function pricingSignature(pricing: OpenRouterEndpoint["pricing"] | undefined): string {
  if (!pricing) return "";
  const parts: string[] = [];
  for (const key of Object.keys(pricing).sort()) {
    const normalized = normalizePricingValue(pricing[key]);
    if (!normalized) continue;
    if (key === "discount" && normalized === "0") continue;
    parts.push(`${key}=${normalized}`);
  }
  return parts.join("&");
}

function normalizePricingValue(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return "";
    const numeric = Number(trimmed);
    return Number.isFinite(numeric) ? String(numeric) : trimmed;
  }
  return "";
}

function preferHostingEndpoint(
  current: OpenRouterEndpoint,
  incoming: OpenRouterEndpoint,
): OpenRouterEndpoint {
  const primary = hostingEndpointRank(incoming) > hostingEndpointRank(current) ? incoming : current;
  const secondary = primary === current ? incoming : current;
  const contextLength = maxFinite(primary.contextLength, secondary.contextLength);
  const maxCompletionTokens = maxFiniteNullable(
    primary.maxCompletionTokens,
    secondary.maxCompletionTokens,
  );
  return {
    ...primary,
    contextLength,
    maxCompletionTokens,
    uptimeLast30m: bestUptime(primary.uptimeLast30m, secondary.uptimeLast30m),
  };
}

function hostingEndpointRank(endpoint: OpenRouterEndpoint): number {
  const uptime = finiteNumber(endpoint.uptimeLast30m);
  return (uptime ?? -1) * 1_000_000 + (finiteNumber(endpoint.maxCompletionTokens) ?? 0);
}

function bestUptime(
  primary: number | null | undefined,
  secondary: number | null | undefined,
): number | null | undefined {
  const a = finiteNumber(primary);
  const b = finiteNumber(secondary);
  if (a == null) return b == null ? primary : secondary;
  if (b == null) return primary;
  return a >= b ? primary : secondary;
}

function maxFinite(a: number | undefined, b: number | undefined): number | undefined {
  const left = finiteNumber(a);
  const right = finiteNumber(b);
  if (left == null) return right == null ? a : b;
  if (right == null) return a;
  return left >= right ? a : b;
}

function maxFiniteNullable(
  a: number | null | undefined,
  b: number | null | undefined,
): number | null | undefined {
  const left = finiteNumber(a);
  const right = finiteNumber(b);
  if (left == null) return right == null ? a : b;
  if (right == null) return a;
  return left >= right ? a : b;
}

function finiteNumber(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function distinctProviderCount(endpoints: readonly OpenRouterEndpoint[]): number | undefined {
  const names = new Set<string>();
  for (const endpoint of endpoints) {
    const name = endpoint.providerName.trim().toLowerCase();
    if (name) names.add(name);
  }
  return names.size > 0 ? names.size : undefined;
}

function priceRange(values: number[]): RegistryPriceRange | undefined {
  const positive = values.filter((v) => v > 0);
  if (positive.length === 0) return undefined;
  return { min: Math.min(...positive), max: Math.max(...positive) };
}

function extendedPricingFromRecord(
  raw: Record<string, unknown> | undefined,
): RegistryExtendedPricing | undefined {
  if (!raw) return undefined;
  const out: RegistryExtendedPricing = {};
  const cacheRead = numFromUnknown(raw.input_cache_read);
  const cacheWrite = numFromUnknown(raw.input_cache_write);
  const image = numFromUnknown(raw.image);
  const webSearch = numFromUnknown(raw.web_search);
  const request = numFromUnknown(raw.request);

  if (cacheRead != null) out.inputCacheReadPer1m = perTokenToPer1m(cacheRead);
  if (cacheWrite != null) out.inputCacheWritePer1m = perTokenToPer1m(cacheWrite);
  if (image != null) out.imagePerUnit = image;
  if (webSearch != null) out.webSearchPerRequest = webSearch;
  if (request != null) out.requestPerUnit = request;

  return Object.keys(out).length > 0 ? out : undefined;
}

function openRouterFromInferenceDoc(
  doc: InferenceModelDocument,
): OpenRouterModelMeta | undefined {
  const d = doc as Record<string, unknown>;
  const or = d.openRouter ?? d.open_router;
  if (or && typeof or === "object" && !Array.isArray(or)) {
    return or as OpenRouterModelMeta;
  }
  return undefined;
}

function toIsoDate(value: unknown): string | undefined {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value * 1000).toISOString();
  }
  const s = str(value);
  if (!s) return undefined;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toISOString();
}

export function resolveRegistryEnrichment(
  doc: InferenceModelDocument,
  catalog?: ModelDocument,
  catalogProvider?: ProviderDocument,
): RegistryModelEnrichment {
  const d = doc as Record<string, unknown>;
  const or =
    catalog?.openRouter ??
    openRouterFromInferenceDoc(doc) ??
    undefined;

  const endpoints = dedupeOpenRouterEndpoints(or?.endpoints ?? []);
  const mappedEndpoints = endpoints.map(mapEndpoint);

  const inputPrices = mappedEndpoints.map((e) => e.inputPer1mTokens);
  const outputPrices = mappedEndpoints.map((e) => e.outputPer1mTokens);

  const inputModalities =
    catalog?.artificialAnalysis?.inputModalities ??
    (Array.isArray(d.input_modalities)
      ? d.input_modalities.filter((x): x is string => typeof x === "string")
      : undefined);

  const description =
    catalog?.description ??
    or?.description ??
    str(d.description);

  const knowledgeCutoff =
    or?.knowledgeCutoff ??
    catalog?.artificialAnalysis?.knowledgeCutoff ??
    str(d.knowledge_cutoff ?? d.knowledgeCutoff);

  const releasedAt =
    toIsoDate(catalog?.releasedAt) ??
    toIsoDate(d.releasedAt ?? d.released_at ?? d.created);

  const expirationDate =
    or?.expirationDate ??
    toIsoDate(catalog?.deprecatedAt ?? d.expiration_date ?? d.expirationDate);

  const complianceFromProvider = catalogProvider
    ? deriveComplianceHints(catalogProvider)
    : undefined;

  return {
    description,
    inputModalities,
    huggingFaceId: or?.huggingFaceId ?? str(d.hugging_face_id),
    knowledgeCutoff,
    releasedAt,
    expirationDate,
    supportedParameters:
      or?.supportedParameters ??
      (Array.isArray(d.supported_parameters)
        ? d.supported_parameters.filter((x): x is string => typeof x === "string")
        : undefined),
    maxCompletionTokens:
      or?.topProvider?.maxCompletionTokens ??
      numFromUnknown(
        (d.top_provider as Record<string, unknown> | undefined)?.max_completion_tokens,
      ),
    isModerated: or?.topProvider?.isModerated,
    hostingEndpoints: mappedEndpoints.length > 0 ? mappedEndpoints : undefined,
    hostingProviderCount: distinctProviderCount(endpoints),
    priceRangeInputPer1m: priceRange(inputPrices),
    priceRangeOutputPer1m: priceRange(outputPrices),
    extendedPricing: extendedPricingFromRecord(
      or?.extendedPricing ??
        (d.pricing as Record<string, unknown> | undefined),
    ),
    reasoning: or?.reasoning ?? undefined,
    providerRegions: catalogProvider?.regions,
    providerComplianceCertifications: catalogProvider?.complianceCertifications,
    complianceHints: complianceFromProvider,
    medianTimeToFirstTokenSeconds:
      catalog?.latency?.medianTimeToFirstTokenSeconds ??
      catalog?.artificialAnalysis?.medianTimeToFirstTokenSeconds ??
      undefined,
    medianOutputTokensPerSecond:
      catalog?.latency?.medianOutputTokensPerSecond ??
      catalog?.artificialAnalysis?.medianOutputTokensPerSecond ??
      undefined,
  };
}

function deriveComplianceHints(provider: ProviderDocument): {
  hipaa?: boolean;
  gdpr?: boolean;
  soc2?: boolean;
  dataResidency?: string[];
} {
  const certs = provider.complianceCertifications.map((c) => c.toLowerCase());
  const regions = provider.dataProcessingLocations.length
    ? provider.dataProcessingLocations
    : provider.regions;

  return {
    hipaa: certs.some((c) => c.includes("hipaa")),
    gdpr: certs.some((c) => c.includes("gdpr")),
    soc2: certs.some((c) => c.includes("soc2") || c.includes("soc 2")),
    dataResidency: regions.length > 0 ? regions : undefined,
  };
}

export function maxEndpointUptimePercent(
  enrichment: RegistryModelEnrichment,
): number | null {
  const uptimes = (enrichment.hostingEndpoints ?? [])
    .map((e) => e.uptimeLast30m)
    .filter((u): u is number => u != null && Number.isFinite(u));
  if (uptimes.length === 0) return null;
  return Math.max(...uptimes);
}
