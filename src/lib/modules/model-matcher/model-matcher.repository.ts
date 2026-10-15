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

  /**
   * Replace a finished match with a new queued run.
   * Returns null when the match is no longer in a terminal status.
   */
  async resetForRerun(
    id: ObjectId,
    patch: {
      prompt: string;
      promptTemplateEdited?: boolean;
      creditsEstimated: number;
      creditsCharged: number;
      executionJobId: string;
      totalModels: number;
    },
  ): Promise<ModelMatcherDocument | null> {
    return this.col().findOneAndUpdate(
      {
        _id: id,
        organizationId: this.orgId,
        status: { $in: ["completed", "failed", "cancelled"] },
      },
      {
        $set: {
          prompt: patch.prompt,
          ...(patch.promptTemplateEdited != null
            ? { promptTemplateEdited: patch.promptTemplateEdited }
            : {}),
          status: "queued",
          outputs: [],
          judgments: [],
          progress: { completed: 0, total: patch.totalModels },
          creditsEstimated: patch.creditsEstimated,
          creditsCharged: patch.creditsCharged,
          executionJobId: patch.executionJobId,
          updatedAt: new Date(),
        },
        $unset: {
          errorMessage: "",
          completedAt: "",
          startedAt: "",
          winnerInferenceId: "",
          winnerModelId: "",
          archivedAt: "",
        },
      },
      { returnDocument: "after" },
    );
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
