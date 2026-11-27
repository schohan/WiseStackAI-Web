import type { Db } from "mongodb";
import { PROVIDER_CONNECTIONS_COLLECTION } from "../../features/model-ingestion/workflows/source-management/provider-connection.schema.js";
import type { Migration } from "../migration-runner.js";

export const migration026ProviderConnections: Migration = {
  name: "provider-connections",
  version: 26,
  async up(db: Db): Promise<void> {
    const names = (await db.listCollections().toArray()).map((c) => c.name);
    if (!names.includes(PROVIDER_CONNECTIONS_COLLECTION)) {
      await db.createCollection(PROVIDER_CONNECTIONS_COLLECTION);
      console.log(`[026] Created collection ${PROVIDER_CONNECTIONS_COLLECTION}`);
    }

    const col = db.collection(PROVIDER_CONNECTIONS_COLLECTION);
    await col.createIndex({ slug: 1 }, { unique: true });
    await col.createIndex({ adapter: 1, status: 1 });
    await col.createIndex({ catalogProviderSlug: 1, status: 1 });
    console.log("[026] Ensured provider connection indexes");
  },
};
