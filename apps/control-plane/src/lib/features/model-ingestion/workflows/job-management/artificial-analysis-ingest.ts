import type { Db, ObjectId } from "mongodb";
import { normalizeRegistrySlug } from "../../../model-registry/workflows/catalog/inference-model.schema";
import type {
  ArtificialAnalysisModelMeta,
  ModelLeaderboardScores,
  ModelDocument,
  ModelLatency,
  ProviderDocument,
} from "../../../model-registry/workflows/catalog/model-registry.schema";
import {
  PROVIDERS_COLLECTION,
  STAGED_MODELS_COLLECTION,
} from "../../../model-registry/workflows/catalog/model-registry.schema";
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

function leaderboardScoresFromAaEvaluations(
  evaluations: Record<string, number> | undefined,
): ModelLeaderboardScores {
  if (!evaluations) return {};
  const out: ModelLeaderboardScores = {};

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
  const leaderboardScores = leaderboardScoresFromAaEvaluations(model.evaluations);
  return {
    modelId: model.id,
    modelSlug: model.slug,
    name: model.name,
    releaseDate: model.release_date ?? null,
    creator: model.model_creator
      ? { name: model.model_creator.name, slug: model.model_creator.slug }
      : null,
    leaderboardScores,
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

/**
 * Exact keys for one slug: normalized, without the provider prefix, without a
 * `:variant` suffix, and without a trailing date stamp (`-20250514`, `-2025-05-14`).
 */
export function aaExactKeys(raw: string | undefined): string[] {
  const t = raw?.trim();
  if (!t) return [];
  const keys = new Set<string>();
  const tail = t.includes("/") ? t.slice(t.lastIndexOf("/") + 1) : t;
  for (const s of [t, tail, tail.replace(/:[^:]+$/, "")]) {
    const n = normalizeRegistrySlug(s);
    if (!n) continue;
    keys.add(n);
    keys.add(n.replace(/-(\d{8}|\d{4}-\d{2}-\d{2})$/, ""));
  }
  return [...keys];
}

/**
 * Order-free key: the same tokens in any order. Artificial Analysis writes
 * `claude-4-5-sonnet` and `llama-3-1-instruct-405b` where OpenRouter has
 * `claude-sonnet-4.5` and `llama-3.1-405b-instruct`. Used only when no exact key
 * matches, and only when one AA model has the key.
 */
export function aaTokenKey(exactKey: string): string {
  return exactKey.split("-").filter(Boolean).sort().join("-");
}

function slugKeysForModel(doc: ModelDocument): string[] {
  const keys = new Set<string>();
  for (const s of [doc.modelSlug, doc.identifier, doc.artificialAnalysis?.modelSlug]) {
    for (const k of aaExactKeys(s)) keys.add(k);
  }
  return [...keys];
}

/** Index AA models by exact keys, plus order-free keys that point at exactly one model. */
export function indexAaModels(models: ArtificialAnalysisModel[]): {
  find: (keys: string[]) => ArtificialAnalysisModel | undefined;
} {
  const exact = new Map<string, ArtificialAnalysisModel>();
  const byTokens = new Map<string, ArtificialAnalysisModel | null>();
  for (const m of models) {
    for (const key of aaExactKeys(m.slug)) {
      if (!exact.has(key)) exact.set(key, m);
      const tk = aaTokenKey(key);
      const seen = byTokens.get(tk);
      byTokens.set(tk, seen === undefined || seen === m ? m : null);
    }
  }
  return {
    find(keys) {
      for (const k of keys) {
        const hit = exact.get(k);
        if (hit) return hit;
      }
      for (const k of keys) {
        const hit = byTokens.get(aaTokenKey(k));
        if (hit) return hit;
      }
      return undefined;
    },
  };
}

export async function syncArtificialAnalysisToStagedModels(
  db: Db,
  signal?: AbortSignal,
  audit?: { jobId: ObjectId },
  apiKey?: string | null,
  modelsUrl?: string | null,
): Promise<ArtificialAnalysisSyncStats> {
  const stats: ArtificialAnalysisSyncStats = { matched: 0, updated: 0, errors: [] };

  const aaModels = await fetchArtificialAnalysisModels(signal, apiKey, modelsUrl);

  const aaIndex = indexAaModels(aaModels);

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
    const match = aaIndex.find(keys);
    if (!match) continue;

    stats.matched += 1;
    const aaMeta = artificialAnalysisMetaFromAa(match);
    const leaderboardScores = {
      ...(doc.leaderboardScores ?? {}),
      ...(aaMeta.leaderboardScores ?? {}),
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
            leaderboardScores,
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
