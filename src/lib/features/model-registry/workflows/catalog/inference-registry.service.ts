import { hostIdFromEndpoint, modelAccessGap, type ModelHost } from "../../../../find/model-access";
import { countDiscoveryMatches } from "./discovery-facets";
import type { DiscoveryCategory } from "./discovery-categories";
import { matchesDiscoveryTasks } from "./discovery-categories";
import { modelCreatorLabel } from "./model-creator-label";
import { resolveOpenRouterProviderSlug } from "./staged-to-inference";
import { ObjectId, type Db } from "mongodb";
import { ModelRegistryRepository } from "./model-registry.repository";
import { InferenceModelRepository } from "./inference-model.repository";
import { modelReadsImages } from "../../../../model-image-input";
import type {
  ModelLeaderboardScores,
  ModelCompliance,
  ModelDocument,
  ModelPricing,
  ModalityPricing,
  PricingByModality,
} from "./model-registry.schema";
import {
  INFERENCE_SYNTHETIC_ID_PREFIX,
  isOpenRouterNonProviderId,
  normalizeRegistrySlug,
  openRouterSlugTail,
  type InferenceModelDocument,
  type InferenceRegistryFilters,
  type RegistryInferenceDetail,
  type RegistryInferenceListRow,
  type RegistryModelEnrichment,
} from "./inference-model.schema";
import {
  applyInferenceCapabilityFilters,
  providerPrefixFromInferenceId,
  summarizeInferenceProviders,
  type InferenceProviderGroup,
} from "./inference-provider-groups";
import { resolveRegistryEnrichment, maxEndpointUptimePercent } from "./registry-enrichment";
import {
  canonicalizeCapabilityLabel,
  capabilitiesFromInputOutputModalities,
  capabilitiesFromModalityString,
  INFERENCE_SUPPORT_FLAGS,
  registryCapabilityMatchesFilter,
  REGISTRY_CAPABILITY_FILTER_OPTIONS,
} from "./registry-capabilities";
import { complianceGaps } from "../../../../find/model-filter";
import { hasKnownPrice } from "./model-pricing";

function jsonPlain(v: unknown): unknown {
  try {
    return JSON.parse(JSON.stringify(v));
  } catch {
    return v;
  }
}

function str(v: unknown): string | undefined {
  if (typeof v === "string") return v;
  return undefined;
}

function numFromUnknown(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const x = Number(v);
    return Number.isFinite(x) ? x : null;
  }
  return null;
}

/**
 * Merges nested payloads (`inferenceModel`, `data`, etc.) so OpenRouter fields can live off-root.
 */
export function unwrapInferenceDocument(
  doc: InferenceModelDocument,
): InferenceModelDocument {
  const d = doc as Record<string, unknown>;
  const inner =
    d.inferenceModel ??
    d.inference_model ??
    d.data ??
    d.openrouter ??
    d.openRouter;
  if (inner && typeof inner === "object" && !Array.isArray(inner)) {
    const innerRec = inner as Record<string, unknown>;
    // Inner OpenRouter payload must win over sparse wrapper fields (e.g. empty `id` on root).
    return {
      ...d,
      ...innerRec,
      _id: d._id as ObjectId,
    } as InferenceModelDocument;
  }
  return doc;
}

export function openRouterIdOf(doc: InferenceModelDocument): string {
  const d = doc as Record<string, unknown>;
  const fromList = [
    str(d.id),
    str(d.slug),
    str(d.model_id),
    str(d.modelId),
    str(d.modelSlug),
    str(d.model_slug),
    str(d.openrouter_id),
    str(d.openrouterId),
    str(d.canonical_slug),
    str(d.canonicalSlug),
  ].find((s) => s != null && s.length > 0);
  if (fromList) return fromList;

  const prov =
    str(d.provider) ??
    str(d.provider_slug) ??
    str(d.providerSlug) ??
    str(d.organization);
  const modelKey =
    str(d.model) ??
    str(d.model_name) ??
    str(d.modelName) ??
    str(d.model_key) ??
    str(d.modelKey);
  if (prov && modelKey && !modelKey.includes("/")) {
    return `${prov}/${modelKey}`;
  }

  for (const v of Object.values(d)) {
    if (
      typeof v === "string" &&
      /^[a-z0-9][a-z0-9_-]*\/[a-z0-9._\-/]+$/i.test(v)
    ) {
      return v;
    }
  }

  const oid = d._id;
  if (
    oid &&
    typeof oid === "object" &&
    oid !== null &&
    "toHexString" in oid &&
    typeof (oid as { toHexString: () => string }).toHexString === "function"
  ) {
    return `${INFERENCE_SYNTHETIC_ID_PREFIX}${(oid as ObjectId).toHexString()}`;
  }

  return "";
}

/** Canonical inference id plus ids kept after OpenRouter absorbs a direct-only model. */
export function inferenceLookupIds(doc: InferenceModelDocument): string[] {
  const canonical = openRouterIdOf(doc);
  const raw = (doc as { aliases?: unknown }).aliases;
  const aliases = Array.isArray(raw)
    ? raw.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    : [];
  return [...new Set([canonical, ...aliases].filter((id) => id.length > 0))];
}

export function nameFromInferenceDoc(doc: InferenceModelDocument): string {
  const d = doc as Record<string, unknown>;
  return (
    str(d.name) ??
    str(d.display_name) ??
    str(d.displayName) ??
    str(d.title) ??
    openRouterIdOf(doc) ??
    "Unknown model"
  );
}

function formatCapabilityLabel(raw: string): string {
  return canonicalizeCapabilityLabel(raw);
}

function pushCapability(caps: string[], label: string | null | undefined): void {
  if (!label) return;
  if (!caps.includes(label)) caps.push(label);
}

function modalityStringsFromUnknown(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is string => typeof x === "string");
}

export function outputModalitiesFromInferenceDoc(
  doc: InferenceModelDocument,
): string[] {
  const d = doc as Record<string, unknown>;
  const inputs = modalityStringsFromUnknown(d.input_modalities ?? d.inputModalities);
  const outputs = modalityStringsFromUnknown(d.output_modalities ?? d.outputModalities);
  let modality = "";

  const arch = d.architecture;
  if (arch && typeof arch === "object" && !Array.isArray(arch)) {
    const a = arch as Record<string, unknown>;
    inputs.push(...modalityStringsFromUnknown(a.input_modalities ?? a.inputModalities));
    outputs.push(...modalityStringsFromUnknown(a.output_modalities ?? a.outputModalities));
    modality = str(a.modality) ?? "";
  }

  const out: string[] = [];
  for (const label of capabilitiesFromInputOutputModalities(inputs, outputs)) {
    pushCapability(out, label);
  }
  for (const label of capabilitiesFromModalityString(modality)) {
    pushCapability(out, label);
  }

  if (out.includes("Text-to-text")) pushCapability(out, "Chat");

  return out;
}

export function capabilitiesFromInferenceDoc(
  doc: InferenceModelDocument,
): string[] {
  const d = doc as Record<string, unknown>;
  const caps = [...outputModalitiesFromInferenceDoc(doc)];

  for (const [field, label] of INFERENCE_SUPPORT_FLAGS) {
    if (d[field] === true) pushCapability(caps, label);
  }

  for (const c of modalityStringsFromUnknown(d.capabilities)) {
    pushCapability(caps, formatCapabilityLabel(c));
  }

  if (d.reasoning === true) pushCapability(caps, "Reasoning");

  const category = str(d.modelCategory) ?? str(d.model_category);
  if (category) {
    pushCapability(caps, formatCapabilityLabel(category));
  }

  return caps;
}

/** Use the exact inference offering's input modalities, or its legacy capability tags. */
export function inferenceModelReadsImages(doc: InferenceModelDocument): boolean {
  const inputModalities = inputModalitiesFromInferenceDoc(doc);
  if (inputModalities.length > 0) return modelReadsImages({ inputModalities });
  return modelReadsImages({ capabilities: capabilitiesFromInferenceDoc(doc) });
}

function inputModalitiesFromInferenceDoc(doc: InferenceModelDocument): string[] {
  const architecture = doc.architecture as Record<string, unknown> | undefined;
  return [
    ...modalityStringsFromUnknown(doc.input_modalities ?? doc.inputModalities),
    ...modalityStringsFromUnknown(architecture?.input_modalities ?? architecture?.inputModalities),
    ...(str(architecture?.modality)?.split("->")[0]?.split("+") ?? []),
  ].map((input) => input.trim().toLowerCase()).filter(Boolean);
}

/** Offering-level evidence for discovery. Family enrichment can vary by host. */
export function discoveryCapabilitiesFromInferenceDoc(doc: InferenceModelDocument): string[] {
  const capabilities = capabilitiesFromInferenceDoc(doc);
  const inputModalities = inputModalitiesFromInferenceDoc(doc);
  const hasDocumentInput = inputModalities.some((modality) =>
    ["file", "document", "pdf"].includes(modality),
  );
  // Promoted legacy offerings can store a Document tag without the source modalities.
  const hasLegacyDocumentTag = inputModalities.length === 0 &&
    modalityStringsFromUnknown(doc.capabilities).some((label) => label.trim().toLowerCase() === "document");
  if (hasDocumentInput || hasLegacyDocumentTag) pushCapability(capabilities, "Document input");
  const parameters = modalityStringsFromUnknown(doc.supported_parameters ?? doc.supportedParameters);
  if (parameters.includes("tools")) pushCapability(capabilities, "Function calling / Tools");
  const pipelineTag = str(doc.pipeline_tag ?? doc.pipelineTag);
  if (pipelineTag) pushCapability(capabilities, formatCapabilityLabel(pipelineTag));
  return capabilities;
}

export function capabilitiesFromCatalogModel(
  m: ModelDocument | undefined,
): string[] {
  if (!m) return [];
  const caps: string[] = [];

  for (const c of m.capabilities ?? []) {
    pushCapability(caps, formatCapabilityLabel(c));
  }

  const aa = m.artificialAnalysis;
  const derived = capabilitiesFromInputOutputModalities(
    aa?.inputModalities ?? [],
    aa?.outputModalities ?? [],
  );
  for (const label of derived) {
    pushCapability(caps, label);
  }
  if (derived.includes("Text-to-text")) pushCapability(caps, "Chat");

  if (aa?.reasoning === true) pushCapability(caps, "Reasoning");

  const category = aa?.modelCategory;
  if (category) {
    pushCapability(caps, formatCapabilityLabel(category));
  }

  return caps;
}

/** Staged catalog row: capabilities array, AA modalities, and legacy supports* flags. */
export function resolveStagedModelCapabilities(m: ModelDocument): string[] {
  const doc = m as unknown as Record<string, unknown>;
  const caps = capabilitiesFromCatalogModel(m);

  for (const [field, label] of INFERENCE_SUPPORT_FLAGS) {
    if (doc[field] === true) pushCapability(caps, label);
  }

  return [...new Set(caps)];
}

/** Card/filter labels: inference supports* flags and OpenRouter modalities, then catalog capabilities. */
export function resolveRegistryCapabilities(
  doc: InferenceModelDocument,
  catalog?: ModelDocument,
): string[] {
  return [
    ...new Set([
      ...capabilitiesFromInferenceDoc(doc),
      ...capabilitiesFromCatalogModel(catalog),
    ]),
  ];
}

export function contextTokensFromInferenceDoc(
  doc: InferenceModelDocument,
): number {
  const n = (k: string) => {
    const v = doc[k];
    return typeof v === "number" && Number.isFinite(v) ? v : 0;
  };
  const fromRoot =
    n("context_length") || n("contextWindow") || n("context_window") || 0;
  if (fromRoot) return fromRoot;
  const arch = doc.architecture as Record<string, unknown> | undefined;
  if (arch) {
    const v = numFromUnknown(arch.context_length ?? arch.contextLength);
    if (v != null) return v;
  }
  return 0;
}

const EMPTY_PRICING: ModelPricing = {
  input1kTokens: 0,
  output1kTokens: 0,
  currency: "USD",
};

function per1mToPer1k(per1m: number | null): number {
  return per1m == null ? 0 : per1m / 1000;
}

function pricingHasValue(p: ModelPricing): boolean {
  return p.input1kTokens > 0 || p.output1kTokens > 0;
}

function pricingFromModalityBlock(
  block: ModalityPricing | null | undefined,
): ModelPricing | null {
  if (!block) return null;
  const currency = block.currency ?? "USD";
  const in1m = numFromUnknown(block.input1mTokens);
  const out1m = numFromUnknown(block.output1mTokens);
  if (in1m == null && out1m == null) return null;
  return {
    input1kTokens: per1mToPer1k(in1m),
    output1kTokens: per1mToPer1k(out1m),
    currency,
  };
}

function pricingFromByModality(
  raw: unknown,
): ModelPricing | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const pb = raw as PricingByModality;
  for (const block of [pb.text, pb.audio, pb.image, pb.video]) {
    const p = pricingFromModalityBlock(block);
    if (p && pricingHasValue(p)) return p;
  }
  return pricingFromModalityBlock(pb.text);
}

function pricingFromOpenRouterBlock(
  p: Record<string, unknown> | undefined,
): ModelPricing | null {
  if (!p) return null;
  const currency = str(p.currency) ?? "USD";

  const in1kDirect = numFromUnknown(p.input1kTokens);
  const out1kDirect = numFromUnknown(p.output1kTokens);
  if (in1kDirect != null || out1kDirect != null) {
    return {
      input1kTokens: in1kDirect ?? 0,
      output1kTokens: out1kDirect ?? 0,
      currency,
    };
  }

  const in1m = numFromUnknown(
    p.input1mTokens ?? p.inputPer1m ?? p.input_per_million,
  );
  const out1m = numFromUnknown(
    p.output1mTokens ?? p.outputPer1m ?? p.output_per_million,
  );
  if (in1m != null || out1m != null) {
    return {
      input1kTokens: per1mToPer1k(in1m),
      output1kTokens: per1mToPer1k(out1m),
      currency,
    };
  }

  let inPerTok = numFromUnknown(p.prompt);
  let outPerTok = numFromUnknown(p.completion);
  if (inPerTok == null) inPerTok = numFromUnknown(p.input);
  if (outPerTok == null) outPerTok = numFromUnknown(p.output);
  if (inPerTok == null && outPerTok == null) return null;

  const to1k = (x: number | null) => (x == null ? 0 : x * 1000);
  return {
    input1kTokens: to1k(inPerTok),
    output1kTokens: to1k(outPerTok),
    currency,
  };
}

/** Catalog `stagedModels` pricing: top-level, modality blocks, or AA summary. */
export function pricingFromCatalogModel(
  m: ModelDocument | undefined,
): ModelPricing | null {
  if (!m) return null;

  if (m.pricing && pricingHasValue(m.pricing)) return m.pricing;

  const fromModality = pricingFromByModality(m.pricingByModality);
  if (fromModality && pricingHasValue(fromModality)) return fromModality;

  const summary = m.artificialAnalysis?.pricingSummary;
  if (summary) {
    const currency = "USD";
    const in1m = numFromUnknown(summary.inputPer1m);
    const out1m = numFromUnknown(summary.outputPer1m);
    if (in1m != null || out1m != null) {
      const p: ModelPricing = {
        input1kTokens: per1mToPer1k(in1m),
        output1kTokens: per1mToPer1k(out1m),
        currency,
      };
      if (pricingHasValue(p)) return p;
    }
  }

  const aaPricing = pricingFromOpenRouterBlock(
    m.artificialAnalysis?.pricing as Record<string, unknown> | undefined,
  );
  if (aaPricing && pricingHasValue(aaPricing)) return aaPricing;

  return null;
}

export function pricingPer1kFromInferenceDoc(
  doc: InferenceModelDocument,
): ModelPricing {
  const d = doc as Record<string, unknown>;

  const fromOpenRouter = pricingFromOpenRouterBlock(
    d.pricing as Record<string, unknown> | undefined,
  );
  if (fromOpenRouter && pricingHasValue(fromOpenRouter)) return fromOpenRouter;

  const fromModality = pricingFromByModality(
    d.pricingByModality ?? d.pricing_by_modality,
  );
  if (fromModality && pricingHasValue(fromModality)) return fromModality;

  return fromOpenRouter ?? fromModality ?? EMPTY_PRICING;
}

/** Staged catalog first when linked; fall back to inference doc (incl. legacy OpenRouter format). */
export function resolveRegistryPricing(
  doc: InferenceModelDocument,
  catalog?: ModelDocument,
): ModelPricing {
  const fromCatalog = pricingFromCatalogModel(catalog);
  if (fromCatalog && pricingHasValue(fromCatalog)) return fromCatalog;

  const fromInference = pricingPer1kFromInferenceDoc(doc);
  if (pricingHasValue(fromInference)) return fromInference;

  return fromCatalog ?? fromInference ?? EMPTY_PRICING;
}

/** Registry list/detail status from inference fields only (not `stagedModels` collection). */
function statusFromInferenceDoc(
  doc: InferenceModelDocument,
): string | undefined {
  const d = doc as Record<string, unknown>;
  const direct =
    str(d.status) ??
    str(d.lifecycle) ??
    str(d.availability) ??
    str(d.state);
  if (direct) return direct.toLowerCase();

  const tp = d.top_provider;
  if (tp && typeof tp === "object" && !Array.isArray(tp)) {
    const st = str((tp as Record<string, unknown>).status);
    if (st) return st.toLowerCase();
  }
  return undefined;
}

function normalizeRegistryStatus(raw: string | undefined): string {
  if (!raw) return "active";
  const s = raw.toLowerCase();
  if (["active", "live", "production", "general", "public"].includes(s)) {
    return "active";
  }
  if (["preview", "beta", "experimental"].includes(s)) return "preview";
  if (["deprecated", "legacy", "sunset"].includes(s)) return "deprecated";
  if (["inactive", "disabled", "hidden", "private"].includes(s)) {
    return "inactive";
  }
  return s;
}

function complianceFromInferenceDoc(
  doc: InferenceModelDocument,
): ModelCompliance | undefined {
  const d = doc as Record<string, unknown>;
  const c = d.compliance;
  if (c && typeof c === "object" && !Array.isArray(c)) {
    const r = c as Record<string, unknown>;
    const dr = r.dataResidency ?? r.data_residency;
    const dataResidency = Array.isArray(dr)
      ? dr.filter((x): x is string => typeof x === "string")
      : [];
    return {
      hipaa: Boolean(r.hipaa),
      gdpr: Boolean(r.gdpr),
      soc2: Boolean(r.soc2 ?? r.soc_2),
      dataResidency,
    };
  }
  return undefined;
}

function deploymentOptionsFromInferenceDoc(
  doc: InferenceModelDocument,
): string[] | undefined {
  const d = doc as Record<string, unknown>;
  const v =
    d.deployment_options ?? d.deploymentOptions ?? d.deployment_modes;
  if (!Array.isArray(v)) return undefined;
  const out = v.filter((x): x is string => typeof x === "string");
  return out.length ? out : undefined;
}

function dataQualityFromInferenceDoc(
  doc: InferenceModelDocument,
): string | undefined {
  const d = doc as Record<string, unknown>;
  return str(d.data_quality) ?? str(d.dataQuality);
}

function sanitizeLeaderboardScores(raw: ModelLeaderboardScores): ModelLeaderboardScores {
  const out: ModelLeaderboardScores = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      out[key] = value;
    }
  }
  return out;
}

function leaderboardScoresFromInferenceDoc(doc: InferenceModelDocument): ModelLeaderboardScores {
  const d = doc as Record<string, unknown>;
  const top = d.leaderboardScores;
  if (top && typeof top === "object" && !Array.isArray(top)) {
    return sanitizeLeaderboardScores(top as ModelLeaderboardScores);
  }
  return {};
}

/** Benchmarks from `stagedModels` / AA keyed by slug tail (see `openRouterSlugTail`). */
function leaderboardScoresFromCatalogModel(
  m: ModelDocument | undefined,
): ModelLeaderboardScores {
  if (!m) return {};
  const aa = m.artificialAnalysis?.leaderboardScores;
  const top = m.leaderboardScores ?? {};
  const fromAa =
    aa && typeof aa === "object" && !Array.isArray(aa)
      ? (aa as ModelLeaderboardScores)
      : {};
  return sanitizeLeaderboardScores({ ...fromAa, ...top });
}

export function resolveRegistryLeaderboardScores(
  doc: InferenceModelDocument,
  catalog?: ModelDocument,
): ModelLeaderboardScores {
  return sanitizeLeaderboardScores({
    ...leaderboardScoresFromInferenceDoc(doc),
    ...leaderboardScoresFromCatalogModel(catalog),
  });
}

function providerLabelFromId(openRouterId: string, configuredName?: string): string {
  if (openRouterId.startsWith(INFERENCE_SYNTHETIC_ID_PREFIX)) {
    return "Inference";
  }
  const parts = openRouterId.split("/").filter(Boolean);
  if (parts.length >= 2) {
    return modelCreatorLabel(parts[0]!, configuredName);
  }
  return parts[0] ?? "—";
}

function leaderboardScoreScore(
  leaderboardScores: Record<string, number | undefined>,
  key: string,
): number | undefined {
  const v = leaderboardScores[key];
  return v == null ? undefined : v;
}

function catalogPrefScore(m: ModelDocument): number {
  const merged = {
    ...(m.artificialAnalysis?.leaderboardScores ?? {}),
    ...(m.leaderboardScores ?? {}),
  };
  let score = 0;
  for (const v of Object.values(merged)) {
    if (typeof v === "number" && v > 0) score += 10;
    else if (v != null) score += 1;
  }
  score += (m.capabilities?.length ?? 0) * 2;
  if (m.pricing && pricingHasValue(m.pricing)) score += 5;
  return score;
}

function catalogSlugKey(m: ModelDocument): string | undefined {
  return m.modelSlug ?? m.artificialAnalysis?.modelSlug;
}

function putCatalogEntry(
  map: Map<string, ModelDocument>,
  key: string,
  m: ModelDocument,
): void {
  if (!key) return;
  const prev = map.get(key);
  if (!prev || catalogPrefScore(m) > catalogPrefScore(prev)) {
    map.set(key, m);
  }
}

function buildCatalogLookup(
  models: ModelDocument[],
): Map<string, ModelDocument> {
  const map = new Map<string, ModelDocument>();
  for (const m of models) {
    const slug = catalogSlugKey(m);
    if (!slug) continue;
    putCatalogEntry(map, slug, m);
    putCatalogEntry(map, normalizeRegistrySlug(slug), m);
  }
  return map;
}

function lookupCatalogModel(
  map: Map<string, ModelDocument>,
  inferenceTail: string,
): ModelDocument | undefined {
  return (
    map.get(inferenceTail) ?? map.get(normalizeRegistrySlug(inferenceTail))
  );
}

export function catalogModelIdFromInferenceDoc(
  doc: InferenceModelDocument,
  catalog?: ModelDocument,
): string | undefined {
  const d = doc as Record<string, unknown>;
  const own = str(d.stagedModelId) ?? str(d.staged_model_id);
  if (own) return own;
  if (catalog) return catalog._id.toString();
  return undefined;
}

function catalogSlugQueryKeys(tails: string[]): string[] {
  const keys = new Set<string>();
  for (const tail of tails) {
    if (!tail) continue;
    keys.add(tail);
    keys.add(normalizeRegistrySlug(tail));
  }
  return [...keys];
}

function descriptionSnippet(text: string | undefined, maxLen = 120): string | undefined {
  if (!text?.trim()) return undefined;
  const t = text.trim();
  if (t.length <= maxLen) return t;
  return `${t.slice(0, maxLen - 1)}…`;
}

function listFieldsFromEnrichment(
  enrichment: RegistryModelEnrichment,
): Pick<
  RegistryInferenceListRow,
  | "hosts"
  | "hostingProviderCount"
  | "priceRangeInputPer1m"
  | "priceRangeOutputPer1m"
  | "descriptionSnippet"
> {
  return {
    hosts: hostsFromEndpoints(enrichment.hostingEndpoints),
    hostingProviderCount: enrichment.hostingProviderCount,
    priceRangeInputPer1m: enrichment.priceRangeInputPer1m,
    priceRangeOutputPer1m: enrichment.priceRangeOutputPer1m,
    descriptionSnippet: descriptionSnippet(enrichment.description),
  };
}

/** One entry per host (OpenRouter slug), at its cheapest listed price. */
function hostsFromEndpoints(endpoints: RegistryModelEnrichment["hostingEndpoints"]): ModelHost[] | undefined {
  if (!endpoints?.length) return undefined;
  const byId = new Map<string, ModelHost>();
  for (const endpoint of endpoints) {
    const id = hostIdFromEndpoint(endpoint.tag, endpoint.providerName);
    if (!id) continue;
    const host = { id, name: endpoint.providerName, inputPer1m: endpoint.inputPer1mTokens, outputPer1m: endpoint.outputPer1mTokens };
    const existing = byId.get(id);
    if (!existing || host.inputPer1m + host.outputPer1m < existing.inputPer1m + existing.outputPer1m) byId.set(id, host);
  }
  return byId.size ? [...byId.values()] : undefined;
}

function rowPassesCapabilityFilters(
  row: RegistryInferenceListRow,
  caps: string[] | undefined,
): boolean {
  return registryCapabilityMatchesFilter(row.outputModalities, caps ?? []);
}

function rowPassesCompliance(
  row: RegistryInferenceListRow,
  compliance: InferenceRegistryFilters["compliance"],
): boolean {
  // Same rule as the benchmark and Quick Compare pickers (filter layer 2).
  return complianceGaps(row.compliance, compliance).length === 0;
}

function rowPassesLeaderboardScoreThresholds(
  row: RegistryInferenceListRow,
  thresholds: Record<string, number> | undefined,
): boolean {
  if (!thresholds) return true;
  for (const [key, min] of Object.entries(thresholds)) {
    if (min == null) continue;
    const v = leaderboardScoreScore(row.leaderboardScores, key);
    if (v == null || v < min) return false;
  }
  return true;
}

function rowPassesStatus(
  row: RegistryInferenceListRow,
  status: string | undefined,
): boolean {
  if (!status) return true;
  return row.status === status;
}

function rowPassesHostingFilters(
  enrichment: RegistryModelEnrichment,
  filters: InferenceRegistryFilters,
): boolean {
  const count = enrichment.hostingProviderCount ?? 0;
  if (filters.multiHostOnly && count < 2) return false;
  if (
    filters.minHostingProviders != null &&
    filters.minHostingProviders > 0 &&
    count < filters.minHostingProviders
  ) {
    return false;
  }
  if (filters.minUptimePercent != null && filters.minUptimePercent > 0) {
    const maxUptime = maxEndpointUptimePercent(enrichment);
    if (maxUptime == null || maxUptime < filters.minUptimePercent) return false;
  }
  return true;
}

function sortValue(
  row: RegistryInferenceListRow,
  sort: string,
): string | number {
  switch (sort) {
    case "pricing.input1kTokens":
      return row.pricing.input1kTokens;
    case "pricing.output1kTokens":
      return row.pricing.output1kTokens;
    case "contextWindow":
      return row.contextTokens;
    case "leaderboardScores.mmlu":
      return leaderboardScoreScore(row.leaderboardScores, "mmlu") ?? -1;
    case "displayName":
    default:
      return row.name.toLowerCase();
  }
}

export interface RegistryFacetCounts {
  capabilities: Record<string, number>;
  creators: Record<string, number>;
  statuses: Record<string, number>;
  allCreators: number;
  allStatuses: number;
  discovery: ReturnType<typeof countDiscoveryMatches>;
  availableDiscovery: ReturnType<typeof countDiscoveryMatches>;
}

export class InferenceRegistryService {
  private inferenceRepo: InferenceModelRepository;
  private catalogRepo: ModelRegistryRepository;

  constructor(db: Db) {
    this.inferenceRepo = new InferenceModelRepository(db);
    this.catalogRepo = new ModelRegistryRepository(db);
  }

  async matchInferenceRegistry(
    filters: InferenceRegistryFilters,
    categories?: DiscoveryCategory[],
  ): Promise<{
    facets?: RegistryFacetCounts;
    rows: RegistryInferenceListRow[];
    creators: Array<{ slug: string; name: string }>;
    inferenceSourceCount: number;
    inferenceRecognizedCount: number;
  }> {
    const rawDocs = await this.inferenceRepo.loadAllInferenceModels();
    const inferenceSourceCount = rawDocs.length;
    const docs = rawDocs.map((d) => unwrapInferenceDocument(d));
    const inferenceRecognizedCount = docs.filter(
      (d) => openRouterIdOf(d) !== "",
    ).length;
    const tails = [
      ...new Set(
        docs
          .map((d) => openRouterSlugTail(openRouterIdOf(d)))
          .filter(Boolean),
      ),
    ];
    const [catalogMatches, configuredProviders] = await Promise.all([
      this.catalogRepo.findModelsByArtificialAnalysisSlugs(catalogSlugQueryKeys(tails)),
      this.catalogRepo.findProviders(),
    ]);
    const configuredNames = new Map(
      configuredProviders.map((provider) => [resolveOpenRouterProviderSlug(provider), provider.name]),
    );
    const bySlug = buildCatalogLookup(catalogMatches);

    const creators = new Map<string, string>();
    const rows: RegistryInferenceListRow[] = [];
    const discoveryRows: string[][] = [];
    const availableDiscoveryRows: string[][] = [];
    const capabilityCounts = Object.fromEntries(REGISTRY_CAPABILITY_FILTER_OPTIONS.map((label) => [label, 0]));
    const creatorCounts: Record<string, number> = Object.create(null);
    const statusCounts: Record<string, number> = Object.create(null);
    let allCreators = 0;
    let allStatuses = 0;
    for (const doc of docs) {
      const inferenceId = openRouterIdOf(doc);
      if (!inferenceId || isOpenRouterNonProviderId(inferenceId)) continue;

      const creator = providerPrefixFromInferenceId(inferenceId);
      const creatorLabel = providerLabelFromId(inferenceId, configuredNames.get(creator));
      creators.set(creator, creatorLabel);
      const discoveryCapabilities = discoveryCapabilitiesFromInferenceDoc(doc);
      if (categories) availableDiscoveryRows.push(discoveryCapabilities);
      const tail = openRouterSlugTail(inferenceId);
      const catalog = lookupCatalogModel(bySlug, tail);
      const leaderboardScores = resolveRegistryLeaderboardScores(doc, catalog);

      const search = filters.search?.trim().toLowerCase();
      if (search) {
        const hay = `${inferenceId} ${nameFromInferenceDoc(doc)}`.toLowerCase();
        if (!hay.includes(search)) continue;
      }

      const prefix = filters.providerPrefix?.toLowerCase();
      const idLow = inferenceId.toLowerCase();
      const matchesCreator = !prefix || idLow.startsWith(`${prefix}/`) ||
        idLow.startsWith(`${prefix}:`) || creatorLabel.toLowerCase() === prefix;
      if (!categories && !matchesCreator) continue;

      const contextTokens = contextTokensFromInferenceDoc(doc);
      if (
        filters.minContextWindow != null &&
        contextTokens < filters.minContextWindow
      ) {
        continue;
      }

      const pricing = resolveRegistryPricing(doc, catalog);
      if (
        (filters.maxPriceInput != null || filters.maxPriceOutput != null) &&
        !hasKnownPrice(pricing)
      ) {
        continue;
      }
      if (
        filters.maxPriceInput != null &&
        pricing.input1kTokens > filters.maxPriceInput
      ) {
        continue;
      }
      if (
        filters.maxPriceOutput != null &&
        pricing.output1kTokens > filters.maxPriceOutput
      ) {
        continue;
      }

      const enrichment = resolveRegistryEnrichment(doc, catalog);
      if (!rowPassesHostingFilters(enrichment, filters)) continue;

      const row: RegistryInferenceListRow = {
        inferenceId,
        name: nameFromInferenceDoc(doc),
        outputModalities: resolveRegistryCapabilities(doc, catalog),
        readsImages: inferenceModelReadsImages(doc),
        discoveryCapabilities,
        contextTokens,
        pricing,
        leaderboardScores,
        compliance: complianceFromInferenceDoc(doc),
        deploymentOptions: deploymentOptionsFromInferenceDoc(doc),
        catalogModelId: catalogModelIdFromInferenceDoc(doc, catalog),
        status: normalizeRegistryStatus(statusFromInferenceDoc(doc)),
        dataQuality: dataQualityFromInferenceDoc(doc),
        providerLabel: creatorLabel,
        creatorSlug: creator.toLowerCase(),
        ...listFieldsFromEnrichment(enrichment),
      };

      if (!rowPassesCompliance(row, filters.compliance)) continue;
      if (filters.modelAccess && modelAccessGap(row, filters.modelAccess)) continue;
      if (!rowPassesLeaderboardScoreThresholds(row, filters.leaderboardScores)) continue;

      const matchesDiscovery = !filters.discoveryTasks || matchesDiscoveryTasks(filters.discoveryTasks, discoveryCapabilities);
      const matchesCapabilities = rowPassesCapabilityFilters(row, filters.capabilities);
      const matchesStatus = rowPassesStatus(row, filters.status);
      if (categories) {
        if (matchesCreator && matchesCapabilities && matchesStatus) discoveryRows.push(discoveryCapabilities);
        if (matchesDiscovery && matchesCapabilities && matchesStatus) {
          allCreators++;
          const creatorKeys = new Set([
            idLow.split("/")[0],
            idLow.split(":")[0],
            creatorLabel.toLowerCase(),
          ]);
          for (const key of creatorKeys) {
            if (idLow.startsWith(`${key}/`) || idLow.startsWith(`${key}:`) || creatorLabel.toLowerCase() === key) {
              creatorCounts[key] = (creatorCounts[key] ?? 0) + 1;
            }
          }
        }
        if (matchesDiscovery && matchesCapabilities && matchesCreator) {
          allStatuses++;
          const status = row.status ?? "";
          statusCounts[status] = (statusCounts[status] ?? 0) + 1;
        }
        if (matchesDiscovery && matchesCapabilities && matchesCreator && matchesStatus) {
          for (const label of REGISTRY_CAPABILITY_FILTER_OPTIONS) {
            if (rowPassesCapabilityFilters(row, [label])) capabilityCounts[label]++;
          }
        }
      }
      if (!matchesDiscovery || !matchesCapabilities || !matchesCreator || !matchesStatus) continue;

      rows.push(row);
    }

    return {
      rows,
      facets: categories && {
        capabilities: capabilityCounts,
        creators: creatorCounts,
        statuses: statusCounts,
        allCreators,
        allStatuses,
        discovery: countDiscoveryMatches(discoveryRows, categories, (caps) => caps),
        availableDiscovery: countDiscoveryMatches(availableDiscoveryRows, categories, (caps) => caps),
      },
      creators: [...creators].map(([slug, name]) => ({ slug, name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      inferenceSourceCount,
      inferenceRecognizedCount,
    };
  }

  async browseInferenceRegistry(
    filters: InferenceRegistryFilters,
    categories?: DiscoveryCategory[],
  ): Promise<{
    facets?: RegistryFacetCounts;
    models: RegistryInferenceListRow[];
    total: number;
    creators: Array<{ slug: string; name: string }>;
    inferenceSourceCount: number;
    inferenceRecognizedCount: number;
  }> {
    const collected = await this.matchInferenceRegistry(filters, categories);
    let rows = collected.rows;
    const sortField = filters.sort ?? "displayName";
    const order = filters.order === "desc" ? -1 : 1;
    rows.sort((a, b) => {
      if (sortField.startsWith("pricing.")) {
        // A model with no known price is last in both directions.
        const known = Number(hasKnownPrice(b.pricing)) - Number(hasKnownPrice(a.pricing));
        if (known !== 0) return known;
      }
      const va = sortValue(a, sortField);
      const vb = sortValue(b, sortField);
      if (va < vb) return -1 * order;
      if (va > vb) return 1 * order;
      return 0;
    });

    const total = rows.length;
    const offset = filters.offset ?? 0;
    const requested = filters.limit ?? 20;
    const limit = Math.min(
      Number.isFinite(requested) && requested > 0 ? Math.trunc(requested) : 20,
      15_000,
    );
    rows = rows.slice(offset, offset + limit);

    return {
      models: rows,
      facets: collected.facets,
      total,
      creators: collected.creators,
      inferenceSourceCount: collected.inferenceSourceCount,
      inferenceRecognizedCount: collected.inferenceRecognizedCount,
    };
  }

  async summarizeInferenceByProvider(
    filters: Pick<InferenceRegistryFilters, "search" | "capabilities" | "providerPrefix"> = {},
  ): Promise<{
    providers: InferenceProviderGroup[];
    providerOptions: Array<{
      providerPrefix: string;
      providerLabel: string;
      count: number;
    }>;
    totalModels: number;
    capabilityCounts: Record<string, number>;
  }> {
    const collected = await this.matchInferenceRegistry({ search: filters.search });
    const mapped = collected.rows.map((row) => ({
      inferenceId: row.inferenceId,
      providerLabel: row.providerLabel,
      capabilities: row.outputModalities,
    }));
    const capabilityScoped = applyInferenceCapabilityFilters(
      mapped,
      filters.capabilities,
    ).rows;
    const providerOptions = summarizeInferenceProviders(capabilityScoped).map((group) => ({
      providerPrefix: group.providerPrefix,
      providerLabel: group.providerLabel,
      count: group.count,
    }));

    const providerPrefix = filters.providerPrefix?.trim() ?? "";
    const providerScoped = providerPrefix
      ? mapped.filter(
          (row) => providerPrefixFromInferenceId(row.inferenceId) === providerPrefix,
        )
      : mapped;
    const { rows, capabilityCounts } = applyInferenceCapabilityFilters(
      providerScoped,
      filters.capabilities,
    );

    if (
      providerPrefix &&
      !providerOptions.some((option) => option.providerPrefix === providerPrefix)
    ) {
      providerOptions.push({
        providerPrefix,
        providerLabel: modelCreatorLabel(providerPrefix),
        count: 0,
      });
    }

    return {
      providers: summarizeInferenceProviders(rows),
      providerOptions,
      totalModels: rows.length,
      capabilityCounts,
    };
  }

  async getInferenceRegistryDetail(
    openRouterId: string,
  ): Promise<RegistryInferenceDetail | null> {
    const raw =
      (await this.inferenceRepo.findOneByOpenRouterId(openRouterId)) ?? null;
    if (!raw) return null;

    const doc = unwrapInferenceDocument(raw);
    const inferenceId = openRouterIdOf(doc);
    if (!inferenceId || isOpenRouterNonProviderId(inferenceId)) return null;

    const tail = openRouterSlugTail(inferenceId);
    const catalogMatches =
      await this.catalogRepo.findModelsByArtificialAnalysisSlugs(
        catalogSlugQueryKeys([tail]),
      );
    const catalog = lookupCatalogModel(buildCatalogLookup(catalogMatches), tail);

    let catalogProvider = undefined;
    const providerId = catalog?.providerId;
    if (providerId) {
      catalogProvider =
        (await this.catalogRepo.findProviderById(providerId)) ?? undefined;
    } else {
      const d = doc as Record<string, unknown>;
      const catalogProviderId = str(d.catalogProviderId);
      if (catalogProviderId && ObjectId.isValid(catalogProviderId)) {
        catalogProvider =
          (await this.catalogRepo.findProviderById(
            new ObjectId(catalogProviderId),
          )) ?? undefined;
      }
    }

    const enrichment = resolveRegistryEnrichment(doc, catalog, catalogProvider);
    const leaderboardScores = resolveRegistryLeaderboardScores(doc, catalog);
    const pricing = resolveRegistryPricing(doc, catalog);
    const contextTokens = contextTokensFromInferenceDoc(doc);

    const row: RegistryInferenceDetail = {
      inferenceId,
      name: nameFromInferenceDoc(doc),
      outputModalities: resolveRegistryCapabilities(doc, catalog),
      readsImages: inferenceModelReadsImages(doc),
      contextTokens,
      pricing,
      leaderboardScores,
      compliance: complianceFromInferenceDoc(doc),
      deploymentOptions: deploymentOptionsFromInferenceDoc(doc),
      catalogModelId: catalogModelIdFromInferenceDoc(doc, catalog),
      status: normalizeRegistryStatus(statusFromInferenceDoc(doc)),
      dataQuality: dataQualityFromInferenceDoc(doc),
      providerLabel: providerLabelFromId(
        inferenceId,
        catalogProvider && resolveOpenRouterProviderSlug(catalogProvider) === providerPrefixFromInferenceId(inferenceId)
          ? catalogProvider.name
          : undefined,
      ),
      creatorSlug: providerPrefixFromInferenceId(inferenceId).toLowerCase(),
      ...listFieldsFromEnrichment(enrichment),
      enrichment,
      inferenceRaw: jsonPlain(doc) as Record<string, unknown>,
      catalogRaw: catalog ? (jsonPlain(catalog) as Record<string, unknown>) : undefined,
    };

    return row;
  }

  /** Map inference catalog ids to `stagedModels` ids for benchmarks. */
  async resolveCatalogModelIds(inferenceIds: string[]): Promise<{
    modelIds: string[];
    unresolvedInferenceIds: string[];
    byInferenceId: Record<string, string>;
  }> {
    const unique = [...new Set(inferenceIds.map((id) => id.trim()).filter(Boolean))];
    if (unique.length === 0) {
      return { modelIds: [], unresolvedInferenceIds: [], byInferenceId: {} };
    }

    const wanted = new Set(unique);
    const rawDocs = await this.inferenceRepo.loadAllInferenceModels();
    const docs = rawDocs
      .map((d) => unwrapInferenceDocument(d))
      .filter((d) => inferenceLookupIds(d).some((id) => wanted.has(id)));

    const tails = [
      ...new Set(
        docs.map((d) => openRouterSlugTail(openRouterIdOf(d))).filter(Boolean),
      ),
    ];
    const catalogMatches =
      await this.catalogRepo.findModelsByArtificialAnalysisSlugs(
        catalogSlugQueryKeys(tails),
      );
    const bySlug = buildCatalogLookup(catalogMatches);

    const byInferenceId: Record<string, string> = {};
    const modelIdSet = new Set<string>();

    for (const doc of docs) {
      const inferenceId = openRouterIdOf(doc);
      if (!inferenceId || isOpenRouterNonProviderId(inferenceId)) continue;
      const catalog = lookupCatalogModel(bySlug, openRouterSlugTail(inferenceId));
      const catalogId = catalogModelIdFromInferenceDoc(doc, catalog);
      if (!catalogId) continue;
      for (const id of inferenceLookupIds(doc)) {
        if (wanted.has(id)) byInferenceId[id] = catalogId;
      }
      modelIdSet.add(catalogId);
    }

    const unresolvedInferenceIds = unique.filter((id) => !byInferenceId[id]);

    return {
      modelIds: [...modelIdSet],
      unresolvedInferenceIds,
      byInferenceId,
    };
  }
}
