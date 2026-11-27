import type { Db, ObjectId } from "mongodb";
import type { Migration } from "../migration-runner.js";
import { REPORT_SNAPSHOTS_COLLECTION } from "../../modules/report/report.schema.js";
import { PERMISSION_DEFINITIONS, ROLE_DEFINITIONS } from "../../modules/rbac/rbac.schema.js";

export const migration024EnterpriseReports: Migration = {
  name: "enterprise-reports",
  version: 24,
  async up(db: Db): Promise<void> {
    await db.collection(REPORT_SNAPSHOTS_COLLECTION).createIndex(
      { organizationId: 1, generatedAt: -1 },
      { name: "reportSnapshots_org_generated" },
    );
    await db.collection(REPORT_SNAPSHOTS_COLLECTION).createIndex(
      { organizationId: 1, type: 1, generatedAt: -1 },
      { name: "reportSnapshots_org_type_generated" },
    );

    const permissionIds = new Map<string, ObjectId>();
    for (const definition of PERMISSION_DEFINITIONS) {
      const result = await db.collection("permissions").findOneAndUpdate(
        { key: definition.key },
        { $setOnInsert: { key: definition.key, description: definition.description, createdAt: new Date() } },
        { upsert: true, returnDocument: "after" },
      );
      if (result) permissionIds.set(definition.key, result._id);
    }
    for (const definition of ROLE_DEFINITIONS) {
      const role = await db.collection("roles").findOne({ name: definition.name });
      if (!role) continue;
      for (const key of definition.permissions) {
        const permissionId = permissionIds.get(key);
        if (!permissionId) continue;
        await db.collection("rolePermissions").updateOne(
          { roleId: role._id, permissionId },
          { $setOnInsert: { roleId: role._id, permissionId } },
          { upsert: true },
        );
      }
    }
  },
};
