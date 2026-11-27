import { type Db, ObjectId } from "mongodb";
import {
  SYSTEM_CONFIG_COLLECTION,
  type SystemConfigDocument,
  type ConfigScope,
  type ConfigValueType,
} from "./system-config.schema";

export class SystemConfigRepository {
  constructor(private db: Db) {}

  async findAll(scope?: ConfigScope): Promise<SystemConfigDocument[]> {
    const filter: Record<string, unknown> = {};
    if (scope) {
      filter.scope = scope;
    }

    return this.db
      .collection<SystemConfigDocument>(SYSTEM_CONFIG_COLLECTION)
      .find(filter)
      .sort({ key: 1 })
      .toArray();
  }

  async findByKey(
    key: string,
    scope?: ConfigScope,
    scopeId?: string,
  ): Promise<SystemConfigDocument | null> {
    const filter: Record<string, unknown> = { key };
    if (scope) {
      filter.scope = scope;
    }
    if (scopeId !== undefined) {
      filter.scopeId = scopeId;
    }

    return this.db
      .collection<SystemConfigDocument>(SYSTEM_CONFIG_COLLECTION)
      .findOne(filter);
  }

  async findAllByKey(key: string): Promise<SystemConfigDocument[]> {
    return this.db
      .collection<SystemConfigDocument>(SYSTEM_CONFIG_COLLECTION)
      .find({ key })
      .toArray();
  }

  async upsert(
    key: string,
    value: unknown,
    valueType: ConfigValueType,
    scope: ConfigScope,
    updatedBy: ObjectId,
    scopeId?: string,
    description?: string,
  ): Promise<{ before: SystemConfigDocument | null; after: SystemConfigDocument }> {
    const filter: Record<string, unknown> = { key, scope };
    if (scopeId !== undefined) {
      filter.scopeId = scopeId;
    }

    const before = await this.db
      .collection<SystemConfigDocument>(SYSTEM_CONFIG_COLLECTION)
      .findOne(filter);

    const now = new Date();
    const setFields: Record<string, unknown> = {
      key,
      value,
      valueType,
      scope,
      updatedBy,
      updatedAt: now,
    };
    if (scopeId !== undefined) {
      setFields.scopeId = scopeId;
    }
    if (description !== undefined) {
      setFields.description = description;
    }

    const result = await this.db
      .collection<SystemConfigDocument>(SYSTEM_CONFIG_COLLECTION)
      .findOneAndUpdate(
        filter,
        { $set: setFields },
        { upsert: true, returnDocument: "after" },
      );

    return { before, after: result! };
  }

  async getFeatureFlags(
    plan: string,
  ): Promise<SystemConfigDocument[]> {
    return this.db
      .collection<SystemConfigDocument>(SYSTEM_CONFIG_COLLECTION)
      .find({
        scope: "tier",
        scopeId: plan,
        key: { $regex: /^enable/ },
      })
      .toArray();
  }

  async delete(
    key: string,
    scope: ConfigScope,
    scopeId?: string,
  ): Promise<SystemConfigDocument | null> {
    const filter: Record<string, unknown> = { key, scope };
    if (scopeId !== undefined) {
      filter.scopeId = scopeId;
    }

    return this.db
      .collection<SystemConfigDocument>(SYSTEM_CONFIG_COLLECTION)
      .findOneAndDelete(filter);
  }
}
