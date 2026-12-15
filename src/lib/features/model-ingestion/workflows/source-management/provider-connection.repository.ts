import { type Db, ObjectId } from "mongodb";
import {
  PROVIDER_CONNECTIONS_COLLECTION,
  type ProviderConnectionAdapter,
  type ProviderConnectionDocument,
} from "./provider-connection.schema";

export class ProviderConnectionRepository {
  constructor(private db: Db) {}

  private col() {
    return this.db.collection<ProviderConnectionDocument>(PROVIDER_CONNECTIONS_COLLECTION);
  }

  async insert(
    doc: Omit<ProviderConnectionDocument, "_id">,
  ): Promise<ProviderConnectionDocument> {
    const result = await this.col().insertOne(doc as ProviderConnectionDocument);
    return { _id: result.insertedId, ...doc };
  }

  async findById(id: ObjectId): Promise<ProviderConnectionDocument | null> {
    return this.col().findOne({ _id: id });
  }

  async findBySlug(slug: string): Promise<ProviderConnectionDocument | null> {
    return this.col().findOne({ slug });
  }

  async list(): Promise<ProviderConnectionDocument[]> {
    return this.col().find({}).sort({ name: 1 }).toArray();
  }

  async listActive(): Promise<ProviderConnectionDocument[]> {
    return this.col().find({ status: "active" }).sort({ name: 1 }).toArray();
  }

  async update(
    id: ObjectId,
    set: Partial<Omit<ProviderConnectionDocument, "_id" | "createdAt">>,
    expectedUpdatedAt?: Date,
  ): Promise<ProviderConnectionDocument | null> {
    const updatedAt = new Date(Math.max(Date.now(), (expectedUpdatedAt?.getTime() ?? 0) + 1));
    return this.col().findOneAndUpdate(
      { _id: id, ...(expectedUpdatedAt ? { updatedAt: expectedUpdatedAt } : {}) },
      { $set: { ...set, updatedAt } },
      { returnDocument: "after" },
    );
  }

  async delete(id: ObjectId): Promise<boolean> {
    const result = await this.col().deleteOne({ _id: id });
    return result.deletedCount === 1;
  }

  /** Active direct connection for a catalog provider slug. */
  async findActiveDirectByCatalogSlug(
    catalogProviderSlug: string,
  ): Promise<ProviderConnectionDocument | null> {
    return this.col().findOne(
      {
        status: "active",
        catalogProviderSlug,
        adapter: { $in: ["openai-compatible", "anthropic"] },
      },
      { sort: { updatedAt: -1 } },
    );
  }

  async findActiveByAdapter(
    adapter: ProviderConnectionAdapter,
  ): Promise<ProviderConnectionDocument | null> {
    return this.col().findOne(
      { status: "active", adapter },
      { sort: { updatedAt: -1 } },
    );
  }

  async markRefreshed(id: ObjectId, jobId: ObjectId, at: Date): Promise<void> {
    await this.col().updateOne(
      { _id: id },
      { $set: { lastRefreshJobId: jobId, lastRefreshAt: at, updatedAt: at } },
    );
  }
}
