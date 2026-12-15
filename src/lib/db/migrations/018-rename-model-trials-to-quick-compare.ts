import type { Db } from "mongodb";
import type { Migration } from "../migration-runner.js";
import { QUICK_COMPARES_COLLECTION } from "../../features/quick-compare/workflows/quick-compare/quick-compare.schema.js";

const LEGACY_COLLECTION = "modelTrials";

const PERMISSION_RENAMES: ReadonlyArray<{ from: string; to: string }> = [
  { from: "trial.read", to: "quickCompare.read" },
  { from: "trial.run", to: "quickCompare.run" },
];

/**
 * Rename Model Trials → Quick Compare: collection, feature-flag keys, RBAC keys.
 * Historical audit action strings are left unchanged.
 */
export const migration018RenameModelTrialsToQuickCompare: Migration = {
  name: "rename-model-trials-to-quick-compare",
  version: 18,
  async up(db: Db): Promise<void> {
    const names = new Set((await db.listCollections().toArray()).map((c) => c.name));

    if (names.has(LEGACY_COLLECTION) && !names.has(QUICK_COMPARES_COLLECTION)) {
      await db.collection(LEGACY_COLLECTION).rename(QUICK_COMPARES_COLLECTION);
      console.log(`[018] Renamed collection ${LEGACY_COLLECTION} → ${QUICK_COMPARES_COLLECTION}`);
    } else if (names.has(QUICK_COMPARES_COLLECTION)) {
      console.log(`[018] Collection ${QUICK_COMPARES_COLLECTION} already exists — skip rename`);
    } else {
      await db.createCollection(QUICK_COMPARES_COLLECTION);
      console.log(`[018] Created empty collection ${QUICK_COMPARES_COLLECTION}`);
    }

    const col = db.collection(QUICK_COMPARES_COLLECTION);
    await col.createIndex({ organizationId: 1, projectId: 1, createdAt: -1 });
    await col.createIndex({ organizationId: 1, status: 1, createdAt: -1 });
    console.log("[018] Ensured quickCompares indexes");

    const config = db.collection("systemConfig");
    const flagResult = await config.updateMany(
      { key: "enableModelTrials" },
      { $set: { key: "enableQuickCompare", description: "Feature flag: enableQuickCompare" } },
    );
    console.log(`[018] Rewrote ${flagResult.modifiedCount} systemConfig enableModelTrials keys`);

    const permissions = db.collection("permissions");
    const rolePermissions = db.collection("rolePermissions");

    for (const { from, to } of PERMISSION_RENAMES) {
      const oldPerm = await permissions.findOne({ key: from });
      const newPerm = await permissions.findOne({ key: to });

      if (oldPerm && !newPerm) {
        await permissions.updateOne(
          { _id: oldPerm._id },
          {
            $set: {
              key: to,
              description:
                to === "quickCompare.run"
                  ? "Run Quick Compare against top-ranked models"
                  : "View Quick Compare previews and results",
            },
          },
        );
        console.log(`[018] Renamed permission ${from} → ${to}`);
        continue;
      }

      if (oldPerm && newPerm) {
        const mappings = await rolePermissions.find({ permissionId: oldPerm._id }).toArray();
        for (const mapping of mappings) {
          const exists = await rolePermissions.findOne({
            roleId: mapping.roleId,
            permissionId: newPerm._id,
          });
          if (!exists) {
            await rolePermissions.insertOne({
              roleId: mapping.roleId,
              permissionId: newPerm._id,
            });
          }
          await rolePermissions.deleteOne({ _id: mapping._id });
        }
        await permissions.deleteOne({ _id: oldPerm._id });
        console.log(`[018] Merged permission ${from} into ${to}`);
        continue;
      }

      if (!oldPerm && !newPerm) {
        console.log(`[018] Permission ${from}/${to} not present — seed will create ${to}`);
      }
    }
  },
};
