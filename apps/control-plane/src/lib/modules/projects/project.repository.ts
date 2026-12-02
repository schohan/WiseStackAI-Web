import { type Db, ObjectId } from "mongodb";
import {
  PROJECTS_COLLECTION,
  type ProjectDocument,
  type CreateProjectInput,
  type UpdateProjectInput,
  type ProjectVisibility,
} from "./project.schema";

export class ProjectRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  async findByTeam(teamId: ObjectId): Promise<ProjectDocument[]> {
    return this.db
      .collection<ProjectDocument>(PROJECTS_COLLECTION)
      .find({ organizationId: this.orgId, teamId })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findByOrg(): Promise<ProjectDocument[]> {
    return this.db
      .collection<ProjectDocument>(PROJECTS_COLLECTION)
      .find({ organizationId: this.orgId })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findAccessible(
    teamId?: ObjectId,
    options?: {
      excludeCreatedByUserIds?: ObjectId[];
      /** When provided, private projects created by this user are included; other users' private projects are excluded. */
      userId?: ObjectId;
    },
  ): Promise<ProjectDocument[]> {
    const filter: Record<string, unknown> = {
      organizationId: this.orgId,
    };

    const userId = options?.userId;
    if (teamId) {
      // Strict team scope: resources belong to the active team only.
      // Private projects are visible only to their creator.
      filter.teamId = teamId;
      if (userId) {
        filter.$or = [
          { visibility: { $ne: "private" as ProjectVisibility } },
          { visibility: "private" as ProjectVisibility, createdBy: userId },
        ];
      } else {
        filter.visibility = { $ne: "private" };
      }
    } else {
      // Org context: org-wide projects, this user's private projects, or any project created by this user
      const orConditions: Record<string, unknown>[] = [{ visibility: "org" }];
      if (userId) {
        orConditions.push(
          { visibility: "private" as ProjectVisibility, createdBy: userId },
          { createdBy: userId },
        );
      }
      filter.$or = orConditions;
      if (!userId) {
        filter.visibility = { $ne: "private" };
      }
    }

    if (
      options?.excludeCreatedByUserIds?.length &&
      options.excludeCreatedByUserIds.length > 0
    ) {
      filter.createdBy = { $nin: options.excludeCreatedByUserIds };
    }

    return this.db
      .collection<ProjectDocument>(PROJECTS_COLLECTION)
      .find(filter)
      .sort({ createdAt: -1 })
      .toArray();
  }

  async setPinnedPrompt(
    id: ObjectId,
    pin: ProjectDocument["pinnedPrompt"] | null,
  ): Promise<ProjectDocument | null> {
    await this.db
      .collection<ProjectDocument>(PROJECTS_COLLECTION)
      .updateOne(
        { _id: id, organizationId: this.orgId },
        pin
          ? { $set: { pinnedPrompt: pin, updatedAt: new Date() } }
          : { $unset: { pinnedPrompt: "" }, $set: { updatedAt: new Date() } },
      );
    return this.findById(id);
  }

  async findById(id: ObjectId): Promise<ProjectDocument | null> {
    return this.db
      .collection<ProjectDocument>(PROJECTS_COLLECTION)
      .findOne({ _id: id, organizationId: this.orgId });
  }

  async findByNameInTeam(
    teamId: ObjectId,
    name: string,
  ): Promise<ProjectDocument | null> {
    return this.db
      .collection<ProjectDocument>(PROJECTS_COLLECTION)
      .findOne({
        organizationId: this.orgId,
        teamId,
        name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
      });
  }

  async findByNameInOrg(name: string): Promise<ProjectDocument | null> {
    return this.db
      .collection<ProjectDocument>(PROJECTS_COLLECTION)
      .findOne({
        organizationId: this.orgId,
        teamId: null,
        name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
      });
  }

  async create(
    input: CreateProjectInput,
    createdBy: ObjectId,
  ): Promise<ProjectDocument> {
    const now = new Date();

    const teamId =
      input.teamId && input.teamId.trim() !== ""
        ? new ObjectId(input.teamId)
        : null;

    const doc: Omit<ProjectDocument, "_id"> = {
      organizationId: this.orgId,
      teamId,
      name: input.name,
      requirements: input.requirements ?? { taskType: "general" },
      visibility: input.visibility ?? "team",
      createdBy,
      ownerId: createdBy,
      createdAt: now,
      updatedAt: now,
    };

    if (input.description) {
      doc.description = input.description;
    }

    if (input.scenarioId) {
      doc.scenarioId = input.scenarioId;
    }

    const result = await this.db
      .collection(PROJECTS_COLLECTION)
      .insertOne(doc);

    return { _id: result.insertedId, ...doc } as ProjectDocument;
  }

  async update(
    id: ObjectId,
    input: UpdateProjectInput,
  ): Promise<ProjectDocument | null> {
    const setFields: Record<string, unknown> = { updatedAt: new Date() };

    if (input.name !== undefined) {
      setFields.name = input.name;
    }
    if (input.description !== undefined) {
      setFields.description = input.description;
    }
    if (input.requirements !== undefined) {
      for (const [key, value] of Object.entries(input.requirements)) {
        if (value !== undefined) {
          setFields[`requirements.${key}`] = value;
        }
      }
    }
    if (input.visibility !== undefined) {
      setFields.visibility = input.visibility;
    }
    if (input.teamId !== undefined) {
      setFields.teamId =
        input.teamId === null || input.teamId === ""
          ? null
          : new ObjectId(input.teamId);
    }
    if (input.status !== undefined) {
      setFields.status = input.status;
    }
    const unsetFields: Record<string, ""> = {};
    if (input.scenarioId !== undefined) {
      if (input.scenarioId) setFields.scenarioId = input.scenarioId;
      else unsetFields.scenarioId = "";
    }

    const updateDoc: Record<string, unknown> = { $set: setFields };
    if (Object.keys(unsetFields).length > 0) updateDoc.$unset = unsetFields;

    return this.db
      .collection<ProjectDocument>(PROJECTS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        updateDoc,
        { returnDocument: "after" },
      );
  }

  async delete(id: ObjectId): Promise<boolean> {
    const result = await this.db
      .collection(PROJECTS_COLLECTION)
      .deleteOne({ _id: id, organizationId: this.orgId });

    return result.deletedCount === 1;
  }

  async countByOrg(): Promise<number> {
    return this.db
      .collection(PROJECTS_COLLECTION)
      .countDocuments({ organizationId: this.orgId });
  }

}
