import { type Db, ObjectId } from "mongodb";
import {
  GOLDEN_SYNTHESIS_JOBS_COLLECTION,
  type GoldenSynthesisJobDocument,
  type SynthesisJobStatus,
} from "./golden-synthesis.schema";

export class GoldenSynthesisJobRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  private col() {
    return this.db.collection<GoldenSynthesisJobDocument>(GOLDEN_SYNTHESIS_JOBS_COLLECTION);
  }

  async create(
    doc: Omit<GoldenSynthesisJobDocument, "_id">,
  ): Promise<GoldenSynthesisJobDocument> {
    const _id = new ObjectId();
    await this.col().insertOne({ ...doc, _id } as GoldenSynthesisJobDocument);
    const inserted = await this.col().findOne({ _id });
    if (!inserted) throw new Error("Failed to create synthesis job");
    return inserted;
  }

  async findById(id: ObjectId): Promise<GoldenSynthesisJobDocument | null> {
    return await this.col().findOne({ _id: id, organizationId: this.orgId });
  }

  async listDrafts(projectId: ObjectId, createdBy: ObjectId) {
    return await this.col().find(
      {
        organizationId: this.orgId,
        createdBy,
        projectId,
        status: { $nin: ["committed", "cancelled"] },
        // Criteria and case drafts are edited in place, not listed as datasets being generated.
        mode: { $nin: ["draft_criteria", "draft_cases"] },
      },
      { projection: { _id: 1, datasetName: 1, status: 1 } },
    ).sort({ _id: -1 }).toArray();
  }

  async update(
    id: ObjectId,
    patch: Partial<GoldenSynthesisJobDocument>,
  ): Promise<GoldenSynthesisJobDocument | null> {
    await this.col().updateOne(
      { _id: id, organizationId: this.orgId },
      { $set: { ...patch, updatedAt: new Date() } },
    );
    return await this.findById(id);
  }

  /** Updates a job that is still running; a cancelled or finished job is left alone. */
  async updateWhileRunning(id: ObjectId, patch: Partial<GoldenSynthesisJobDocument>): Promise<void> {
    await this.col().updateOne(
      { _id: id, organizationId: this.orgId, status: { $in: ["queued", "parsing", "generating"] } },
      { $set: { ...patch, updatedAt: new Date() } },
    );
  }

  /**
   * Moves a job still in progress to ready_for_review, once. False when another sync already did,
   * so a charge made on this transition is made only once.
   */
  async claimReadyForReview(id: ObjectId, extra: Partial<GoldenSynthesisJobDocument>): Promise<boolean> {
    const now = new Date();
    const result = await this.col().updateOne(
      { _id: id, organizationId: this.orgId, status: { $nin: ["ready_for_review", "failed", "cancelled", "committed"] } },
      { $set: { ...extra, status: "ready_for_review", updatedAt: now, completedAt: now } },
    );
    return result.modifiedCount === 1;
  }

  async setStatus(
    id: ObjectId,
    status: SynthesisJobStatus,
    extra?: Partial<GoldenSynthesisJobDocument>,
  ): Promise<void> {
    await this.col().updateOne(
      { _id: id, organizationId: this.orgId },
      {
        $set: {
          status,
          ...extra,
          updatedAt: new Date(),
          ...(status === "ready_for_review" || status === "failed" || status === "committed"
            ? { completedAt: new Date() }
            : {}),
        },
      },
    );
  }
}
