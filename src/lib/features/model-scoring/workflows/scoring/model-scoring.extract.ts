import {
  isOpenRouterNonProviderId,
  type InferenceModelDocument,
} from "../../../model-registry/workflows/catalog/inference-model.schema";
import {
  capabilitiesFromInferenceDoc,
  contextTokensFromInferenceDoc,
  openRouterIdOf,
  pricingPer1kFromInferenceDoc,
  resolveRegistryLeaderboardScores,
} from "../../../model-registry/workflows/catalog/inference-registry.service";
import { blendedPrice } from "../../../model-registry/workflows/catalog/model-pricing";
import { clampManualBoost } from "./model-scoring.formula";
import type { ModelDocument } from "../../../model-registry/workflows/catalog/model-registry.schema";
import { PERF_LEADERBOARD_KEY, type ScoringSubject } from "./model-scoring.schema";

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const x = Number(v);
    return Number.isFinite(x) ? x : null;
  }
  return null;
}

function dateFromUnknown(v: unknown): Date | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v;
  if (typeof v === "number" && Number.isFinite(v)) {
    const ms = v < 1e12 ? v * 1000 : v;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof v === "string" && v.trim()) {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function providerSlugOf(doc: InferenceModelDocument, inferenceId: string): string {
  const d = doc as Record<string, unknown>;
  const direct =
    str(d.catalogProviderSlug) ??
    str(d.providerSlug) ??
    str(d.provider_slug);
  if (direct) return direct.toLowerCase();
  const slash = inferenceId.indexOf("/");
  if (slash > 0) return inferenceId.slice(0, slash).toLowerCase();
  return "unknown";
}

function nameOf(doc: InferenceModelDocument, inferenceId: string): string {
  const d = doc as Record<string, unknown>;
  return (
    str(d.name) ??
    str(d.displayName) ??
    str(d.display_name) ??
    inferenceId
  );
}

function statusOf(doc: InferenceModelDocument): string {
  const d = doc as Record<string, unknown>;
  return str(d.status) ?? "active";
}

function releasedAtOf(doc: InferenceModelDocument): Date | null {
  const d = doc as Record<string, unknown>;
  const fromRoot = dateFromUnknown(d.releasedAt ?? d.released_at);
  if (fromRoot) return fromRoot;
  const aa = d.artificialAnalysis as Record<string, unknown> | undefined;
  if (aa) {
    const fromAa = dateFromUnknown(aa.releaseDate ?? aa.releasedAt);
    if (fromAa) return fromAa;
  }
  return null;
}

function manualBoostOf(doc: InferenceModelDocument): number {
  const d = doc as Record<string, unknown>;
  const scoring = d.scoring as Record<string, unknown> | undefined;
  return clampManualBoost(scoring?.manualBoost);
}

/**
 * General performance is the Artificial Analysis Intelligence Index only. It is
 * not averaged with other benchmarks (that would count them twice) or mixed with
 * Elo (a different scale in the same percentile column).
 */
function generalPerformanceOf(leaderboardScores: Record<string, number>): number | null {
  const intel = leaderboardScores[PERF_LEADERBOARD_KEY];
  return typeof intel === "number" && Number.isFinite(intel) ? intel : null;
}

/** True when the listing says the model costs nothing (not when price is just missing). */
function isExplicitlyFree(doc: InferenceModelDocument, inferenceId: string): boolean {
  if (/:free$/i.test(inferenceId)) return true;
  const pricing = (doc as Record<string, unknown>).pricing as Record<string, unknown> | undefined;
  if (!pricing) return false;
  const pairs: Array<[unknown, unknown]> = [
    [pricing.prompt, pricing.completion],
    [pricing.input1kTokens, pricing.output1kTokens],
  ];
  return pairs.some(([a, b]) => num(a) === 0 && num(b) === 0);
}

/**
 * `catalog` is the linked staged model. Its benchmarks (Artificial Analysis sync)
 * are merged in so scores pick them up before the model is re-promoted.
 */
export function scoringSubjectFromInferenceDoc(
  doc: InferenceModelDocument,
  catalog?: ModelDocument,
): ScoringSubject | null {
  const inferenceId = openRouterIdOf(doc);
  if (!inferenceId || isOpenRouterNonProviderId(inferenceId)) return null;

  const pricing = pricingPer1kFromInferenceDoc(doc);
  const costSum = blendedPrice(pricing) ?? 0;
  const context = contextTokensFromInferenceDoc(doc);
  const leaderboardScores = resolveRegistryLeaderboardScores(doc, catalog);
  const numericBenches: Record<string, number> = {};
  for (const [key, value] of Object.entries(leaderboardScores)) {
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      numericBenches[key] = value;
    }
  }

  const providerSlug = providerSlugOf(doc, inferenceId);

  return {
    mongoId: doc._id.toString(),
    inferenceId,
    name: nameOf(doc, inferenceId),
    providerSlug,
    providerLabel: providerSlug,
    status: statusOf(doc),
    capabilities: capabilitiesFromInferenceDoc(doc),
    contextWindow: context > 0 ? context : null,
    costPer1k: costSum > 0 ? costSum : isExplicitlyFree(doc, inferenceId) ? 0 : null,
    leaderboardScores: numericBenches,
    generalPerformance: generalPerformanceOf(numericBenches),
    releasedAt: releasedAtOf(doc),
    manualBoost: manualBoostOf(doc),
  };
}
