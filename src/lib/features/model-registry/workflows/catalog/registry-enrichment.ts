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

function mapEndpoint(e: OpenRouterEndpoint): RegistryHostingEndpoint {
  const prompt = numFromUnknown(e.pricing?.prompt);
  const completion = numFromUnknown(e.pricing?.completion);
  return {
    providerName: e.providerName,
    tag: e.tag,
    inputPer1mTokens: perTokenToPer1m(prompt),
    outputPer1mTokens: perTokenToPer1m(completion),
    uptimeLast30m: e.uptimeLast30m,
    maxCompletionTokens: e.maxCompletionTokens,
    quantization: e.quantization,
  };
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

  const endpoints = or?.endpoints ?? [];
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
    hostingProviderCount: mappedEndpoints.length || undefined,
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
