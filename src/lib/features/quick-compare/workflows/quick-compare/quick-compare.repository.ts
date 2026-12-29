import type { MustHaves } from "../../../../must-haves";
import { type Db, ObjectId } from "mongodb";
import { publishJobUpdate } from "../../../../modules/live-updates/job-update-bus";
import {
  QUICK_COMPARES_COLLECTION,
  type QuickCompareChoice,
  type QuickCompareChoiceRecord,
  type QuickCompareDocument,
  type QuickCompareRun,
  type QuickCompareSnapshotModel,
  type QuickCompareStatus,
} from "./quick-compare.schema";

export interface QuickCompareProjectSummary {
  total: number;
  completed: number;
  /** Queued or running now. */
  running: number;
  /** Comparisons with a model chosen. */
  withChoice: number;
  lastUpdatedAt: string;
}

export class QuickCompareRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  private col() {
    return this.db.collection<QuickCompareDocument>(QUICK_COMPARES_COLLECTION);
  }

  async create(
    doc: Omit<QuickCompareDocument, "_id">,
  ): Promise<QuickCompareDocument> {
    const _id = new ObjectId();
    await this.col().insertOne({ ...doc, _id } as QuickCompareDocument);
    const inserted = await this.col().findOne({ _id });
    if (!inserted) throw new Error("Failed to create model trial");
    return inserted;
  }

  async findById(id: ObjectId): Promise<QuickCompareDocument | null> {
    return await this.col().findOne({ _id: id, organizationId: this.orgId });
  }

  async findByProject(
    projectId: ObjectId,
    options?: { status?: QuickCompareStatus; archived?: boolean },
  ): Promise<QuickCompareDocument[]> {
    const archived = options?.archived === true;
    return this.col()
      .find({
        organizationId: this.orgId,
        projectId,
        ...(options?.status ? { status: options.status } : {}),
        ...(archived
          ? { archivedAt: { $type: "date" } }
          : { archivedAt: { $exists: false } }),
      })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async listIds(projectId: ObjectId): Promise<Pick<QuickCompareDocument, "_id" | "archivedAt">[]> {
    return this.col()
      .find({ organizationId: this.orgId, projectId })
      .project<Pick<QuickCompareDocument, "_id" | "archivedAt">>({ _id: 1, archivedAt: 1 })
      .toArray();
  }

  /** Non-archived Quick Compares per project: how many, how many completed, and when one last changed. */
  async summarizeByProjects(
    projectIds: ObjectId[],
  ): Promise<Map<string, QuickCompareProjectSummary>> {
    const rows = await this.col()
      .aggregate<{ _id: ObjectId; total: number; completed: number; running: number; withChoice: number; lastUpdatedAt: Date }>([
        {
          $match: {
            organizationId: this.orgId,
            projectId: { $in: projectIds },
            archivedAt: { $exists: false },
          },
        },
        {
          $group: {
            _id: "$projectId",
            total: { $sum: 1 },
            completed: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
            running: { $sum: { $cond: [{ $in: ["$status", ["queued", "running"]] }, 1, 0] } },
            withChoice: { $sum: { $cond: [{ $ifNull: ["$winnerInferenceId", false] }, 1, 0] } },
            lastUpdatedAt: { $max: "$updatedAt" },
          },
        },
      ])
      .toArray();
    return new Map(
      rows.map((row) => [
        row._id.toString(),
        {
          total: row.total,
          completed: row.completed,
          running: row.running,
          withChoice: row.withChoice,
          lastUpdatedAt: row.lastUpdatedAt.toISOString(),
        },
      ]),
    );
  }

  async setArchived(
    id: ObjectId,
    archived: boolean,
  ): Promise<QuickCompareDocument | null> {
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
   * Archive the finished run and queue another on the same match.
   * Returns null when the match is no longer in a terminal status.
   */
  async resetForRerun(
    id: ObjectId,
    patch: {
      prompt: string;
      promptTemplateEdited?: boolean;
      creditsEstimated: number;
      creditsCharged: number;
      models: QuickCompareSnapshotModel[];
      /** Files for the new run. Empty removes them. */
      attachments: NonNullable<QuickCompareDocument["attachments"]>;
      currentRunId: string;
      archivedRun: QuickCompareRun;
      winnerRunId?: string;
    },
  ): Promise<QuickCompareDocument | null> {
    const updated = await this.col().findOneAndUpdate(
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
          models: patch.models,
          ...(patch.attachments.length > 0 ? { attachments: patch.attachments } : {}),
          currentRunId: patch.currentRunId,
          ...(patch.winnerRunId ? { winnerRunId: patch.winnerRunId } : {}),
          status: "queued",
          outputs: [],
          judgments: [],
          progress: { completed: 0, total: patch.models.length },
          creditsEstimated: patch.creditsEstimated,
          creditsCharged: patch.creditsCharged,
          updatedAt: new Date(),
        },
        $push: { runs: patch.archivedRun },
        $unset: {
          errorMessage: "",
          completedAt: "",
          startedAt: "",
          archivedAt: "",
          // The new run's job id is set once it is queued.
          executionJobId: "",
          ...(patch.attachments.length > 0 ? {} : { attachments: "" }),
        },
      },
      { returnDocument: "after" },
    );
    if (updated) publishJobUpdate("quick_compare", id.toString());
    return updated;
  }

  /** Adds or removes one finalist, so two people keeping different models at once both count. */
  async setFinalist(id: ObjectId, inferenceId: string, finalist: boolean): Promise<QuickCompareDocument | null> {
    const $set = { updatedAt: new Date() };
    return this.col().findOneAndUpdate(
      { _id: id, organizationId: this.orgId },
      finalist
        ? { $set, $addToSet: { finalistInferenceIds: inferenceId } }
        : { $set, $pull: { finalistInferenceIds: inferenceId } },
      { returnDocument: "after" },
    );
  }

  async setMustHaves(id: ObjectId, mustHaves: MustHaves | null): Promise<QuickCompareDocument | null> {
    const $set = { updatedAt: new Date() };
    return this.col().findOneAndUpdate(
      { _id: id, organizationId: this.orgId },
      mustHaves ? { $set: { ...$set, mustHaves } } : { $set, $unset: { mustHaves: "" } },
      { returnDocument: "after" },
    );
  }

  /** Records the winner under its name; the choice it replaces goes to `choiceHistory`. */
  async setChoice(
    id: ObjectId,
    input: {
      winnerInferenceId: string;
      winnerModelId?: string;
      winnerRunId?: string;
      choice: QuickCompareChoice;
      previous: QuickCompareChoiceRecord | null;
    },
  ): Promise<QuickCompareDocument | null> {
    const updated = await this.col().findOneAndUpdate(
      { _id: id, organizationId: this.orgId },
      {
        $set: {
          winnerInferenceId: input.winnerInferenceId,
          ...(input.winnerModelId ? { winnerModelId: input.winnerModelId } : {}),
          ...(input.winnerRunId ? { winnerRunId: input.winnerRunId } : {}),
          choice: input.choice,
          updatedAt: new Date(),
        },
        ...(input.winnerModelId && input.winnerRunId
          ? {}
          : {
              $unset: {
                ...(input.winnerModelId ? {} : { winnerModelId: "" }),
                ...(input.winnerRunId ? {} : { winnerRunId: "" }),
              },
            }),
        ...(input.previous ? { $push: { choiceHistory: input.previous } } : {}),
      },
      { returnDocument: "after" },
    );
    return updated;
  }

  async update(
    id: ObjectId,
    patch: Partial<QuickCompareDocument>,
  ): Promise<QuickCompareDocument | null> {
    await this.col().updateOne(
      { _id: id, organizationId: this.orgId },
      { $set: { ...patch, updatedAt: new Date() } },
    );
    publishJobUpdate("quick_compare", id.toString());
    return await this.findById(id);
  }

  async setStatus(
    id: ObjectId,
    status: QuickCompareStatus,
    extra?: Partial<QuickCompareDocument>,
  ): Promise<QuickCompareDocument | null> {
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
    publishJobUpdate("quick_compare", id.toString());
    return await this.findById(id);
  }
}
