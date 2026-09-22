import { type Db, ObjectId } from "mongodb";
import {
  MODEL_TRIALS_COLLECTION,
  type ModelTrialDocument,
  type ModelTrialStatus,
} from "./model-trial.schema";

export class ModelTrialRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  private col() {
    return this.db.collection<ModelTrialDocument>(MODEL_TRIALS_COLLECTION);
  }

  async create(
    doc: Omit<ModelTrialDocument, "_id">,
  ): Promise<ModelTrialDocument> {
    const _id = new ObjectId();
    await this.col().insertOne({ ...doc, _id } as ModelTrialDocument);
    const inserted = await this.col().findOne({ _id });
    if (!inserted) throw new Error("Failed to create model trial");
    return inserted;
  }

  async findById(id: ObjectId): Promise<ModelTrialDocument | null> {
    return await this.col().findOne({ _id: id, organizationId: this.orgId });
  }

  async findByPreset(
    presetId: ObjectId,
    status?: ModelTrialStatus,
  ): Promise<ModelTrialDocument[]> {
    return this.col()
      .find({
        organizationId: this.orgId,
        presetId,
        ...(status ? { status } : {}),
      })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async update(
    id: ObjectId,
    patch: Partial<ModelTrialDocument>,
  ): Promise<ModelTrialDocument | null> {
    await this.col().updateOne(
      { _id: id, organizationId: this.orgId },
      { $set: { ...patch, updatedAt: new Date() } },
    );
    return await this.findById(id);
  }

  async setStatus(
    id: ObjectId,
    status: ModelTrialStatus,
    extra?: Partial<ModelTrialDocument>,
  ): Promise<ModelTrialDocument | null> {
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
