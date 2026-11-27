import { type Db, ObjectId } from "mongodb";
import {
  COMPLIANCE_POLICIES_COLLECTION,
  type CompliancePolicyDocument,
  type CompliancePolicyInput,
} from "./compliance.schema";

export class CompliancePolicyRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  list(activeOnly = false): Promise<CompliancePolicyDocument[]> {
    return this.db
      .collection<CompliancePolicyDocument>(COMPLIANCE_POLICIES_COLLECTION)
      .find({
        organizationId: this.orgId,
        ...(activeOnly ? { status: "active" } : {}),
      })
      .sort({ name: 1 })
      .toArray();
  }

  findById(id: ObjectId): Promise<CompliancePolicyDocument | null> {
    return this.db
      .collection<CompliancePolicyDocument>(COMPLIANCE_POLICIES_COLLECTION)
      .findOne({ _id: id, organizationId: this.orgId });
  }

  async create(
    input: Required<Omit<CompliancePolicyInput, "description">> & { description?: string },
    actorId: ObjectId,
  ): Promise<CompliancePolicyDocument> {
    const now = new Date();
    const doc = {
      organizationId: this.orgId,
      ...input,
      unknownBehavior: "manual_review" as const,
      createdBy: actorId,
      updatedBy: actorId,
      createdAt: now,
      updatedAt: now,
    };
    const result = await this.db
      .collection(COMPLIANCE_POLICIES_COLLECTION)
      .insertOne(doc);
    return { _id: result.insertedId, ...doc };
  }

  update(
    id: ObjectId,
    input: Partial<CompliancePolicyDocument>,
    actorId: ObjectId,
  ): Promise<CompliancePolicyDocument | null> {
    return this.db
      .collection<CompliancePolicyDocument>(COMPLIANCE_POLICIES_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        {
          $set: {
            ...input,
            organizationId: this.orgId,
            unknownBehavior: "manual_review",
            updatedBy: actorId,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );
  }

  async delete(id: ObjectId): Promise<boolean> {
    const result = await this.db
      .collection(COMPLIANCE_POLICIES_COLLECTION)
      .deleteOne({ _id: id, organizationId: this.orgId });
    return result.deletedCount === 1;
  }
}
