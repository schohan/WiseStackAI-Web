import type { Db, ObjectId } from "mongodb";
import type { Migration } from "../migration-runner.js";
import { PERMISSION_DEFINITIONS, ROLE_DEFINITIONS } from "../../modules/rbac/rbac.schema.js";
import { ensurePromptTemplateIndexes } from "../../modules/prompts/prompt.repository.js";

export const migration025PromptTemplates: Migration = {
  name: "prompt-templates",
  version: 25,
  async up(db: Db): Promise<void> {
    const permissionIds = new Map<string, ObjectId>();
    for (const definition of PERMISSION_DEFINITIONS) {
      const result = await db.collection("permissions").findOneAndUpdate(
        { key: definition.key },
        {
          $setOnInsert: {
            key: definition.key,
            description: definition.description,
            createdAt: new Date(),
          },
        },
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

    await ensurePromptTemplateIndexes(db);
  },
};
