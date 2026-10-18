import { type Db, ObjectId } from "mongodb";
import {
  PLATFORM_JOBS_COLLECTION,
  type PlatformJobDocument,
} from "./platform-job.schema";

export class PlatformJobRepository {
  constructor(private db: Db) {}

  private col() {
    return this.db.collection<PlatformJobDocument>(PLATFORM_JOBS_COLLECTION);
  }

  async insert(doc: Omit<PlatformJobDocument, "_id">): Promise<PlatformJobDocument> {
    const result = await this.col().insertOne(doc as PlatformJobDocument);
    return { _id: result.insertedId, ...doc };
  }

  async findById(id: ObjectId): Promise<PlatformJobDocument | null> {
    return this.col().findOne({ _id: id });
  }

  async list(): Promise<PlatformJobDocument[]> {
    return this.col().find({}).sort({ createdAt: -1 }).toArray();
  }

  async update(
    id: ObjectId,
    set: Partial<Omit<PlatformJobDocument, "_id" | "createdAt" | "createdBy">>,
    unset: string[] = [],
  ): Promise<void> {
    const update: Record<string, unknown> = { $set: set };
    if (unset.length) update.$unset = Object.fromEntries(unset.map((field) => [field, ""]));
    await this.col().updateOne({ _id: id }, update);
  }

  async delete(id: ObjectId): Promise<void> {
    await this.col().deleteOne({ _id: id });
  }
}
