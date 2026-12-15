import type {
  ModelDocument,
  ProviderDocument,
} from "./model-registry.schema";

export interface InferenceFieldDiff {
  path: string;
  existing: unknown;
  proposed: unknown;
}

const IMMUTABLE_INFERENCE_KEYS = new Set(["_id", "createdAt"]);

function stableJson(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function deepEqual(a: unknown, b: unknown): boolean {
  return stableJson(a) === stableJson(b);
}

/** Resolve OpenRouter-style provider prefix from provider metadata. */
export function resolveOpenRouterProviderSlug(provider: ProviderDocument): string {
  const keys = provider.sourceKeys;
  if (keys) {
    const fromKeys =
      keys.openrouter ?? keys.openRouter ?? keys.OpenRouter ?? keys.open_router;
    if (typeof fromKeys === "string" && fromKeys.trim()) return fromKeys.trim();
  }
  return provider.slug;
}

/** Build the canonical inference catalog id for a staged model. */
export function resolveInferenceId(
  staged: ModelDocument,
  provider: ProviderDocument,
): string {
  const aaSlug = staged.artificialAnalysis?.modelSlug?.trim();
  if (aaSlug?.includes("/")) return aaSlug;

  const providerPrefix = resolveOpenRouterProviderSlug(provider);
  const modelTail =
    aaSlug ?? staged.modelSlug?.trim() ?? staged.identifier.trim();
  return `${providerPrefix}/${modelTail}`;
}

/** Map a staged model into an inference catalog document shape. */
export function buildInferencePayloadFromStaged(
  staged: ModelDocument,
  provider: ProviderDocument,
  inferenceId: string,
): Record<string, unknown> {
  return {
    id: inferenceId,
    name: staged.displayName,
    description: staged.description,
    context_length: staged.contextWindow,
    pricing: { ...staged.pricing },
    leaderboardScores: staged.leaderboardScores,
    compliance: staged.compliance,
    status: staged.status,
    dataQuality: staged.dataQuality,
    capabilities: staged.capabilities,
    deploymentOptions: staged.deploymentOptions,
    modelCategory: staged.modelCategory,
    pricingByModality: staged.pricingByModality ?? undefined,
    latency: staged.latency ?? undefined,
    openRouter: staged.openRouter ?? undefined,
    releasedAt: staged.releasedAt,
    deprecatedAt: staged.deprecatedAt,
    providerSlug: resolveOpenRouterProviderSlug(provider),
    modelSlug: inferenceId.includes("/")
      ? inferenceId.slice(inferenceId.indexOf("/") + 1)
      : staged.identifier,
    stagedModelId: staged._id.toString(),
    catalogProviderId: provider._id.toString(),
    catalogProviderSlug: provider.slug,
    catalogIdentifier: staged.identifier,
  };
}

/** Compare proposed inference fields against an existing inference document. */
export function diffInferenceDocuments(
  existing: Record<string, unknown>,
  proposed: Record<string, unknown>,
): InferenceFieldDiff[] {
  const changes: InferenceFieldDiff[] = [];
  const keys = new Set([...Object.keys(existing), ...Object.keys(proposed)]);

  for (const key of keys) {
    if (IMMUTABLE_INFERENCE_KEYS.has(key)) continue;
    const existingVal = existing[key];
    const proposedVal = proposed[key];
    if (proposedVal === undefined) continue;
    if (key === "openRouter" && existingVal && proposedVal &&
        typeof existingVal === "object" && typeof proposedVal === "object") {
      const comparable = (value: object) => {
        const { endpointsFetchedAt, ...fields } = value as Record<string, unknown>;
        return fields;
      };
      if (deepEqual(comparable(existingVal), comparable(proposedVal))) continue;
    }
    if (!deepEqual(existingVal, proposedVal)) {
      changes.push({ path: key, existing: existingVal, proposed: proposedVal });
    }
  }

  return changes.sort((a, b) => a.path.localeCompare(b.path));
}

/** Build a Mongo `$set` patch containing only fields that differ. */
export function buildInferenceUpdatePatch(
  existing: Record<string, unknown>,
  proposed: Record<string, unknown>,
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const change of diffInferenceDocuments(existing, proposed)) {
    patch[change.path] = change.proposed;
  }
  return patch;
}
