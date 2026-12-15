import { type Db } from "mongodb";
import {
  EXAMPLE_SHOWCASES_COLLECTION,
  type ExampleShowcaseDocument,
} from "./example-showcase.schema";

export class ExampleShowcaseRepository {
  constructor(private db: Db) {}

  async ensureIndexes(): Promise<void> {
    await this.db.collection(EXAMPLE_SHOWCASES_COLLECTION).createIndex(
      { key: 1 },
      { unique: true, name: "exampleShowcase_key_unique" },
    );
  }

  async list(): Promise<ExampleShowcaseDocument[]> {
    return this.db
      .collection<ExampleShowcaseDocument>(EXAMPLE_SHOWCASES_COLLECTION)
      .find({ key: { $ne: "__lock" } })
      .sort({ key: 1 })
      .toArray();
  }

  async findByKey(key: string): Promise<ExampleShowcaseDocument | null> {
    return this.db
      .collection<ExampleShowcaseDocument>(EXAMPLE_SHOWCASES_COLLECTION)
      .findOne({ key });
  }

  async insert(
    doc: Omit<ExampleShowcaseDocument, "_id">,
  ): Promise<ExampleShowcaseDocument> {
    const result = await this.db.collection(EXAMPLE_SHOWCASES_COLLECTION).insertOne(doc);
    return { ...doc, _id: result.insertedId } as ExampleShowcaseDocument;
  }

  async update(
    key: string,
    patch: Partial<ExampleShowcaseDocument>,
  ): Promise<ExampleShowcaseDocument | null> {
    const set: Record<string, unknown> = { ...patch, updatedAt: new Date() };
    const unset: Record<string, ""> = {};
    if ("error" in patch && patch.error === undefined) {
      delete set.error;
      unset.error = "";
    }
    const updated = await this.db
      .collection<ExampleShowcaseDocument>(EXAMPLE_SHOWCASES_COLLECTION)
      .findOneAndUpdate(
        { key },
        { $set: set, ...(Object.keys(unset).length > 0 ? { $unset: unset } : {}) },
        { returnDocument: "after" },
      );
    return updated ?? null;
  }

  async deleteByKey(key: string): Promise<void> {
    await this.db.collection(EXAMPLE_SHOWCASES_COLLECTION).deleteOne({ key });
  }

  async deleteAll(): Promise<void> {
    await this.db.collection(EXAMPLE_SHOWCASES_COLLECTION).deleteMany({
      key: { $ne: "__lock" },
    });
  }
}
