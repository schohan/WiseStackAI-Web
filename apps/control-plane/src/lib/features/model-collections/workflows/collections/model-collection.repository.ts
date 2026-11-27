import { type Db, ObjectId } from "mongodb";
import {
  MODEL_COLLECTIONS_COLLECTION,
  type CreateModelCollectionInput,
  type ModelCollectionDocument,
  type ModelCollectionVisibility,
  type UpdateModelCollectionInput,
} from "./model-collection.schema";

export class ModelCollectionRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  async findAccessible(
    teamId?: ObjectId,
    options?: {
      excludeCreatedByUserIds?: ObjectId[];
      userId?: ObjectId;
    },
  ): Promise<ModelCollectionDocument[]> {
    const filter: Record<string, unknown> = {
      organizationId: this.orgId,
    };

    const userId = options?.userId;
    if (teamId) {
      filter.teamId = teamId;
    } else {
      const orConditions: Record<string, unknown>[] = [{ visibility: "org" }];
      if (userId) {
        orConditions.push(
          { visibility: "private" as ModelCollectionVisibility, createdBy: userId },
          { createdBy: userId },
        );
      }
      filter.$or = orConditions;
      if (!userId) {
        filter.visibility = { $ne: "private" };
      }
    }

    if (options?.excludeCreatedByUserIds?.length) {
      filter.createdBy = { $nin: options.excludeCreatedByUserIds };
    }

    return this.db
      .collection<ModelCollectionDocument>(MODEL_COLLECTIONS_COLLECTION)
      .find(filter)
      .sort({ updatedAt: -1 })
      .toArray();
  }

  /**
   * Collections the user can see across their teams: org-wide lists, team lists
   * on those teams, and anything they created.
   */
  async findVisibleToUser(
    userId: ObjectId,
    teamIds: ObjectId[],
    options?: {
      excludeCreatedByUserIds?: ObjectId[];
    },
  ): Promise<ModelCollectionDocument[]> {
    const orConditions: Record<string, unknown>[] = [
      { visibility: "org" },
      { createdBy: userId },
    ];
    if (teamIds.length > 0) {
      orConditions.push({
        visibility: "team" as ModelCollectionVisibility,
        teamId: { $in: teamIds },
      });
    }

    const filter: Record<string, unknown> = {
      organizationId: this.orgId,
      $or: orConditions,
    };

    if (options?.excludeCreatedByUserIds?.length) {
      filter.createdBy = { $nin: options.excludeCreatedByUserIds };
    }

    return this.db
      .collection<ModelCollectionDocument>(MODEL_COLLECTIONS_COLLECTION)
      .find(filter)
      .sort({ name: 1 })
      .toArray();
  }

  async findById(id: ObjectId): Promise<ModelCollectionDocument | null> {
    return this.db
      .collection<ModelCollectionDocument>(MODEL_COLLECTIONS_COLLECTION)
      .findOne({ _id: id, organizationId: this.orgId });
  }

  async findByShareToken(shareToken: string): Promise<ModelCollectionDocument | null> {
    return this.db.collection<ModelCollectionDocument>(MODEL_COLLECTIONS_COLLECTION).findOne({
      organizationId: this.orgId,
      shareToken,
    });
  }

  async findByNameInTeam(
    teamId: ObjectId,
    name: string,
  ): Promise<ModelCollectionDocument | null> {
    return this.db.collection<ModelCollectionDocument>(MODEL_COLLECTIONS_COLLECTION).findOne({
      organizationId: this.orgId,
      teamId,
      name: { $regex: `^${escapeRegex(name)}$`, $options: "i" },
    });
  }

  async findByNameInOrg(name: string): Promise<ModelCollectionDocument | null> {
    return this.db.collection<ModelCollectionDocument>(MODEL_COLLECTIONS_COLLECTION).findOne({
      organizationId: this.orgId,
      teamId: null,
      name: { $regex: `^${escapeRegex(name)}$`, $options: "i" },
    });
  }

  async create(
    input: CreateModelCollectionInput,
    createdBy: ObjectId,
  ): Promise<ModelCollectionDocument> {
    const now = new Date();
    const teamId =
      input.teamId && input.teamId.trim() !== "" ? new ObjectId(input.teamId) : null;

    const doc: Omit<ModelCollectionDocument, "_id"> = {
      organizationId: this.orgId,
      teamId,
      name: input.name.trim(),
      inferenceIds: dedupeInferenceIds(input.inferenceIds ?? []),
      visibility: input.visibility ?? (teamId ? "team" : "org"),
      createdBy,
      createdAt: now,
      updatedAt: now,
    };

    if (input.modelIds?.length) {
      doc.modelIds = dedupeStrings(input.modelIds);
    }

    if (input.description?.trim()) {
      doc.description = input.description.trim();
    }

    const result = await this.db
      .collection(MODEL_COLLECTIONS_COLLECTION)
      .insertOne(doc);

    return { _id: result.insertedId, ...doc };
  }

  async update(
    id: ObjectId,
    input: UpdateModelCollectionInput,
  ): Promise<ModelCollectionDocument | null> {
    const existing = await this.findById(id);
    if (!existing) return null;

    let inferenceIds = existing.inferenceIds;
    let modelIds = existing.modelIds ?? [];

    if (input.inferenceIds !== undefined) {
      inferenceIds = dedupeInferenceIds(input.inferenceIds);
    }
    if (input.addInferenceIds?.length) {
      inferenceIds = dedupeInferenceIds([...inferenceIds, ...input.addInferenceIds]);
    }
    if (input.removeInferenceIds?.length) {
      const remove = new Set(input.removeInferenceIds);
      inferenceIds = inferenceIds.filter((id) => !remove.has(id));
    }

    if (input.modelIds !== undefined) {
      modelIds = dedupeStrings(input.modelIds);
    }
    if (input.addModelIds?.length) {
      modelIds = dedupeStrings([...modelIds, ...input.addModelIds]);
    }
    if (input.removeModelIds?.length) {
      const remove = new Set(input.removeModelIds);
      modelIds = modelIds.filter((id) => !remove.has(id));
    }

    const setFields: Record<string, unknown> = {
      updatedAt: new Date(),
      inferenceIds,
      modelIds,
    };

    if (input.name !== undefined) setFields.name = input.name.trim();
    if (input.description !== undefined) setFields.description = input.description;
    if (input.visibility !== undefined) setFields.visibility = input.visibility;
    if (input.teamId !== undefined) {
      setFields.teamId =
        input.teamId === null || input.teamId === "" ? null : new ObjectId(input.teamId);
    }
    if (input.shareToken !== undefined) {
      setFields.shareToken = input.shareToken;
    }

    return this.db
      .collection<ModelCollectionDocument>(MODEL_COLLECTIONS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        { $set: setFields },
        { returnDocument: "after" },
      );
  }

  async delete(id: ObjectId): Promise<boolean> {
    const result = await this.db
      .collection(MODEL_COLLECTIONS_COLLECTION)
      .deleteOne({ _id: id, organizationId: this.orgId });
    return result.deletedCount === 1;
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function dedupeInferenceIds(ids: string[]): string[] {
  return dedupeStrings(ids);
}

function dedupeStrings(ids: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    const trimmed = id.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}
