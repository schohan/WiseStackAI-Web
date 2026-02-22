import { type Db, ObjectId } from "mongodb";
import {
  TEAMS_COLLECTION,
  type TeamDocument,
  type CreateTeamInput,
  type UpdateTeamInput,
} from "./team.schema";

export class TeamRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  async findAll(): Promise<TeamDocument[]> {
    return this.db
      .collection<TeamDocument>(TEAMS_COLLECTION)
      .find({ organizationId: this.orgId })
      .sort({ createdAt: 1 })
      .toArray();
  }

  async findById(id: ObjectId): Promise<TeamDocument | null> {
    return this.db
      .collection<TeamDocument>(TEAMS_COLLECTION)
      .findOne({ _id: id, organizationId: this.orgId });
  }

  async findBySlug(slug: string): Promise<TeamDocument | null> {
    return this.db
      .collection<TeamDocument>(TEAMS_COLLECTION)
      .findOne({ slug, organizationId: this.orgId });
  }

  async create(
    input: CreateTeamInput,
    slug: string,
    createdBy: ObjectId,
  ): Promise<TeamDocument> {
    const now = new Date();

    const doc: Omit<TeamDocument, "_id"> = {
      organizationId: this.orgId,
      name: input.name,
      slug,
      createdBy,
      createdAt: now,
      updatedAt: now,
    };

    if (input.description) {
      doc.description = input.description;
    }

    const result = await this.db
      .collection(TEAMS_COLLECTION)
      .insertOne(doc);

    return { _id: result.insertedId, ...doc } as TeamDocument;
  }

  async update(
    id: ObjectId,
    input: UpdateTeamInput,
    newSlug?: string,
  ): Promise<TeamDocument | null> {
    const setFields: Record<string, unknown> = { updatedAt: new Date() };

    if (input.name !== undefined) {
      setFields.name = input.name;
    }
    if (newSlug !== undefined) {
      setFields.slug = newSlug;
    }
    if (input.description !== undefined) {
      setFields.description = input.description;
    }

    return this.db
      .collection<TeamDocument>(TEAMS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        { $set: setFields },
        { returnDocument: "after" },
      );
  }

  async delete(id: ObjectId): Promise<boolean> {
    const result = await this.db
      .collection(TEAMS_COLLECTION)
      .deleteOne({ _id: id, organizationId: this.orgId });
    return result.deletedCount === 1;
  }

  async countByOrg(): Promise<number> {
    return this.db
      .collection(TEAMS_COLLECTION)
      .countDocuments({ organizationId: this.orgId });
  }
}
