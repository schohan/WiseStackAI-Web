import { type Db, ObjectId } from "mongodb";
import type { ExecutionStatus } from "../cross-service-contracts/execution-status-update";
import {
  QUICK_PROMPTS_COLLECTION,
  type QuickPromptDocument,
} from "./quick-prompt.schema";

export class QuickPromptRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  private col() {
    return this.db.collection<QuickPromptDocument>(QUICK_PROMPTS_COLLECTION);
  }

  async create(doc: Omit<QuickPromptDocument, "_id">): Promise<QuickPromptDocument> {
    const _id = new ObjectId();
    await this.col().insertOne({ ...doc, _id } as QuickPromptDocument);
    const inserted = await this.col().findOne({ _id });
    if (!inserted) throw new Error("Failed to create quick prompt");
    return inserted;
  }

  async findById(id: ObjectId): Promise<QuickPromptDocument | null> {
    return this.col().findOne({ _id: id, organizationId: this.orgId });
  }

  async update(
    id: ObjectId,
    patch: Partial<QuickPromptDocument>,
  ): Promise<QuickPromptDocument | null> {
    await this.col().updateOne(
      { _id: id, organizationId: this.orgId },
      { $set: { ...patch, updatedAt: new Date() } },
    );
    return this.findById(id);
  }

  async setStatus(
    id: ObjectId,
    status: ExecutionStatus,
    extra?: Partial<QuickPromptDocument>,
  ): Promise<QuickPromptDocument | null> {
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
    return this.findById(id);
  }
}
