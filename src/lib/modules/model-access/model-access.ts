import type { Db, ObjectId } from "mongodb";
import { InferenceRegistryService } from "../../features/model-registry/workflows/catalog/inference-registry.service";
import type { RegistryInferenceListRow } from "../../features/model-registry/workflows/catalog/inference-model.schema";
import {
  allowedHosts,
  hasModelAccessRules,
  modelAccessGap,
  pricedHost,
  type ModelHost,
  readModelAccess,
  EMPTY_MODEL_ACCESS,
  type ModelAccess,
} from "../../find/model-access";
import { ORGANIZATIONS_COLLECTION } from "../organization/organization.schema";

/** Org model access (filter layer 1), stored at `organizations.settings.modelAccess`. */
export async function getModelAccess(db: Db, orgId: ObjectId): Promise<ModelAccess> {
  const org = await db
    .collection<{ _id: ObjectId; settings?: { modelAccess?: unknown } }>(ORGANIZATIONS_COLLECTION)
    .findOne({ _id: orgId }, { projection: { "settings.modelAccess": 1 } });
  return readModelAccess(org?.settings?.modelAccess) ?? EMPTY_MODEL_ACCESS;
}

export async function saveModelAccess(db: Db, orgId: ObjectId, access: ModelAccess): Promise<void> {
  await db
    .collection(ORGANIZATIONS_COLLECTION)
    .updateOne({ _id: orgId }, { $set: { "settings.modelAccess": access, updatedAt: new Date() } });
}

/** A run asked for models the org's creator or hosting provider list does not allow. */
export class ModelsOutsideOrgAccessError extends Error {
  constructor(public readonly models: Array<{ name: string; list: "creator" | "host" }>) {
    super(
      `${models
        .map((model) => `${model.name} (${model.list === "creator" ? "creator not allowed" : "no allowed hosting provider"})`)
        .join("; ")} ${models.length === 1 ? "isn't" : "aren't"} allowed by your organization's model access settings.`,
    );
    this.name = "ModelsOutsideOrgAccessError";
  }
}

/** Matches the pickers' cap: one page is the full active registry. */
const ACTIVE_ROW_LIMIT = 15_000;

export async function loadActiveRegistryRows(db: Db): Promise<RegistryInferenceListRow[]> {
  const { models } = await new InferenceRegistryService(db).browseInferenceRegistry({
    status: "active",
    limit: ACTIVE_ROW_LIMIT,
  });
  return models;
}

export type ModelRef = { by: "inferenceId" | "catalogModelId"; ids: string[] };

/** The registry rows for the given ids, keyed by id. Ids with no active row are left out. */
export function rowsById(rows: readonly RegistryInferenceListRow[], ref: ModelRef): Map<string, RegistryInferenceListRow> {
  const byId = new Map<string, RegistryInferenceListRow>();
  for (const row of rows) {
    const key = ref.by === "inferenceId" ? row.inferenceId : row.catalogModelId;
    if (key && !byId.has(key)) byId.set(key, row);
  }
  return byId;
}

/**
 * Server check for filter layer 1, with the same rows and rule as the pickers. Models with no
 * registry row are left to the caller's own existence check. Does nothing when the org sets no lists.
 */
export async function assertModelsMeetOrgAccess(db: Db, orgId: ObjectId, ref: ModelRef): Promise<void> {
  const failing = await modelsOutsideOrgAccess(db, orgId, ref);
  if (failing.length > 0) throw new ModelsOutsideOrgAccessError(failing);
}

/** The given models the org's lists exclude, with the list that excludes each. */
export async function modelsOutsideOrgAccess(
  db: Db,
  orgId: ObjectId,
  ref: ModelRef,
): Promise<Array<{ id: string; name: string; list: "creator" | "host" }>> {
  const ids = ref.ids.filter(Boolean);
  if (ids.length === 0) return [];
  const access = await getModelAccess(db, orgId);
  if (!hasModelAccessRules(access)) return [];
  const byId = rowsById(await loadActiveRegistryRows(db), ref);
  return ids.flatMap((id) => {
    const row = byId.get(id);
    if (!row) return [];
    const list = modelAccessGap(row, access);
    return list ? [{ id, name: row.name, list }] : [];
  });
}

export interface ModelAccessOption {
  id: string;
  name: string;
  /** Active models made (creators) or served (hosts) by this one. */
  models: number;
}

/** Creators and hosts for the settings page, from the active registry, by model count. */
export function modelAccessOptions(rows: readonly RegistryInferenceListRow[]): {
  creators: ModelAccessOption[];
  hosts: ModelAccessOption[];
  withoutHostData: number;
} {
  const creators = new Map<string, ModelAccessOption>();
  const hosts = new Map<string, ModelAccessOption>();
  let withoutHostData = 0;
  for (const row of rows) {
    const creator = creators.get(row.creatorSlug) ?? { id: row.creatorSlug, name: row.providerLabel, models: 0 };
    creator.models += 1;
    creators.set(row.creatorSlug, creator);
    if (!row.hosts?.length) withoutHostData += 1;
    for (const host of row.hosts ?? []) {
      const entry = hosts.get(host.id) ?? { id: host.id, name: host.name, models: 0 };
      entry.models += 1;
      hosts.set(host.id, entry);
    }
  }
  const byCount = (a: ModelAccessOption, b: ModelAccessOption) => b.models - a.models || a.name.localeCompare(b.name);
  return { creators: [...creators.values()].sort(byCount), hosts: [...hosts.values()].sort(byCount), withoutHostData };
}

/** Catalog models the org's lists allow, in their original order. For suggestions, not refusals. */
export async function filterByOrgAccess<T extends { _id: ObjectId }>(db: Db, orgId: ObjectId, models: T[]): Promise<T[]> {
  const outside = new Set(
    (await modelsOutsideOrgAccess(db, orgId, { by: "catalogModelId", ids: models.map((model) => model._id.toString()) }))
      .map((model) => model.id),
  );
  return outside.size ? models.filter((model) => !outside.has(model._id.toString())) : models;
}

export interface HostRouting {
  /** OpenRouter slugs the requests may go to. Never empty. */
  hosts: string[];
  /** The cheapest allowed host, whose price the run is projected at. */
  priced: ModelHost | null;
}

/**
 * Where each model's requests may go under the org's hosting provider list, keyed by the ref's ids.
 * Empty when the org sets no hosting list. Called at dispatch, so a list changed after the run was
 * accepted still applies: a model left with no allowed host is refused, never sent unpinned.
 */
export async function hostRoutingFor(db: Db, orgId: ObjectId, ref: ModelRef): Promise<Map<string, HostRouting>> {
  const routing = new Map<string, HostRouting>();
  const ids = ref.ids.filter(Boolean);
  const access = await getModelAccess(db, orgId);
  if (ids.length === 0 || access.hosts.ids.length === 0) return routing;
  const byId = rowsById(await loadActiveRegistryRows(db), ref);
  const failing: Array<{ name: string; list: "host" }> = [];
  for (const id of ids) {
    const row = byId.get(id);
    const hosts = row ? allowedHosts(row, access) ?? [] : [];
    if (hosts.length === 0) {
      failing.push({ name: row?.name ?? id, list: "host" });
      continue;
    }
    routing.set(id, { hosts: hosts.map((host) => host.id), priced: pricedHost(row!, access) });
  }
  if (failing.length > 0) throw new ModelsOutsideOrgAccessError(failing);
  return routing;
}

/**
 * The price each model is projected at under the org's hosting list: its cheapest allowed host.
 * Models with no allowed host, or no registry row, are left out (they keep their own price).
 */
export async function hostPricesFor(db: Db, orgId: ObjectId, ref: ModelRef): Promise<Map<string, ModelHost>> {
  const prices = new Map<string, ModelHost>();
  const access = await getModelAccess(db, orgId);
  if (ref.ids.length === 0 || access.hosts.ids.length === 0) return prices;
  const byId = rowsById(await loadActiveRegistryRows(db), ref);
  for (const id of ref.ids) {
    const row = byId.get(id);
    const host = row ? pricedHost(row, access) : null;
    if (host) prices.set(id, host);
  }
  return prices;
}
