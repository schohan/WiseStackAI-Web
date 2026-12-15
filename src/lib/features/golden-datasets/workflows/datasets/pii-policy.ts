import type { Db, ObjectId } from "mongodb";
import { ORGANIZATIONS_COLLECTION } from "../../../../modules/organization/organization.schema";

/**
 * Org policy for personal data in test data, stored at `organizations.settings.governance.pii`.
 * When `requireCleanScan` is on, benchmarks refuse datasets with open findings (before any
 * credits are charged) and synthesis refuses pasted contexts that hold personal data.
 */
export interface PiiPolicy {
  requireCleanScan: boolean;
}

export const DEFAULT_PII_POLICY: PiiPolicy = { requireCleanScan: false };

export async function getPiiPolicy(db: Db, orgId: ObjectId): Promise<PiiPolicy> {
  const org = await db
    .collection<{ _id: ObjectId; settings?: { governance?: { pii?: Partial<PiiPolicy> } } }>(ORGANIZATIONS_COLLECTION)
    .findOne({ _id: orgId }, { projection: { "settings.governance.pii": 1 } });
  return { requireCleanScan: org?.settings?.governance?.pii?.requireCleanScan === true };
}

export async function savePiiPolicy(db: Db, orgId: ObjectId, policy: PiiPolicy): Promise<void> {
  await db
    .collection(ORGANIZATIONS_COLLECTION)
    .updateOne({ _id: orgId }, { $set: { "settings.governance.pii": policy, updatedAt: new Date() } });
}
