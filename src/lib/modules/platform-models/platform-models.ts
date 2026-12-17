import { ObjectId, type Db } from "mongodb";
import { inference, openRouter, synthesisRuntime } from "../../config";
import {
  INFERENCE_MODELS_COLLECTION,
  isOpenRouterNonProviderId,
  type InferenceModelDocument,
} from "../../features/model-registry/workflows/catalog/inference-model.schema";
import {
  nameFromInferenceDoc,
  openRouterIdOf,
} from "../../features/model-registry/workflows/catalog/inference-registry.service";
import { ProviderConnectionRepository } from "../../features/model-ingestion/workflows/source-management/provider-connection.repository";
import { SystemConfigService } from "../system-config/system-config.service";
import { ConfigValidationError } from "../system-config/system-config.schema";
import type { RunModelRunner } from "./run-model";
import { modelReadsImages } from "../../model-image-input";
import { modelsOutsideOrgAccess } from "../model-access/model-access";

export const GOLDEN_SYNTHESIS_USE_CASE = "goldenSynthesis";
export const GOLDEN_SYNTHESIS_CONFIG_KEY = "platformModels.goldenSynthesis";
export const IMAGE_SYNTHESIS_USE_CASE = "imageSynthesis";
export const AUDIO_VIDEO_USE_CASE = "audioVideoSynthesis";
export const DRIFT_SIMILARITY_USE_CASE = "driftSimilarity";

/**
 * What a use case's model must do. `embedding` returns vectors; every other use case writes text,
 * and `image` and `audio_video` also read that input.
 */
export type PlatformModelModality = "text" | "image" | "audio_video" | "embedding";

/**
 * One default model per input modality. `configKey` holds the superadmin's choice (global scope) and
 * an org admin's choice (org scope). `defaultKey` holds the default, picked automatically the first
 * time it is needed and shown on the admin page, so a fresh install works with no admin action.
 */
export const PLATFORM_MODEL_USE_CASES = [
  {
    id: GOLDEN_SYNTHESIS_USE_CASE,
    configKey: GOLDEN_SYNTHESIS_CONFIG_KEY,
    defaultKey: "platformModels.defaults.goldenSynthesis",
    modality: "text",
    label: "Text",
    description:
      "Drafts test cases and criteria, and generates datasets from pasted text or documents.",
    envKey: "SYNTHESIS_INFERENCE_ID",
    inUse: true,
  },
  {
    id: IMAGE_SYNTHESIS_USE_CASE,
    configKey: "platformModels.imageSynthesis",
    defaultKey: "platformModels.defaults.imageSynthesis",
    modality: "image",
    label: "Image",
    description: "Pre-fills field extraction cases from document images. Needs a model that reads images.",
    envKey: null,
    inUse: true,
  },
  {
    id: AUDIO_VIDEO_USE_CASE,
    configKey: "platformModels.audioVideoSynthesis",
    defaultKey: "platformModels.defaults.audioVideoSynthesis",
    modality: "audio_video",
    label: "Audio / video",
    description: "For datasets built from audio or video. No feature uses it yet; the choice is kept for when one does.",
    envKey: null,
    inUse: false,
  },
  {
    id: DRIFT_SIMILARITY_USE_CASE,
    configKey: "platformModels.driftSimilarity",
    defaultKey: "platformModels.defaults.driftSimilarity",
    modality: "embedding",
    label: "Similarity",
    description:
      "Embeds a watched model choice's answers, so drift checks can tell when an answer changed. Needs an embedding model. The platform pays for these calls.",
    envKey: null,
    inUse: true,
  },
] as const;

export type PlatformModelUseCaseId = (typeof PLATFORM_MODEL_USE_CASES)[number]["id"];
type PlatformModelUseCase = (typeof PLATFORM_MODEL_USE_CASES)[number];

/**
 * Where the model in effect comes from: an org admin's choice, the superadmin's, the environment,
 * the default, or nothing.
 */
export type PlatformModelSource = "org" | "settings" | "environment" | "default" | "unset";

export interface ResolvedPlatformModel {
  useCaseId: PlatformModelUseCaseId;
  inferenceId: string | null;
  displayName: string | null;
  providerSlug: string | null;
  source: PlatformModelSource;
  orgInferenceId: string | null;
  settingsInferenceId: string | null;
  environmentInferenceId: string | null;
  defaultInferenceId: string | null;
}

export interface EligibleInferenceModel {
  inferenceId: string;
  displayName: string;
  providerSlug: string;
}

/** Every job type (Quick Compare, Quick Prompt, synthesis, benchmarks) follows `INFERENCE_MODE`. */
export interface ExecutionModes {
  inferenceMode: RunModelRunner;
}

interface ModelEligibility {
  openRouter: boolean;
  directSlugs: string[];
}

const SEARCH_LIMIT = 20;

function useCaseById(id: string): PlatformModelUseCase | undefined {
  return PLATFORM_MODEL_USE_CASES.find((item) => item.id === id);
}

function providerSlugOf(inferenceId: string): string {
  const slash = inferenceId.indexOf("/");
  return slash > 0 ? inferenceId.slice(0, slash) : inferenceId;
}

function asInferenceId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function eligibility(db: Db): Promise<ModelEligibility> {
  const connections = await new ProviderConnectionRepository(db).listActive();
  const directSlugs = connections
    .filter((connection) => connection.adapter === "openai-compatible" || connection.adapter === "anthropic")
    .map((connection) => connection.catalogProviderSlug?.trim() || "")
    .filter((slug) => slug.length > 0);
  const openRouterConnection = connections.some((connection) => connection.adapter === "openrouter");
  return {
    openRouter: openRouterConnection || Boolean(openRouter.apiKey),
    directSlugs: [...new Set(directSlugs)],
  };
}

export function modelIsEligible(inferenceId: string, access: ModelEligibility): boolean {
  if (!inferenceId || isOpenRouterNonProviderId(inferenceId) || inferenceId.startsWith("__id/")) {
    return false;
  }
  const slug = providerSlugOf(inferenceId);
  if (access.directSlugs.includes(slug)) return true;
  return access.openRouter && inferenceId.includes("/");
}

async function findInferenceDocument(
  db: Db,
  inferenceId: string,
): Promise<InferenceModelDocument | null> {
  const doc = await db.collection<InferenceModelDocument>(INFERENCE_MODELS_COLLECTION).findOne({
    $or: [
      { id: inferenceId },
      { slug: inferenceId },
      { canonicalSlug: inferenceId },
      { canonical_slug: inferenceId },
    ],
  });
  return doc;
}

function toEligible(doc: InferenceModelDocument): EligibleInferenceModel | null {
  const inferenceId = openRouterIdOf(doc);
  if (!inferenceId || isOpenRouterNonProviderId(inferenceId) || inferenceId.startsWith("__id/")) {
    return null;
  }
  const name = nameFromInferenceDoc(doc).trim();
  return {
    inferenceId,
    displayName: name && name !== "Unknown model" ? name : inferenceId,
    providerSlug: providerSlugOf(inferenceId),
  };
}

/** Lower-cased capability labels and input modalities of a registry document. */
function modelFacts(doc: InferenceModelDocument): { capabilities: string[]; inputModalities: string[] } {
  const lower = (value: unknown) =>
    Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").map((item) => item.trim().toLowerCase()) : [];
  return { capabilities: lower(doc.capabilities), inputModalities: lower(doc.inputModalities) };
}

/**
 * Whether a model can serve a modality. Every use case writes text. `strict` (automatic picks)
 * needs the registry to say so; otherwise a text model with no capability data is accepted, since
 * older catalog rows carry none.
 */
export function modelServesModality(doc: InferenceModelDocument, modality: PlatformModelModality, strict = false): boolean {
  const { capabilities, inputModalities } = modelFacts(doc);
  if (modality === "embedding") return capabilities.includes("embedding") || capabilities.includes("embeddings");
  const known = capabilities.length > 0 || inputModalities.length > 0;
  const writesText = capabilities.includes("text-to-text") || capabilities.includes("chat") || (!strict && !known);
  if (!writesText) return false;
  if (modality === "text") return true;
  if (modality === "image") return modelReadsImages({ capabilities, inputModalities });
  return (
    capabilities.includes("speech-to-text") ||
    capabilities.includes("video understanding") ||
    inputModalities.includes("audio") ||
    inputModalities.includes("video")
  );
}

/** Tried first, in order, when a default is picked. All are cheap and good at following instructions. */
export const PREFERRED_DEFAULT_MODELS: Record<PlatformModelModality, readonly string[]> = {
  text: ["openai/gpt-4o-mini", "openai/gpt-4.1-mini", "google/gemini-2.0-flash-001", "anthropic/claude-3.5-haiku"],
  image: ["openai/gpt-4o-mini", "openai/gpt-4.1-mini", "google/gemini-2.0-flash-001", "anthropic/claude-3.5-haiku"],
  audio_video: ["google/gemini-2.0-flash-001", "openai/gpt-4o-audio-preview"],
  embedding: ["openai/text-embedding-3-small", "openai/text-embedding-ada-002", "google/gemini-embedding-001"],
};

const SYSTEM_ACTOR_ID = new ObjectId("000000000000000000000000");

function priceOf(doc: InferenceModelDocument): number {
  const pricing = doc.pricing as { input1kTokens?: unknown; output1kTokens?: unknown } | undefined;
  const input = typeof pricing?.input1kTokens === "number" ? pricing.input1kTokens : 0;
  const output = typeof pricing?.output1kTokens === "number" ? pricing.output1kTokens : 0;
  return input + output;
}

/**
 * The default for a modality: a preferred model a provider connection can call, else the cheapest
 * paid active model that serves the modality. Free variants are skipped: they are rate limited.
 */
export async function pickDefaultModel(db: Db, modality: PlatformModelModality): Promise<string | null> {
  const access = await eligibility(db);
  if (!access.openRouter && access.directSlugs.length === 0) return null;
  // Preferred models are known chat models, so a row with no capability data still counts; any
  // other model must say it writes text, or an embedding model could be picked.
  const usable = (doc: InferenceModelDocument | null, strict: boolean): doc is InferenceModelDocument => {
    const id = doc ? openRouterIdOf(doc) : null;
    return Boolean(
      doc && id && doc.status !== "inactive" && doc.status !== "deprecated" &&
        modelIsEligible(id, access) && modelServesModality(doc, modality, strict),
    );
  };
  for (const id of PREFERRED_DEFAULT_MODELS[modality]) {
    const doc = await findInferenceDocument(db, id);
    if (usable(doc, false)) return openRouterIdOf(doc);
  }
  const docs = await db
    .collection<InferenceModelDocument>(INFERENCE_MODELS_COLLECTION)
    .find({ status: "active", "pricing.input1kTokens": { $gt: 0 } })
    .sort({ "pricing.input1kTokens": 1 })
    .limit(500)
    .toArray();
  const cheapest = docs
    .filter((doc) => usable(doc, true) && !String(openRouterIdOf(doc)).includes(":free"))
    .sort((a, b) => priceOf(a) - priceOf(b))[0];
  return cheapest ? openRouterIdOf(cheapest) : null;
}

async function storedDefault(db: Db, useCase: PlatformModelUseCase): Promise<string | null> {
  const config = new SystemConfigService(db);
  const stored = asInferenceId(await config.getConfig(useCase.defaultKey, "global"));
  if (stored || !useCase.inUse) return stored;
  const picked = await pickDefaultModel(db, useCase.modality);
  if (!picked) return null;
  await config.setConfig(
    {
      key: useCase.defaultKey,
      value: picked,
      valueType: "string",
      scope: "global",
      description: `Default ${useCase.label} model, picked automatically`,
    },
    { headers: new Headers(), actorId: SYSTEM_ACTOR_ID },
  );
  return picked;
}

/**
 * The model a use case runs with. Order: the org admin's choice (when `orgId` is given), the
 * superadmin's choice, the environment variable, then the default (picked once, then stored).
 */
export async function resolvePlatformModel(
  db: Db,
  useCaseId: PlatformModelUseCaseId,
  orgId?: ObjectId | string | null,
): Promise<ResolvedPlatformModel> {
  const useCase = useCaseById(useCaseId);
  if (!useCase) {
    throw new ConfigValidationError(`Unknown platform model use case "${useCaseId}"`);
  }
  const config = new SystemConfigService(db);
  const fromOrg = orgId ? asInferenceId(await config.getConfig(useCase.configKey, "org", orgId.toString())) : null;
  const stored = asInferenceId(await config.getConfig(useCase.configKey, "global"));
  const fromEnv = useCase.id === GOLDEN_SYNTHESIS_USE_CASE ? asInferenceId(synthesisRuntime.inferenceId) : null;
  const fallback = fromOrg || stored || fromEnv ? asInferenceId(await config.getConfig(useCase.defaultKey, "global")) : await storedDefault(db, useCase);
  const inferenceId = fromOrg ?? stored ?? fromEnv ?? fallback;
  const source: PlatformModelSource = fromOrg
    ? "org"
    : stored
      ? "settings"
      : fromEnv
        ? "environment"
        : fallback
          ? "default"
          : "unset";
  let displayName: string | null = null;
  let providerSlug: string | null = null;
  if (inferenceId) {
    const doc = await findInferenceDocument(db, inferenceId);
    const eligible = doc ? toEligible(doc) : null;
    displayName = eligible?.displayName ?? inferenceId;
    providerSlug = providerSlugOf(inferenceId);
  }
  return {
    useCaseId: useCase.id,
    inferenceId,
    displayName,
    providerSlug,
    source,
    orgInferenceId: fromOrg,
    settingsInferenceId: stored,
    environmentInferenceId: fromEnv,
    defaultInferenceId: fallback,
  };
}

export async function searchEligibleModels(
  db: Db,
  search: string,
  modality: PlatformModelModality = "text",
): Promise<EligibleInferenceModel[]> {
  const query = search.trim();
  if (query.length < 2) return [];
  const access = await eligibility(db);
  if (!access.openRouter && access.directSlugs.length === 0) return [];
  const pattern = escapeRegex(query);
  const docs = await db
    .collection<InferenceModelDocument>(INFERENCE_MODELS_COLLECTION)
    .find({
      $or: [
        { id: { $regex: pattern, $options: "i" } },
        { name: { $regex: pattern, $options: "i" } },
        { displayName: { $regex: pattern, $options: "i" } },
      ],
    })
    .limit(200)
    .toArray();
  const rows: EligibleInferenceModel[] = [];
  const seen = new Set<string>();
  for (const doc of docs) {
    const row = toEligible(doc);
    if (!row || seen.has(row.inferenceId) || !modelIsEligible(row.inferenceId, access)) continue;
    if (!modelServesModality(doc, modality)) continue;
    seen.add(row.inferenceId);
    rows.push(row);
    if (rows.length >= SEARCH_LIMIT) break;
  }
  return rows;
}

/** Checks a chosen model: a provider can call it, it is in the catalog, and it serves the use case. */
async function validatedModel(db: Db, useCase: PlatformModelUseCase, inferenceId: string): Promise<string> {
  const id = inferenceId.trim();
  if (!id) {
    throw new ConfigValidationError("inferenceId is required");
  }
  const access = await eligibility(db);
  if (!modelIsEligible(id, access)) {
    throw new ConfigValidationError("No active provider connection can call this model");
  }
  const doc = await findInferenceDocument(db, id);
  const eligible = doc ? toEligible(doc) : null;
  if (!doc || !eligible || eligible.inferenceId !== id) {
    throw new ConfigValidationError("Unknown inference model");
  }
  if (useCase.modality === "embedding") {
    if (!modelServesModality(doc, "embedding")) {
      throw new ConfigValidationError("This is not an embedding model. Choose one marked Embedding.");
    }
    return id;
  }
  // Every other use case writes test cases, so a model that only transcribes or makes images can't serve one.
  if (!modelServesModality(doc, "text")) {
    throw new ConfigValidationError("This model does not write text, so it can't draft test cases. Choose a chat model.");
  }
  if (!modelServesModality(doc, useCase.modality)) {
    throw new ConfigValidationError(
      useCase.modality === "image"
        ? "This model does not read images. Choose one that does."
        : "This model does not take audio or video. Choose one that does.",
    );
  }
  return id;
}

function requireUseCase(useCaseId: string): PlatformModelUseCase {
  const useCase = useCaseById(useCaseId);
  if (!useCase) {
    throw new ConfigValidationError(`Unknown platform model use case "${useCaseId}"`);
  }
  return useCase;
}

/** Superadmin: the model every org uses unless its admin chose another. */
export async function setPlatformModel(
  db: Db,
  useCaseId: string,
  inferenceId: string,
  ctx: { headers: Headers; actorId: ObjectId },
): Promise<ResolvedPlatformModel> {
  const useCase = requireUseCase(useCaseId);
  const id = await validatedModel(db, useCase, inferenceId);
  await new SystemConfigService(db).setConfig(
    { key: useCase.configKey, value: id, valueType: "string", scope: "global", description: `${useCase.label} model` },
    ctx,
  );
  return resolvePlatformModel(db, useCase.id);
}

/** Superadmin: drop the choice, so the environment variable or the default applies again. */
export async function clearPlatformModel(
  db: Db,
  useCaseId: string,
  ctx: { headers: Headers; actorId: ObjectId },
): Promise<ResolvedPlatformModel> {
  const useCase = requireUseCase(useCaseId);
  await new SystemConfigService(db).deleteConfig(useCase.configKey, "global", undefined, ctx);
  return resolvePlatformModel(db, useCase.id);
}

/** Superadmin: pick the default again, e.g. after adding a provider connection. */
export async function repickDefaultModel(
  db: Db,
  useCaseId: string,
  ctx: { headers: Headers; actorId: ObjectId },
): Promise<ResolvedPlatformModel> {
  const useCase = requireUseCase(useCaseId);
  await new SystemConfigService(db).deleteConfig(useCase.defaultKey, "global", undefined, ctx);
  return resolvePlatformModel(db, useCase.id);
}

/**
 * Org admin: this org's model for a use case, or null to follow the platform's. The model must be
 * one the org's model access lists allow.
 */
export async function setOrgPlatformModel(
  db: Db,
  orgId: ObjectId,
  useCaseId: string,
  inferenceId: string | null,
  ctx: { headers: Headers; actorId: ObjectId },
): Promise<ResolvedPlatformModel> {
  const useCase = requireUseCase(useCaseId);
  const config = new SystemConfigService(db);
  if (inferenceId === null) {
    await config.deleteConfig(useCase.configKey, "org", orgId.toString(), ctx);
    return resolvePlatformModel(db, useCase.id, orgId);
  }
  const id = await validatedModel(db, useCase, inferenceId);
  const outside = await modelsOutsideOrgAccess(db, orgId, { by: "inferenceId", ids: [id] });
  if (outside.length > 0) {
    throw new ConfigValidationError(
      `Your organization's model access ${outside[0]!.list === "creator" ? "model creator" : "hosting provider"} list excludes this model.`,
    );
  }
  await config.setConfig(
    { key: useCase.configKey, value: id, valueType: "string", scope: "org", scopeId: orgId.toString(), description: `${useCase.label} model` },
    ctx,
  );
  return resolvePlatformModel(db, useCase.id, orgId);
}

export interface PlatformModelRow extends ResolvedPlatformModel {
  label: string;
  description: string;
  envKey: string | null;
  modality: PlatformModelModality;
  inUse: boolean;
}

/** Every use case with its model in effect, for the superadmin page or (with `orgId`) one org. */
export async function listPlatformModelUseCases(db: Db, orgId?: ObjectId | null): Promise<{
  modes: ExecutionModes;
  canSelect: boolean;
  useCases: PlatformModelRow[];
}> {
  const access = await eligibility(db);
  const modes: ExecutionModes = { inferenceMode: inference.mode };
  const useCases = await Promise.all(
    PLATFORM_MODEL_USE_CASES.map(async (useCase) => ({
      ...(await resolvePlatformModel(db, useCase.id, orgId)),
      label: useCase.label,
      description: useCase.description,
      envKey: useCase.envKey,
      modality: useCase.modality,
      inUse: useCase.inUse,
    })),
  );
  return {
    modes,
    canSelect: access.openRouter || access.directSlugs.length > 0,
    useCases,
  };
}

