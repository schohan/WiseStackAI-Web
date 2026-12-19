import { type Db, type Filter, ObjectId } from "mongodb";
import {
  PROMPT_NAME_COLLATION,
  PROMPT_TEMPLATES_COLLECTION,
  type PromptTemplateDocument,
} from "./prompt.schema";

/** Indexes from before prompts belonged to a project; dropped where they still exist. */
const LEGACY_INDEXES = ["promptTemplates_private_name", "promptTemplates_team_name", "promptTemplates_org_name"];

export async function ensurePromptTemplateIndexes(db: Db): Promise<void> {
  const col = db.collection(PROMPT_TEMPLATES_COLLECTION);
  const existing = new Set((await col.indexes().catch(() => [])).map((index) => index.name));
  for (const name of LEGACY_INDEXES) {
    if (existing.has(name)) await col.dropIndex(name);
  }
  await col.createIndex(
    { organizationId: 1, projectId: 1, name: 1 },
    { unique: true, name: "promptTemplates_project_name", collation: PROMPT_NAME_COLLATION },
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

  /**
   * Replace the body with a new immutable version and make it current. Null when the prompt is no
   * longer at `fromVersion`, so two saves can't both create the same version number.
   */
  async appendVersion(
    id: ObjectId,
    fromVersion: number,
    patch: Partial<PromptTemplateDocument>,
    version: PromptTemplateDocument["versions"][number],
  ): Promise<PromptTemplateDocument | null> {
    const at = fromVersion === 1 ? { $or: [{ version: 1 }, { version: { $exists: false } }] } : { version: fromVersion };
    const result = await this.col().updateOne(
      { _id: id, organizationId: this.orgId, ...at },
      {
        $set: { ...patch, body: version.body, version: version.version, updatedAt: new Date() },
        $push: { versions: version },
      },
    );
    if (result.matchedCount === 0) return null;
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
