import type { Db } from "mongodb";
import { PROVIDERS_COLLECTION } from "../../features/model-registry/workflows/catalog/model-registry.schema.js";
import type { Migration } from "../migration-runner.js";

export const migration002ProviderStatusActiveInactive: Migration = {
  name: "provider-status-active-inactive",
  version: 2,
  async up(db: Db): Promise<void> {
    const result = await db.collection(PROVIDERS_COLLECTION).updateMany(
      { status: "reference" },
      { $set: { status: "active", updatedAt: new Date() } },
    );

    console.log(
      `[002] Converted ${result.modifiedCount} provider status value(s) from reference to active.`,
    );
  },
};
