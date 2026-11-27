import type { Db } from "mongodb";
import { InferenceModelRepository } from "../../../model-registry/workflows/catalog/inference-model.repository";
import type { InferenceModelDocument } from "../../../model-registry/workflows/catalog/inference-model.schema";
import type {
  DirectSourceAlias,
  ModelDocument,
  ModelPrimarySource,
} from "../../../model-registry/workflows/catalog/model-registry.schema";

export interface StagedFamilyIdentity {
  identifier: string;
  modelSlug?: string | null;
  openRouter?: { canonicalSlug?: string | null } | null;
  primarySource?: ModelPrimarySource | null;
}

export type FamilyMatch<T> =
  | { kind: "none" }
  | { kind: "one"; match: T }
  | { kind: "several"; matches: T[] };

/**
 * Comparison key for cross-source equality. Not stored.
 * Punctuation is normalized and a trailing snapshot date is removed.
 * An OpenRouter route suffix (`:free`, `:nitro`) is kept.
 */
export function modelFamilyKey(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return "";
  const slash = trimmed.indexOf("/");
  const tail = slash >= 0 ? trimmed.slice(slash + 1) : trimmed;
  const colon = tail.indexOf(":");
  const route = colon >= 0 ? tail.slice(colon) : "";
  const body = colon >= 0 ? tail.slice(0, colon) : tail;
  const normalized = body.replace(/[._]/g, "-").replace(/-\d{8}$/, "");
  return `${normalized}${route}`;
}

export function familyKeysForStagedModel(model: StagedFamilyIdentity): string[] {
  const keys = new Set<string>();
  const add = (value?: string | null) => {
    if (!value?.trim()) return;
    const key = modelFamilyKey(value);
    if (key) keys.add(key);
  };
  add(model.identifier);
  add(model.modelSlug);
  add(model.openRouter?.canonicalSlug);
  return [...keys];
}

export function isOpenRouterStagedRow(model: {
  primarySource?: ModelPrimarySource | null;
  openRouter?: unknown;
}): boolean {
  return model.primarySource === "openrouter" || model.openRouter != null;
}

export function isDirectOnlyStagedRow(model: {
  primarySource?: ModelPrimarySource | null;
  openRouter?: unknown;
}): boolean {
  if (model.primarySource === "direct") return true;
  if (model.primarySource === "openrouter") return false;
  return model.openRouter == null;
}

/** One row, no row, or several rows sharing any of the query keys. */
export function matchStagedByFamilyKeys<T extends StagedFamilyIdentity>(
  queryKeys: readonly string[],
  candidates: readonly T[],
): FamilyMatch<T> {
  const keys = new Set(queryKeys.filter((key) => key.length > 0));
  if (keys.size === 0) return { kind: "none" };
  const matches = candidates.filter((row) =>
    familyKeysForStagedModel(row).some((key) => keys.has(key)),
  );
  if (matches.length === 0) return { kind: "none" };
  if (matches.length === 1) return { kind: "one", match: matches[0]! };
  return { kind: "several", matches };
}

export function stagedOpenRouterId(model: StagedFamilyIdentity, providerSlug: string): string {
  const canonical = model.openRouter?.canonicalSlug?.trim();
  if (canonical?.includes("/")) return canonical;
  return `${providerSlug}/${model.identifier}`;
}

export function directSourceAlias(
  connectionSlug: string,
  nativeId: string,
  fetchedAt: Date,
): DirectSourceAlias {
  return {
    connectionSlug,
    nativeId: nativeId.trim(),
    fetchedAt,
  };
}

/** Keep the previous inference id addressable after OpenRouter becomes canonical. */
export function inferenceAliasesAfterRepoint(
  existing: readonly string[] | undefined,
  oldInferenceId: string,
  newInferenceId: string,
): string[] {
  const next = new Set(
    (existing ?? []).filter((id) => id.trim().length > 0 && id !== newInferenceId),
  );
  if (oldInferenceId && oldInferenceId !== newInferenceId) next.add(oldInferenceId);
  return [...next];
}

function aliasesOf(doc: InferenceModelDocument): string[] {
  const raw = (doc as { aliases?: unknown }).aliases;
  if (!Array.isArray(raw)) return [];
  return raw.filter((id): id is string => typeof id === "string");
}

const INFERENCE_ID_FIELDS = [
  "slug",
  "model_id",
  "modelId",
  "openrouter_id",
  "openrouterId",
  "canonical_slug",
  "canonicalSlug",
] as const;

export async function repointPromotedInference(
  db: Db,
  oldInferenceId: string,
  newInferenceId: string,
  fields: {
    modelSlug: string;
    catalogIdentifier: string;
    providerSlug: string;
    stagedModelId: string;
  },
): Promise<"repointed" | "aliased-existing" | "missing"> {
  if (!oldInferenceId || oldInferenceId === newInferenceId) return "missing";
  const repo = new InferenceModelRepository(db);
  const oldDoc = await repo.findOneByOpenRouterId(oldInferenceId);
  const newDoc = await repo.findOneByOpenRouterId(newInferenceId);

  if (newDoc && (!oldDoc || !newDoc._id.equals(oldDoc._id))) {
    await repo.updateInferenceModelById(newDoc._id, {
      aliases: inferenceAliasesAfterRepoint(aliasesOf(newDoc), oldInferenceId, newInferenceId),
    });
    return "aliased-existing";
  }
  if (!oldDoc) return "missing";

  const record = oldDoc as Record<string, unknown>;
  const patch: Record<string, unknown> = {
    id: newInferenceId,
    modelSlug: fields.modelSlug,
    catalogIdentifier: fields.catalogIdentifier,
    providerSlug: fields.providerSlug,
    stagedModelId: fields.stagedModelId,
    aliases: inferenceAliasesAfterRepoint(aliasesOf(oldDoc), oldInferenceId, newInferenceId),
  };
  for (const field of INFERENCE_ID_FIELDS) {
    if (record[field] === oldInferenceId) patch[field] = newInferenceId;
  }
  await repo.updateInferenceModelById(oldDoc._id, patch);
  return "repointed";
}

/** Direct-only rows OpenRouter may take over. Curated or deprecated rows stay put. */
export function absorbableDirectOnlyRows<T extends ModelDocument>(rows: readonly T[]): T[] {
  return rows.filter(
    (row) =>
      isDirectOnlyStagedRow(row) &&
      row.status !== "deprecated" &&
      row.dataQuality !== "complete",
  );
}
