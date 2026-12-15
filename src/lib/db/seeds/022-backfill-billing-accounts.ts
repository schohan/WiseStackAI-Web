import type { Db } from "mongodb";
import type { Seed } from "./001-rbac.js";
import { BillingRepository } from "../../features/billing/workflows/accounts/billing.repository.js";
import {
  ORGANIZATIONS_COLLECTION,
  normalizeOrganizationPlan,
} from "../../modules/organization/organization.schema.js";

/**
 * Organizations created before billing provisioning (notably the Default org
 * from seed 006) have no billingAccounts row. Plan changes and the billing
 * screen both require that row.
 */
export const seed022BackfillBillingAccounts: Seed = {
  name: "backfill-missing-billing-accounts",
  version: 22,
  async run(db: Db): Promise<void> {
    const orgs = await db
      .collection(ORGANIZATIONS_COLLECTION)
      .find({}, { projection: { plan: 1 } })
      .toArray();

    let created = 0;
    for (const org of orgs) {
      const repo = new BillingRepository(db, org._id);
      const existing = await repo.findByOrg();
      if (existing) continue;

      const plan = normalizeOrganizationPlan(
        typeof org.plan === "string" ? org.plan : "free",
      );
      await repo.create(plan);
      created += 1;
    }

    console.log(`[seed022] Created ${created} missing billing account(s)`);
  },
};
