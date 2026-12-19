import { type Db, ObjectId } from "mongodb";
import {
  GOLDEN_SYNTHESIS_JOBS_COLLECTION,
  type GoldenSynthesisJobDocument,
  type SynthesisJobStatus,
} from "./golden-synthesis.schema";

/** A save that has held its claim this long was cut off, so another may take over. */
export const SAVE_CLAIM_MS = 2 * 60_000;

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
        // Criteria and case drafts are edited in place, and image batches show on their dataset's page.
        mode: { $nin: ["draft_criteria", "draft_cases", "from_images"] },
      },
      { projection: { _id: 1, datasetName: 1, status: 1 } },
    ).sort({ _id: -1 }).toArray();
  }

  /** One person's image batches for a dataset that are running, failed or not saved yet, oldest first. */
  async listImageBatches(targetDatasetId: ObjectId, createdBy: ObjectId): Promise<ObjectId[]> {
    const jobs = await this.col().find(
      {
        organizationId: this.orgId,
        createdBy,
        targetDatasetId,
        mode: "from_images",
        status: { $nin: ["committed", "cancelled"] },
      },
      { projection: { _id: 1 } },
    ).sort({ _id: 1 }).toArray();
    return jobs.map((job) => job._id);
  }

  private notSaving(now = new Date()) {
    return { $or: [{ savingAt: { $exists: false } }, { savingAt: { $lt: new Date(now.getTime() - SAVE_CLAIM_MS) } }] };
  }

  /** Stores changes made while checking, if nobody else made any since `revision`. Null when they did. */
  async saveReview(
    id: ObjectId,
    revision: number,
    patch: Pick<Partial<GoldenSynthesisJobDocument>, "draftSamples" | "removedIds" | "datasetName" | "datasetDescription">,
  ): Promise<GoldenSynthesisJobDocument | null> {
    return await this.col().findOneAndUpdate(
      {
        _id: id,
        organizationId: this.orgId,
        status: "ready_for_review",
        reviewRevision: revision === 0 ? { $in: [0, null] as unknown as number[] } : revision,
        ...this.notSaving(),
      },
      { $set: { ...patch, reviewRevision: revision + 1, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
  }

  /** Takes a ready job for saving, or null when it isn't ready or another save has it. */
  async claimSave(id: ObjectId): Promise<GoldenSynthesisJobDocument | null> {
    const now = new Date();
    return await this.col().findOneAndUpdate(
      { _id: id, organizationId: this.orgId, status: "ready_for_review", ...this.notSaving(now) },
      { $set: { savingAt: now, updatedAt: now }, $unset: { errorMessage: "" } },
      { returnDocument: "after" },
    );
  }

  /** Lets go of a save that failed. `errorMessage` is kept on the job for the person to read. */
  async releaseSave(id: ObjectId, errorMessage: string): Promise<void> {
    await this.col().updateOne(
      { _id: id, organizationId: this.orgId, status: "ready_for_review" },
      { $set: { errorMessage, updatedAt: new Date() }, $unset: { savingAt: "" } },
    );
  }

  /** Cancels a job unless its cases are saved or being saved. False when it was too late. */
  async cancel(id: ObjectId): Promise<boolean> {
    const result = await this.col().updateOne(
      { _id: id, organizationId: this.orgId, status: { $ne: "committed" }, ...this.notSaving() },
      { $set: { status: "cancelled", updatedAt: new Date() } },
    );
    return result.matchedCount === 1;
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
