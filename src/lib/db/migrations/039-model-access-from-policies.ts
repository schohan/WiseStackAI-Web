import type { Db, ObjectId } from "mongodb";
import { ORGANIZATIONS_COLLECTION } from "../../modules/organization/organization.schema.js";
import { resolveOpenRouterProviderSlug } from "../../features/model-registry/workflows/catalog/staged-to-inference.js";
import { PROVIDERS_COLLECTION, type ProviderDocument } from "../../features/model-registry/workflows/catalog/model-registry.schema.js";
import type { ModelAccessList } from "../../find/model-access.js";
import type { Migration } from "../migration-runner.js";

interface PolicyLists {
  allowedProviders?: string[];
  deniedProviders?: string[];
}

/**
 * The creator list that blocks what the policies blocked. A model had to pass every active policy:
 * a deny in any policy blocks, and every non-empty allow list must name the creator. Returns null
 * when allow lists exist but share no creator (the policies allowed nothing), which a list can't say.
 */
export function creatorListFromPolicies(
  policies: readonly PolicyLists[],
  toCreatorSlug: (value: string) => string,
): ModelAccessList | null {
  const denied = new Set(policies.flatMap((policy) => policy.deniedProviders ?? []).map(toCreatorSlug));
  const allowLists = policies
    .map((policy) => policy.allowedProviders ?? [])
    .filter((list) => list.length > 0)
    .map((list) => new Set(list.map(toCreatorSlug)));
  if (allowLists.length === 0) return { mode: "deny", ids: [...denied].filter(Boolean).sort() };
  const allowed = [...allowLists[0]].filter((id) => id && !denied.has(id) && allowLists.every((list) => list.has(id)));
  return allowed.length ? { mode: "allow", ids: allowed.sort() } : null;
}

/** Policy values were catalog provider slugs or names; creators are OpenRouter's slug. */
export function creatorSlugResolver(providers: readonly ProviderDocument[]): (value: string) => string {
  const bySlugOrName = new Map<string, string>();
  for (const provider of providers) {
    const creator = resolveOpenRouterProviderSlug(provider).toLowerCase();
    bySlugOrName.set(provider.slug.toLowerCase(), creator);
    bySlugOrName.set(provider.name.toLowerCase(), creator);
  }
  return (value) => {
    const key = value.trim().toLowerCase();
    return bySlugOrName.get(key) ?? key.replace(/[^a-z0-9._:-]+/g, "-").replace(/^-+|-+$/g, "");
  };
}

/**
 * Lists only applied while the policies feature was on for the org. The flag has since been removed
 * from the app, so this reads the stored rows: the org's own, else its plan's, else on (every plan's default).
 */
async function policiesWereEnabled(db: Db, orgId: ObjectId): Promise<boolean> {
  const org = await db.collection<{ _id: ObjectId; plan?: string }>(ORGANIZATIONS_COLLECTION).findOne({ _id: orgId }, { projection: { plan: 1 } });
  if (!org) return false;
  const rows = await db
    .collection<{ scope: string; value: unknown }>("systemConfig")
    .find({
      key: "enableCompliancePolicies",
      $or: [{ scope: "org", scopeId: orgId.toString() }, { scope: "tier", scopeId: org.plan ?? "free" }],
    })
    .toArray();
  const row = rows.find((entry) => entry.scope === "org") ?? rows[0];
  return row ? row.value === true : true;
}

/**
 * Compliance policies no longer hold provider lists: org model access does. Orgs whose active
 * policies applied provider lists get the same creator list (unless they already set one), then
 * the fields are removed from every policy.
 */
export const migration039ModelAccessFromPolicies: Migration = {
  name: "model-access-from-policies",
  version: 39,
  async up(db: Db): Promise<void> {
    const policies = db.collection<PolicyLists & { organizationId: ObjectId; status: string }>("compliancePolicies");
    const withLists = await policies
      .find({ status: "active", $or: [{ "allowedProviders.0": { $exists: true } }, { "deniedProviders.0": { $exists: true } }] })
      .toArray();
    const byOrg = new Map<string, { orgId: ObjectId; policies: PolicyLists[] }>();
    for (const policy of withLists) {
      const key = policy.organizationId.toString();
      const entry = byOrg.get(key) ?? { orgId: policy.organizationId, policies: [] };
      entry.policies.push(policy);
      byOrg.set(key, entry);
    }

    if (byOrg.size > 0) {
      const toCreatorSlug = creatorSlugResolver(await db.collection<ProviderDocument>(PROVIDERS_COLLECTION).find({}).toArray());
      for (const { orgId, policies: orgPolicies } of byOrg.values()) {
        if (!(await policiesWereEnabled(db, orgId))) continue;
        const org = await db
          .collection<{ _id: ObjectId; settings?: { modelAccess?: { creators?: ModelAccessList } } }>(ORGANIZATIONS_COLLECTION)
          .findOne({ _id: orgId }, { projection: { "settings.modelAccess": 1 } });
        if (org?.settings?.modelAccess?.creators?.ids?.length) {
          console.warn(`[migration 039] org ${orgId}: creator list already set, policy provider lists not merged`);
          continue;
        }
        const creators = creatorListFromPolicies(orgPolicies, toCreatorSlug);
        if (!creators) {
          console.warn(`[migration 039] org ${orgId}: policy allow lists share no provider; set model access by hand`);
          continue;
        }
        await db.collection(ORGANIZATIONS_COLLECTION).updateOne(
          { _id: orgId },
          { $set: { "settings.modelAccess.creators": creators, updatedAt: new Date() } },
        );
      }
    }

    await policies.updateMany({}, { $unset: { allowedProviders: "", deniedProviders: "" } });
  },
};
