import { type Db, ObjectId } from "mongodb";
import {
  MODEL_MATCHERS_COLLECTION,
  type ModelMatcherDocument,
  type ModelMatcherStatus,
} from "./model-matcher.schema";

export class ModelMatcherRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  private col() {
    return this.db.collection<ModelMatcherDocument>(MODEL_MATCHERS_COLLECTION);
  }

  async create(
    doc: Omit<ModelMatcherDocument, "_id">,
  ): Promise<ModelMatcherDocument> {
    const _id = new ObjectId();
    await this.col().insertOne({ ...doc, _id } as ModelMatcherDocument);
    const inserted = await this.col().findOne({ _id });
    if (!inserted) throw new Error("Failed to create model trial");
    return inserted;
  }

  async findById(id: ObjectId): Promise<ModelMatcherDocument | null> {
    return await this.col().findOne({ _id: id, organizationId: this.orgId });
  }

  async findByPreset(
    presetId: ObjectId,
    options?: { status?: ModelMatcherStatus; archived?: boolean },
  ): Promise<ModelMatcherDocument[]> {
    const archived = options?.archived === true;
    return this.col()
      .find({
        organizationId: this.orgId,
        presetId,
        ...(options?.status ? { status: options.status } : {}),
        ...(archived
          ? { archivedAt: { $type: "date" } }
          : { archivedAt: { $exists: false } }),
      })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async setArchived(
    id: ObjectId,
    archived: boolean,
  ): Promise<ModelMatcherDocument | null> {
    await this.col().updateOne(
      { _id: id, organizationId: this.orgId },
      archived
        ? { $set: { archivedAt: new Date(), updatedAt: new Date() } }
        : { $set: { updatedAt: new Date() }, $unset: { archivedAt: "" } },
    );
    return this.findById(id);
  }

  async deleteById(id: ObjectId): Promise<boolean> {
    const result = await this.col().deleteOne({
      _id: id,
      organizationId: this.orgId,
    });
    return result.deletedCount === 1;
  }

  async update(
    id: ObjectId,
    patch: Partial<ModelMatcherDocument>,
  ): Promise<ModelMatcherDocument | null> {
    await this.col().updateOne(
      { _id: id, organizationId: this.orgId },
      { $set: { ...patch, updatedAt: new Date() } },
    );
    return await this.findById(id);
  }

  async setStatus(
    id: ObjectId,
    status: ModelMatcherStatus,
    extra?: Partial<ModelMatcherDocument>,
  ): Promise<ModelMatcherDocument | null> {
    const terminal = status === "completed" || status === "failed" || status === "cancelled";
    await this.col().updateOne(
      { _id: id, organizationId: this.orgId },
      {
        $set: {
          status,
          ...extra,
          updatedAt: new Date(),
          ...(terminal && extra?.completedAt === undefined
            ? { completedAt: new Date() }
            : {}),
        },
      },
    );
    return await this.findById(id);
  }
}
