import { type Db, ObjectId } from "mongodb";
import {
  API_KEYS_COLLECTION,
  type ApiKeyDocument,
  type CreateApiKeyInput,
  type ApiKeyScope,
} from "./api-key.schema";

export class ApiKeyRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  async findByOrg(): Promise<Omit<ApiKeyDocument, "hashedKey">[]> {
    return this.db
      .collection<ApiKeyDocument>(API_KEYS_COLLECTION)
      .find(
        { organizationId: this.orgId },
        { projection: { hashedKey: 0 } },
      )
      .sort({ createdAt: -1 })
      .toArray() as Promise<Omit<ApiKeyDocument, "hashedKey">[]>;
  }

  async findById(id: ObjectId): Promise<ApiKeyDocument | null> {
    return this.db
      .collection<ApiKeyDocument>(API_KEYS_COLLECTION)
      .findOne({ _id: id, organizationId: this.orgId });
  }

  async findByIdWithoutHash(
    id: ObjectId,
  ): Promise<Omit<ApiKeyDocument, "hashedKey"> | null> {
    return this.db
      .collection<ApiKeyDocument>(API_KEYS_COLLECTION)
      .findOne(
        { _id: id, organizationId: this.orgId },
        { projection: { hashedKey: 0 } },
      ) as Promise<Omit<ApiKeyDocument, "hashedKey"> | null>;
  }

  /**
   * Global query — not scoped to orgId. Used for authentication lookups
   * where the caller only has the raw key (and thus the hash).
   */
  async findByHashedKey(hashedKey: string): Promise<ApiKeyDocument | null> {
    return this.db
      .collection<ApiKeyDocument>(API_KEYS_COLLECTION)
      .findOne({ hashedKey });
  }

  async create(
    input: CreateApiKeyInput,
    prefix: string,
    hashedKey: string,
    createdBy: ObjectId,
  ): Promise<ApiKeyDocument> {
    const now = new Date();

    const doc: Omit<ApiKeyDocument, "_id"> = {
      organizationId: this.orgId,
      prefix,
      hashedKey,
      label: input.label,
      scope: input.scope,
      permissions: input.permissions,
      createdBy,
      status: "active",
      createdAt: now,
    };

    if (input.expiresAt) {
      doc.expiresAt = input.expiresAt;
    }

    const result = await this.db
      .collection(API_KEYS_COLLECTION)
      .insertOne(doc);

    return { _id: result.insertedId, ...doc } as ApiKeyDocument;
  }

  async revoke(id: ObjectId, revokedBy: ObjectId): Promise<ApiKeyDocument | null> {
    return this.db
      .collection<ApiKeyDocument>(API_KEYS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        {
          $set: {
            status: "revoked" as const,
            revokedBy,
            revokedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );
  }

  async updateLastUsed(id: ObjectId): Promise<void> {
    await this.db
      .collection(API_KEYS_COLLECTION)
      .updateOne({ _id: id }, { $set: { lastUsedAt: new Date() } });
  }
}

/**
 * Standalone repository for API key authentication lookups.
 * Not scoped to any org — used by auth middleware.
 */
export class ApiKeyAuthRepository {
  constructor(private db: Db) {}

  async findByHashedKey(hashedKey: string): Promise<ApiKeyDocument | null> {
    return this.db
      .collection<ApiKeyDocument>(API_KEYS_COLLECTION)
      .findOne({ hashedKey });
  }

  async updateLastUsed(id: ObjectId): Promise<void> {
    await this.db
      .collection(API_KEYS_COLLECTION)
      .updateOne({ _id: id }, { $set: { lastUsedAt: new Date() } });
  }
}
