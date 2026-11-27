import type { Db, ObjectId } from "mongodb";
import { openRouter, synthesisRuntime } from "../../config";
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
import { ExecutionPlaneAdminClient } from "../admin/execution-plane-admin.client";
import { SystemConfigService } from "../system-config/system-config.service";
import { ConfigValidationError } from "../system-config/system-config.schema";
import type { RunModelRunner } from "./run-model";

export const GOLDEN_SYNTHESIS_USE_CASE = "goldenSynthesis";
export const GOLDEN_SYNTHESIS_CONFIG_KEY = "platformModels.goldenSynthesis";

export const PLATFORM_MODEL_USE_CASES = [
  {
    id: GOLDEN_SYNTHESIS_USE_CASE,
    configKey: GOLDEN_SYNTHESIS_CONFIG_KEY,
    label: "Golden synthesis",
    description:
      "Model that generates golden dataset rows from documents or pasted context.",
    envKey: "SYNTHESIS_INFERENCE_ID",
  },
] as const;

export type PlatformModelUseCaseId = (typeof PLATFORM_MODEL_USE_CASES)[number]["id"];

export type PlatformModelSource = "settings" | "environment" | "unset";

export interface ResolvedPlatformModel {
  useCaseId: PlatformModelUseCaseId;
  inferenceId: string | null;
  displayName: string | null;
  providerSlug: string | null;
  source: PlatformModelSource;
  settingsInferenceId: string | null;
  environmentInferenceId: string | null;
}

export interface EligibleInferenceModel {
  inferenceId: string;
  displayName: string;
  providerSlug: string;
}

export interface ExecutionModes {
  synthesisMode: RunModelRunner | null;
  inferenceMode: RunModelRunner | null;
}

interface ModelEligibility {
  openRouter: boolean;
  directSlugs: string[];
}

const SEARCH_LIMIT = 20;

function useCaseById(id: string) {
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

export async function resolvePlatformModel(
  db: Db,
  useCaseId: PlatformModelUseCaseId,
): Promise<ResolvedPlatformModel> {
  const useCase = useCaseById(useCaseId);
  if (!useCase) {
    throw new ConfigValidationError(`Unknown platform model use case "${useCaseId}"`);
  }
  const config = new SystemConfigService(db);
  const stored = asInferenceId(await config.getConfig(useCase.configKey, "global"));
  const fromEnv =
    useCase.id === GOLDEN_SYNTHESIS_USE_CASE ? asInferenceId(synthesisRuntime.inferenceId) : null;
  const inferenceId = stored ?? fromEnv;
  const source: PlatformModelSource = stored ? "settings" : fromEnv ? "environment" : "unset";
  let displayName: string | null = null;
  let providerSlug: string | null = null;
  if (inferenceId) {
    const doc = await findInferenceDocument(db, inferenceId);
    const eligible = doc ? toEligible(doc) : null;
    displayName = eligible?.displayName ?? inferenceId;
    providerSlug = providerSlugOf(inferenceId);
  }
  return {
    useCaseId,
    inferenceId,
    displayName,
    providerSlug,
    source,
    settingsInferenceId: stored,
    environmentInferenceId: fromEnv,
  };
}

export async function searchEligibleModels(
  db: Db,
  search: string,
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
    .limit(80)
    .toArray();
  const rows: EligibleInferenceModel[] = [];
  const seen = new Set<string>();
  for (const doc of docs) {
    const row = toEligible(doc);
    if (!row || seen.has(row.inferenceId) || !modelIsEligible(row.inferenceId, access)) continue;
    seen.add(row.inferenceId);
    rows.push(row);
    if (rows.length >= SEARCH_LIMIT) break;
  }
  return rows;
}

export async function setPlatformModel(
  db: Db,
  useCaseId: string,
  inferenceId: string,
  ctx: { headers: Headers; actorId: ObjectId },
): Promise<ResolvedPlatformModel> {
  const useCase = useCaseById(useCaseId);
  if (!useCase) {
    throw new ConfigValidationError(`Unknown platform model use case "${useCaseId}"`);
  }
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
  if (!eligible || eligible.inferenceId !== id) {
    throw new ConfigValidationError("Unknown inference model");
  }
  const config = new SystemConfigService(db);
  await config.setConfig(
    {
      key: useCase.configKey,
      value: id,
      valueType: "string",
      scope: "global",
      description: `${useCase.label} model`,
    },
    ctx,
  );
  return resolvePlatformModel(db, useCase.id);
}

export async function clearPlatformModel(
  db: Db,
  useCaseId: string,
  ctx: { headers: Headers; actorId: ObjectId },
): Promise<ResolvedPlatformModel> {
  const useCase = useCaseById(useCaseId);
  if (!useCase) {
    throw new ConfigValidationError(`Unknown platform model use case "${useCaseId}"`);
  }
  const config = new SystemConfigService(db);
  await config.deleteConfig(useCase.configKey, "global", undefined, ctx);
  return resolvePlatformModel(db, useCase.id);
}

export async function listPlatformModelUseCases(db: Db): Promise<{
  modes: ExecutionModes;
  canSelect: boolean;
  useCases: Array<
    ResolvedPlatformModel & {
      label: string;
      description: string;
      envKey: string;
    }
  >;
}> {
  const access = await eligibility(db);
  const modes = await readExecutionModes();
  const useCases = await Promise.all(
    PLATFORM_MODEL_USE_CASES.map(async (useCase) => {
      const resolved = await resolvePlatformModel(db, useCase.id);
      return {
        ...resolved,
        label: useCase.label,
        description: useCase.description,
        envKey: useCase.envKey,
      };
    }),
  );
  return {
    modes,
    canSelect: access.openRouter || access.directSlugs.length > 0,
    useCases,
  };
}

export async function readExecutionModes(): Promise<ExecutionModes> {
  try {
    const overview = await new ExecutionPlaneAdminClient().getOverview();
    return {
      synthesisMode: asMode(overview.synthesis_mode),
      inferenceMode: asMode(overview.inference_mode),
    };
  } catch {
    return { synthesisMode: null, inferenceMode: null };
  }
}

function asMode(value: unknown): RunModelRunner | null {
  return value === "mock" || value === "live" ? value : null;
}
