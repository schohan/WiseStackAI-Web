import { type Db, type Filter, ObjectId } from "mongodb";
import {
  PROMPT_NAME_COLLATION,
  PROMPT_TEMPLATES_COLLECTION,
  type PromptTemplateDocument,
} from "./prompt.schema";

export async function ensurePromptTemplateIndexes(db: Db): Promise<void> {
  const col = db.collection(PROMPT_TEMPLATES_COLLECTION);
  await col.createIndex(
    { organizationId: 1, createdBy: 1, name: 1 },
    {
      unique: true,
      name: "promptTemplates_private_name",
      collation: PROMPT_NAME_COLLATION,
      partialFilterExpression: { visibility: "private" },
    },
  );
  await col.createIndex(
    { organizationId: 1, teamId: 1, name: 1 },
    {
      unique: true,
      name: "promptTemplates_team_name",
      collation: PROMPT_NAME_COLLATION,
      partialFilterExpression: { visibility: "team" },
    },
  );
  await col.createIndex(
    { organizationId: 1, name: 1 },
    {
      unique: true,
      name: "promptTemplates_org_name",
      collation: PROMPT_NAME_COLLATION,
      partialFilterExpression: { visibility: "org" },
    },
  );
}

export class PromptTemplateRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  private col() {
    return this.db.collection<PromptTemplateDocument>(PROMPT_TEMPLATES_COLLECTION);
  }

  async insert(doc: Omit<PromptTemplateDocument, "_id">): Promise<PromptTemplateDocument> {
    const _id = new ObjectId();
    await this.col().insertOne({ ...doc, _id });
    const inserted = await this.col().findOne({ _id, organizationId: this.orgId });
    if (!inserted) throw new Error("Failed to create prompt");
    return inserted;
  }

  async findById(id: ObjectId): Promise<PromptTemplateDocument | null> {
    return this.col().findOne({ _id: id, organizationId: this.orgId });
  }

  async update(
    id: ObjectId,
    patch: Partial<PromptTemplateDocument>,
  ): Promise<PromptTemplateDocument | null> {
    await this.col().updateOne(
      { _id: id, organizationId: this.orgId },
      { $set: { ...patch, updatedAt: new Date() } },
    );
    return this.findById(id);
  }

  /** Replace the body with a new immutable version and make it current. */
  async appendVersion(
    id: ObjectId,
    patch: Partial<PromptTemplateDocument>,
    version: PromptTemplateDocument["versions"][number],
  ): Promise<PromptTemplateDocument | null> {
    await this.col().updateOne(
      { _id: id, organizationId: this.orgId },
      {
        $set: { ...patch, body: version.body, version: version.version, updatedAt: new Date() },
        $push: { versions: version },
      },
    );
    return this.findById(id);
  }

  async delete(id: ObjectId): Promise<boolean> {
    const result = await this.col().deleteOne({ _id: id, organizationId: this.orgId });
    return result.deletedCount === 1;
  }

  async findPage(
    filter: Filter<PromptTemplateDocument>,
    offset: number,
    limit: number,
  ): Promise<{ items: PromptTemplateDocument[]; total: number }> {
    const full: Filter<PromptTemplateDocument> = { ...filter, organizationId: this.orgId };
    const total = await this.col().countDocuments(full);
    const items = await this.col()
      .find(full)
      .sort({ updatedAt: -1, _id: -1 })
      .skip(offset)
      .limit(limit)
      .toArray();
    return { items, total };
  }
}
