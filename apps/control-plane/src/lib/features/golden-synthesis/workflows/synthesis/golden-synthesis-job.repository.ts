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

  async listDrafts(evaluationId: ObjectId | null, createdBy: ObjectId, teamId: ObjectId | null) {
    return await this.col().find(
      {
        organizationId: this.orgId,
        createdBy,
        status: { $nin: ["committed", "cancelled"] },
        $or: [
          ...(evaluationId && teamId ? [{ evaluationId, teamId, datasetScope: "evaluation" as const }] : []),
          { datasetScope: "org" },
          ...(teamId ? [{ teamId, datasetScope: "team" as const }] : []),
        ],
      },
      { projection: { _id: 1, datasetName: 1, datasetScope: 1, status: 1 } },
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
