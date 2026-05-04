import type { Db, ObjectId } from "mongodb";
import { ModelRegistryRepository } from "./model-registry.repository";
import { InferenceModelRepository } from "./inference-model.repository";
import type {
  ModelBenchmarks,
  ModelCompliance,
  ModelDocument,
} from "./model-registry.schema";
import {
  INFERENCE_SYNTHETIC_ID_PREFIX,
  openRouterSlugTail,
  type InferenceModelDocument,
  type InferenceRegistryFilters,
  type RegistryInferenceDetail,
  type RegistryInferenceListRow,
} from "./inference-model.schema";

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

export function outputModalitiesFromInferenceDoc(
  doc: InferenceModelDocument,
): string[] {
  const top = doc.output_modalities;
  if (Array.isArray(top)) {
    return top.filter((x): x is string => typeof x === "string");
  }
  const arch = doc.architecture as Record<string, unknown> | undefined;
  const fromArch = arch?.output_modalities;
  if (Array.isArray(fromArch)) {
    return fromArch.filter((x): x is string => typeof x === "string");
  }
  return [];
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

export function pricingPer1kFromInferenceDoc(
  doc: InferenceModelDocument,
): { input1kTokens: number; output1kTokens: number; currency: string } {
  const p = doc.pricing as Record<string, unknown> | undefined;
  const currency = str(p?.currency) ?? "USD";
  let inPerTok = numFromUnknown(p?.prompt);
  let outPerTok = numFromUnknown(p?.completion);
  if (inPerTok == null) inPerTok = numFromUnknown(p?.input);
  if (outPerTok == null) outPerTok = numFromUnknown(p?.output);
  const to1k = (x: number | null) => (x == null ? 0 : x * 1000);
  return {
    input1kTokens: to1k(inPerTok),
    output1kTokens: to1k(outPerTok),
    currency,
  };
}

/** Registry list/detail status from inference fields only (not `models` collection). */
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

/** Benchmarks only: `models` / AA secondary source keyed by slug tail (see `openRouterSlugTail`). */
function benchmarksFromCatalogModel(
  m: ModelDocument | undefined,
): ModelBenchmarks {
  if (!m) return {};
  const aa = m.artificialAnalysis?.benchmarks;
  const top = m.benchmarks ?? {};
  const fromAa =
    aa && typeof aa === "object" && !Array.isArray(aa)
      ? (aa as ModelBenchmarks)
      : {};
  return { ...fromAa, ...top };
}

function providerLabelFromId(openRouterId: string): string {
  if (openRouterId.startsWith(INFERENCE_SYNTHETIC_ID_PREFIX)) {
    return "Inference";
  }
  const parts = openRouterId.split("/").filter(Boolean);
  if (parts.length >= 2) {
    return parts[0]!.replace(/[-_]/g, " ");
  }
  return parts[0] ?? "—";
}

function benchmarkScore(
  benchmarks: Record<string, number | undefined>,
  key: string,
): number | undefined {
  const v = benchmarks[key];
  return v == null ? undefined : v;
}

function catalogPrefScore(m: ModelDocument): number {
  const b = m.benchmarks ?? {};
  return Object.keys(b).filter((k) => b[k] != null).length;
}

function catalogSlugKey(m: ModelDocument): string | undefined {
  return m.modelSlug ?? m.artificialAnalysis?.modelSlug;
}

function bestCatalogBySlug(
  models: ModelDocument[],
): Map<string, ModelDocument> {
  const map = new Map<string, ModelDocument>();
  for (const m of models) {
    const slug = catalogSlugKey(m);
    if (!slug) continue;
    const prev = map.get(slug);
    if (!prev || catalogPrefScore(m) > catalogPrefScore(prev)) {
      map.set(slug, m);
    }
  }
  return map;
}

function modalityFilterMatch(cap: string, modalities: string[]): boolean {
  const joint = modalities.join(" ").toLowerCase();
  switch (cap) {
    case "chat":
      return joint.includes("text");
    case "vision":
      return joint.includes("image");
    case "embedding":
      return joint.includes("embed");
    case "function-calling":
      return joint.includes("tool") || joint.includes("json");
    case "reasoning":
      return joint.includes("reason");
    case "code":
      return joint.includes("text") || joint.includes("code");
    default:
      return modalities.some((m) => m.toLowerCase().includes(cap.toLowerCase()));
  }
}

function rowPassesCapabilityFilters(
  row: RegistryInferenceListRow,
  caps: string[] | undefined,
): boolean {
  if (!caps?.length) return true;
  const mods = row.outputModalities;
  return caps.every((c) => modalityFilterMatch(c, mods));
}

function rowPassesCompliance(
  row: RegistryInferenceListRow,
  compliance: InferenceRegistryFilters["compliance"],
): boolean {
  if (!compliance) return true;
  const c = row.compliance;
  if (!c) return false;
  if (compliance.hipaa && !c.hipaa) return false;
  if (compliance.gdpr && !c.gdpr) return false;
  if (compliance.soc2 && !c.soc2) return false;
  return true;
}

function rowPassesBenchmarkThresholds(
  row: RegistryInferenceListRow,
  thresholds: Record<string, number> | undefined,
): boolean {
  if (!thresholds) return true;
  for (const [key, min] of Object.entries(thresholds)) {
    if (min == null) continue;
    const v = benchmarkScore(row.benchmarks, key);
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
    case "benchmarks.mmlu":
      return benchmarkScore(row.benchmarks, "mmlu") ?? -1;
    case "displayName":
    default:
      return row.name.toLowerCase();
  }
}

export class InferenceRegistryService {
  private inferenceRepo: InferenceModelRepository;
  private catalogRepo: ModelRegistryRepository;

  constructor(db: Db) {
    this.inferenceRepo = new InferenceModelRepository(db);
    this.catalogRepo = new ModelRegistryRepository(db);
  }

  async browseInferenceRegistry(
    filters: InferenceRegistryFilters,
  ): Promise<{
    models: RegistryInferenceListRow[];
    total: number;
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
    const catalogMatches =
      await this.catalogRepo.findModelsByArtificialAnalysisSlugs(tails);
    const bySlug = bestCatalogBySlug(catalogMatches);

    let rows: RegistryInferenceListRow[] = [];
    for (const doc of docs) {
      const inferenceId = openRouterIdOf(doc);
      if (!inferenceId) continue;

      const tail = openRouterSlugTail(inferenceId);
      const catalog = bySlug.get(tail);
      const benchmarks = benchmarksFromCatalogModel(catalog);

      const search = filters.search?.trim().toLowerCase();
      if (search) {
        const hay = `${inferenceId} ${nameFromInferenceDoc(doc)}`.toLowerCase();
        if (!hay.includes(search)) continue;
      }

      if (filters.providerPrefix) {
        const prefix = filters.providerPrefix.toLowerCase();
        const idLow = inferenceId.toLowerCase();
        if (!idLow.startsWith(`${prefix}/`) && !idLow.startsWith(`${prefix}:`)) {
          const prov = providerLabelFromId(inferenceId).toLowerCase();
          if (prov !== prefix && !idLow.startsWith(prefix)) continue;
        }
      }

      const contextTokens = contextTokensFromInferenceDoc(doc);
      if (
        filters.minContextWindow != null &&
        contextTokens < filters.minContextWindow
      ) {
        continue;
      }

      const pricing = pricingPer1kFromInferenceDoc(doc);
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

      const row: RegistryInferenceListRow = {
        inferenceId,
        name: nameFromInferenceDoc(doc),
        outputModalities: outputModalitiesFromInferenceDoc(doc),
        contextTokens,
        pricing,
        benchmarks,
        compliance: complianceFromInferenceDoc(doc),
        deploymentOptions: deploymentOptionsFromInferenceDoc(doc),
        catalogModelId: catalog ? catalog._id.toString() : undefined,
        status: normalizeRegistryStatus(statusFromInferenceDoc(doc)),
        dataQuality: dataQualityFromInferenceDoc(doc),
        providerLabel: providerLabelFromId(inferenceId),
      };

      if (!rowPassesCapabilityFilters(row, filters.capabilities)) continue;
      if (!rowPassesCompliance(row, filters.compliance)) continue;
      if (!rowPassesBenchmarkThresholds(row, filters.benchmarks)) continue;
      if (!rowPassesStatus(row, filters.status)) continue;

      rows.push(row);
    }

    const sortField = filters.sort ?? "displayName";
    const order = filters.order === "desc" ? -1 : 1;
    rows.sort((a, b) => {
      const va = sortValue(a, sortField);
      const vb = sortValue(b, sortField);
      if (va < vb) return -1 * order;
      if (va > vb) return 1 * order;
      return 0;
    });

    const total = rows.length;
    const offset = filters.offset ?? 0;
    const limit = Math.min(filters.limit ?? 20, 100);
    rows = rows.slice(offset, offset + limit);

    return {
      models: rows,
      total,
      inferenceSourceCount,
      inferenceRecognizedCount,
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
    if (!inferenceId) return null;

    const tail = openRouterSlugTail(inferenceId);
    const catalogMatches =
      await this.catalogRepo.findModelsByArtificialAnalysisSlugs([tail]);
    const catalog = bestCatalogBySlug(catalogMatches).get(tail);

    const benchmarks = benchmarksFromCatalogModel(catalog);
    const pricing = pricingPer1kFromInferenceDoc(doc);
    const contextTokens = contextTokensFromInferenceDoc(doc);

    const row: RegistryInferenceDetail = {
      inferenceId,
      name: nameFromInferenceDoc(doc),
      outputModalities: outputModalitiesFromInferenceDoc(doc),
      contextTokens,
      pricing,
      benchmarks,
      compliance: complianceFromInferenceDoc(doc),
      deploymentOptions: deploymentOptionsFromInferenceDoc(doc),
      catalogModelId: catalog ? catalog._id.toString() : undefined,
      status: normalizeRegistryStatus(statusFromInferenceDoc(doc)),
      dataQuality: dataQualityFromInferenceDoc(doc),
      providerLabel: providerLabelFromId(inferenceId),
      inferenceRaw: jsonPlain(doc) as Record<string, unknown>,
      catalogRaw: catalog ? (jsonPlain(catalog) as Record<string, unknown>) : undefined,
    };

    return row;
  }
}
