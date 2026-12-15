import { type Db, ObjectId } from "mongodb";
import {
  DATASET_SOURCE_DOCUMENTS_COLLECTION,
  type DatasetSourceDocument,
  type SourceDocumentStatus,
} from "./golden-synthesis.schema";

export class DatasetSourceDocumentRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  private col() {
    return this.db.collection<DatasetSourceDocument>(DATASET_SOURCE_DOCUMENTS_COLLECTION);
  }

  async create(doc: Omit<DatasetSourceDocument, "_id">): Promise<DatasetSourceDocument> {
    const result = await this.col().insertOne({
      ...doc,
      _id: new ObjectId(),
    } as DatasetSourceDocument);
    const inserted = await this.col().findOne({ _id: result.insertedId });
    if (!inserted) throw new Error("Failed to create source document");
    return inserted;
  }

  async findById(id: ObjectId): Promise<DatasetSourceDocument | null> {
    return await this.col().findOne({ _id: id, organizationId: this.orgId });
  }

  async findByIds(ids: ObjectId[]): Promise<DatasetSourceDocument[]> {
    if (ids.length === 0) return [];
    return await this.col()
      .find({ _id: { $in: ids }, organizationId: this.orgId })
      .toArray();
  }

  async updateStatus(id: ObjectId, status: SourceDocumentStatus): Promise<void> {
    await this.col().updateOne(
      { _id: id, organizationId: this.orgId },
      { $set: { status, updatedAt: new Date() } },
    );
  }

  async linkToJob(ids: ObjectId[], synthesisJobId: ObjectId): Promise<void> {
    await this.col().updateMany(
      { _id: { $in: ids }, organizationId: this.orgId },
      { $set: { synthesisJobId, updatedAt: new Date() } },
    );
  }

  async linkToDataset(ids: ObjectId[], datasetId: ObjectId): Promise<void> {
    await this.col().updateMany(
      { _id: { $in: ids }, organizationId: this.orgId },
      { $set: { datasetId, updatedAt: new Date() } },
    );
  }

  async deleteByJob(synthesisJobId: ObjectId): Promise<void> {
    await this.col().deleteMany({ synthesisJobId, organizationId: this.orgId });
  }
}
