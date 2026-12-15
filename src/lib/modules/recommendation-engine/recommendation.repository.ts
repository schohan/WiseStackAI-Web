import { type Db, ObjectId } from "mongodb";
import {
  RECOMMENDATION_SETS_COLLECTION,
  type RecommendationSetDocument,
  type RecommendationTier,
} from "./recommendation.schema";

export class RecommendationRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  async findByProjectId(
    projectId: ObjectId,
  ): Promise<RecommendationSetDocument | null> {
    return this.db
      .collection<RecommendationSetDocument>(RECOMMENDATION_SETS_COLLECTION)
      .findOne(
        { organizationId: this.orgId, projectId },
        { sort: { generatedAt: -1 } },
      );
  }

  async findById(
    id: ObjectId,
  ): Promise<RecommendationSetDocument | null> {
    return this.db
      .collection<RecommendationSetDocument>(RECOMMENDATION_SETS_COLLECTION)
      .findOne({ _id: id, organizationId: this.orgId });
  }

  async save(
    doc: Omit<RecommendationSetDocument, "_id">,
  ): Promise<RecommendationSetDocument> {
    const result = await this.db
      .collection(RECOMMENDATION_SETS_COLLECTION)
      .insertOne(doc);

    return { _id: result.insertedId, ...doc } as RecommendationSetDocument;
  }

  async upsertByProjectId(
    projectId: ObjectId,
    doc: Omit<RecommendationSetDocument, "_id">,
  ): Promise<RecommendationSetDocument> {
    const result = await this.db
      .collection<RecommendationSetDocument>(RECOMMENDATION_SETS_COLLECTION)
      .findOneAndUpdate(
        { organizationId: this.orgId, projectId },
        { $set: { ...doc, updatedAt: new Date() } },
        { upsert: true, returnDocument: "after" },
      );

    return result!;
  }

  async updateSelection(
    id: ObjectId,
    tier: RecommendationTier,
    selectedBy: ObjectId,
    reason?: string,
  ): Promise<RecommendationSetDocument | null> {
    const updates: Record<string, unknown> = {
      selectedTier: tier,
      selectedBy,
      selectedAt: new Date(),
      updatedAt: new Date(),
    };

    if (reason) {
      updates.overrideReason = reason;
    }

    return this.db
      .collection<RecommendationSetDocument>(RECOMMENDATION_SETS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        { $set: updates },
        { returnDocument: "after" },
      );
  }
}
