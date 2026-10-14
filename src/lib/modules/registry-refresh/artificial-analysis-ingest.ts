import type { Db, ObjectId } from "mongodb";
import { normalizeRegistrySlug } from "../model-registry/inference-model.schema";
import type {
  ArtificialAnalysisModelMeta,
  ModelBenchmarks,
  ModelDocument,
  ModelLatency,
  ProviderDocument,
} from "../model-registry/model-registry.schema";
import {
  PROVIDERS_COLLECTION,
  STAGED_MODELS_COLLECTION,
} from "../model-registry/model-registry.schema";
import {
  fetchArtificialAnalysisModels,
  type ArtificialAnalysisModel,
} from "./artificial-analysis-client";
import { recordRegistryRefreshOutcome } from "./registry-refresh-outcome.repository";

export interface ArtificialAnalysisSyncStats {
  matched: number;
  updated: number;
  errors: string[];
}

function benchmarksFromAaEvaluations(
  evaluations: Record<string, number> | undefined,
): ModelBenchmarks {
  if (!evaluations) return {};
  const out: ModelBenchmarks = {};

  const map: Record<string, string> = {
    artificial_analysis_intelligence_index: "artificialAnalysisIntelligenceIndex",
    artificial_analysis_coding_index: "artificialAnalysisCodingIndex",
    artificial_analysis_math_index: "artificialAnalysisMathIndex",
    mmlu_pro: "mmluPro",
    gpqa: "gpqa",
    livecodebench: "liveCodeBench",
    hle: "hle",
    scicode: "sciCode",
    ifbench: "ifBench",
    terminalbench_hard: "terminalBenchHard",
    aime_25: "aime25",
    tau2: "tau2",
  };

  for (const [aaKey, benchKey] of Object.entries(map)) {
    const value = evaluations[aaKey];
    if (typeof value === "number" && Number.isFinite(value)) {
      out[benchKey] = value;
    }
  }

  return out;
}

function latencyFromAaModel(model: ArtificialAnalysisModel): ModelLatency | undefined {
  const ttft = model.median_time_to_first_token_seconds;
  const tps = model.median_output_tokens_per_second;
  if (ttft == null && tps == null) return undefined;
  return {
    medianTimeToFirstTokenSeconds: ttft ?? null,
    medianOutputTokensPerSecond: tps ?? null,
  };
}

function artificialAnalysisMetaFromAa(
  model: ArtificialAnalysisModel,
): ArtificialAnalysisModelMeta {
  const benchmarks = benchmarksFromAaEvaluations(model.evaluations);
  return {
    modelId: model.id,
    modelSlug: model.slug,
    name: model.name,
    releaseDate: model.release_date ?? null,
    creator: model.model_creator
      ? { name: model.model_creator.name, slug: model.model_creator.slug }
      : null,
    benchmarks,
    pricingSummary: model.pricing
      ? {
          inputPer1m: model.pricing.price_1m_input_tokens ?? null,
          outputPer1m: model.pricing.price_1m_output_tokens ?? null,
          blendedPer1m: model.pricing.price_1m_blended_3_to_1 ?? null,
        }
      : null,
    evaluations: (model.evaluations ?? {}) as Record<string, unknown>,
    pricing: (model.pricing ?? {}) as Record<string, unknown>,
    medianOutputTokensPerSecond: model.median_output_tokens_per_second ?? null,
    medianTimeToFirstTokenSeconds: model.median_time_to_first_token_seconds ?? null,
    medianTimeToFirstAnswerToken: model.median_time_to_first_answer_token ?? null,
  };
}

function slugKeysForModel(doc: ModelDocument): string[] {
  const keys = new Set<string>();
  const add = (s: string | undefined) => {
    const t = s?.trim();
    if (!t) return;
    keys.add(normalizeRegistrySlug(t));
    if (t.includes("/")) {
      keys.add(normalizeRegistrySlug(t.slice(t.lastIndexOf("/") + 1)));
    }
  };
  add(doc.modelSlug);
  add(doc.identifier);
  add(doc.artificialAnalysis?.modelSlug);
  return [...keys];
}

export async function syncArtificialAnalysisToStagedModels(
  db: Db,
  signal?: AbortSignal,
  audit?: { jobId: ObjectId },
  apiKey?: string | null,
): Promise<ArtificialAnalysisSyncStats> {
  const stats: ArtificialAnalysisSyncStats = { matched: 0, updated: 0, errors: [] };

  let aaModels: ArtificialAnalysisModel[];
  try {
    aaModels = await fetchArtificialAnalysisModels(signal, apiKey);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    stats.errors.push(message);
    return stats;
  }

  const bySlug = new Map<string, ArtificialAnalysisModel>();
  for (const m of aaModels) {
    bySlug.set(normalizeRegistrySlug(m.slug), m);
  }

  const providerSlugById = new Map<string, string>();
  if (audit) {
    const providers = await db
      .collection<Pick<ProviderDocument, "_id" | "slug">>(PROVIDERS_COLLECTION)
      .find({}, { projection: { slug: 1 } })
      .toArray();
    for (const provider of providers) {
      providerSlugById.set(provider._id.toString(), provider.slug);
    }
  }

  const col = db.collection<ModelDocument>(STAGED_MODELS_COLLECTION);
  const staged = await col.find({ status: { $ne: "deprecated" } }).toArray();

  for (const doc of staged) {
    if (signal?.aborted) break;
    if (doc.dataQuality === "complete") continue;

    const keys = slugKeysForModel(doc);
    const match = keys.map((k) => bySlug.get(k)).find(Boolean);
    if (!match) continue;

    stats.matched += 1;
    const aaMeta = artificialAnalysisMetaFromAa(match);
    const benchmarks = {
      ...(doc.benchmarks ?? {}),
      ...(aaMeta.benchmarks ?? {}),
    };
    const latency = latencyFromAaModel(match) ?? doc.latency;
    const aaSlug = doc.artificialAnalysis?.modelSlug?.trim();
    const providerSlug = providerSlugById.get(doc.providerId.toString());
    const openRouterId =
      aaSlug?.includes("/")
        ? aaSlug
        : providerSlug
          ? `${providerSlug}/${doc.identifier}`
          : doc.identifier;

    try {
      await col.updateOne(
        { _id: doc._id },
        {
          $set: {
            artificialAnalysis: {
              ...(doc.artificialAnalysis ?? {}),
              ...aaMeta,
              modelSlug: doc.artificialAnalysis?.modelSlug ?? aaMeta.modelSlug,
              modelId: doc.artificialAnalysis?.modelId ?? aaMeta.modelId,
            },
            benchmarks,
            latency,
            updatedAt: new Date(),
          },
        },
      );
      stats.updated += 1;
      if (audit) {
        await recordRegistryRefreshOutcome(db, {
          jobId: audit.jobId,
          openRouterId,
          stagedModelId: doc._id,
          providerSlug,
          outcome: "updated",
          phase: "artificial_analysis",
          message: "Matched Artificial Analysis benchmarks",
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      stats.errors.push(`${doc.identifier}: ${message}`);
      if (audit) {
        try {
          await recordRegistryRefreshOutcome(db, {
            jobId: audit.jobId,
            openRouterId,
            stagedModelId: doc._id,
            providerSlug,
            outcome: "error",
            phase: "artificial_analysis",
            message,
          });
        } catch (auditErr) {
          const auditMessage = auditErr instanceof Error ? auditErr.message : String(auditErr);
          stats.errors.push(`audit ${openRouterId}: ${auditMessage}`);
        }
      }
    }
  }

  return stats;
}
