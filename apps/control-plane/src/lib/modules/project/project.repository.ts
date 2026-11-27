import { type Db, ObjectId } from "mongodb";
import {
  PROJECTS_COLLECTION,
  type ProjectDocument,
  type CreateProjectInput,
  type UpdateProjectInput,
  type ProjectStatus,
} from "./project.schema";

export class ProjectRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  async findByTeam(
    teamId: ObjectId,
    options?: { status?: ProjectStatus },
  ): Promise<ProjectDocument[]> {
    const filter: Record<string, unknown> = {
      organizationId: this.orgId,
      teamId,
    };

    if (options?.status) {
      filter.status = options.status;
    }

    return this.db
      .collection<ProjectDocument>(PROJECTS_COLLECTION)
      .find(filter)
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findById(id: ObjectId): Promise<ProjectDocument | null> {
    return this.db
      .collection<ProjectDocument>(PROJECTS_COLLECTION)
      .findOne({ _id: id, organizationId: this.orgId });
  }

  async findBySlugInTeam(
    teamId: ObjectId,
    slug: string,
  ): Promise<ProjectDocument | null> {
    return this.db
      .collection<ProjectDocument>(PROJECTS_COLLECTION)
      .findOne({ slug, teamId, organizationId: this.orgId });
  }

  async create(
    teamId: ObjectId,
    input: CreateProjectInput,
    slug: string,
    createdBy: ObjectId,
  ): Promise<ProjectDocument> {
    const now = new Date();

    const doc: Omit<ProjectDocument, "_id"> = {
      organizationId: this.orgId,
      teamId,
      name: input.name,
      slug,
      status: "active",
      createdBy,
      createdAt: now,
      updatedAt: now,
    };

    if (input.description) {
      doc.description = input.description;
    }

    const result = await this.db
      .collection(PROJECTS_COLLECTION)
      .insertOne(doc);

    return { _id: result.insertedId, ...doc } as ProjectDocument;
  }

  async update(
    id: ObjectId,
    input: UpdateProjectInput,
    newSlug?: string,
  ): Promise<ProjectDocument | null> {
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
      .collection<ProjectDocument>(PROJECTS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        { $set: setFields },
        { returnDocument: "after" },
      );
  }

  async archive(id: ObjectId): Promise<ProjectDocument | null> {
    return this.db
      .collection<ProjectDocument>(PROJECTS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId, status: "active" },
        { $set: { status: "archived" as const, updatedAt: new Date() } },
        { returnDocument: "after" },
      );
  }

  async countByTeam(teamId: ObjectId): Promise<number> {
    return this.db
      .collection(PROJECTS_COLLECTION)
      .countDocuments({ teamId, organizationId: this.orgId, status: "active" });
  }
}
