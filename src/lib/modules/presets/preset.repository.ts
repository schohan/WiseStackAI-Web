import { type Db, ObjectId } from "mongodb";
import {
  PRESETS_COLLECTION,
  type PresetDocument,
  type CreatePresetInput,
  type UpdatePresetInput,
  type PresetVisibility,
  type CanonicalDatasetLink,
  type ValidatedSelection,
  type DriftWatchConfig,
} from "./preset.schema";

export class PresetRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  async findByTeam(teamId: ObjectId): Promise<PresetDocument[]> {
    return this.db
      .collection<PresetDocument>(PRESETS_COLLECTION)
      .find({ organizationId: this.orgId, teamId })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findByOrg(): Promise<PresetDocument[]> {
    return this.db
      .collection<PresetDocument>(PRESETS_COLLECTION)
      .find({ organizationId: this.orgId })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findAccessible(
    teamId?: ObjectId,
    options?: {
      excludeCreatedByUserIds?: ObjectId[];
      /** When provided, private presets created by this user are included; other users' private presets are excluded. */
      userId?: ObjectId;
    },
  ): Promise<PresetDocument[]> {
    const filter: Record<string, unknown> = {
      organizationId: this.orgId,
    };

    const userId = options?.userId;
    if (teamId) {
      // Team context: presets for this team, org-wide presets, this user's private presets, or any preset created by this user
      const orConditions: Record<string, unknown>[] = [
        { teamId },
        { visibility: "org" },
      ];
      if (userId) {
        orConditions.push(
          { visibility: "private" as PresetVisibility, createdBy: userId },
          { createdBy: userId },
        );
      }
      filter.$or = orConditions;
    } else {
      // Org context: org-wide presets, this user's private presets, or any preset created by this user
      const orConditions: Record<string, unknown>[] = [{ visibility: "org" }];
      if (userId) {
        orConditions.push(
          { visibility: "private" as PresetVisibility, createdBy: userId },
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
      .collection<PresetDocument>(PRESETS_COLLECTION)
      .find(filter)
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findById(id: ObjectId): Promise<PresetDocument | null> {
    return this.db
      .collection<PresetDocument>(PRESETS_COLLECTION)
      .findOne({ _id: id, organizationId: this.orgId });
  }

  async findByNameInTeam(
    teamId: ObjectId,
    name: string,
  ): Promise<PresetDocument | null> {
    return this.db
      .collection<PresetDocument>(PRESETS_COLLECTION)
      .findOne({
        organizationId: this.orgId,
        teamId,
        name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
      });
  }

  async findByNameInOrg(name: string): Promise<PresetDocument | null> {
    return this.db
      .collection<PresetDocument>(PRESETS_COLLECTION)
      .findOne({
        organizationId: this.orgId,
        teamId: null,
        name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
      });
  }

  async create(
    input: CreatePresetInput,
    createdBy: ObjectId,
  ): Promise<PresetDocument> {
    const now = new Date();

    const teamId =
      input.teamId && input.teamId.trim() !== ""
        ? new ObjectId(input.teamId)
        : null;

    const doc: Omit<PresetDocument, "_id"> = {
      organizationId: this.orgId,
      teamId,
      name: input.name,
      requirements: input.requirements,
      visibility: input.visibility ?? "org",
      createdBy,
      createdAt: now,
      updatedAt: now,
    };

    if (input.projectId) {
      doc.projectId = new ObjectId(input.projectId);
    }

    if (input.description) {
      doc.description = input.description;
    }

    if (input.scenarioId) {
      doc.scenarioId = input.scenarioId;
    }

    const result = await this.db
      .collection(PRESETS_COLLECTION)
      .insertOne(doc);

    return { _id: result.insertedId, ...doc } as PresetDocument;
  }

  async update(
    id: ObjectId,
    input: UpdatePresetInput,
  ): Promise<PresetDocument | null> {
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
    if (input.scenarioId !== undefined) {
      setFields.scenarioId = input.scenarioId;
    }
    if (input.shortlistedModelIds !== undefined) {
      setFields.shortlistedModelIds = input.shortlistedModelIds;
    }
    if (input.lastEvaluationId !== undefined) {
      setFields.lastEvaluationId = input.lastEvaluationId;
    }
    const unsetFields: Record<string, ""> = {};
    if (input.driftWatch !== undefined) {
      if (input.driftWatch === null) {
        unsetFields.driftWatch = "";
      } else {
        setFields.driftWatch = input.driftWatch;
      }
    }

    const updateDoc: Record<string, unknown> = { $set: setFields };
    if (Object.keys(unsetFields).length > 0) {
      updateDoc.$unset = unsetFields;
    }

    return this.db
      .collection<PresetDocument>(PRESETS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        updateDoc,
        { returnDocument: "after" },
      );
  }

  async delete(id: ObjectId): Promise<boolean> {
    const result = await this.db
      .collection(PRESETS_COLLECTION)
      .deleteOne({ _id: id, organizationId: this.orgId });

    return result.deletedCount === 1;
  }

  async countByOrg(): Promise<number> {
    return this.db
      .collection(PRESETS_COLLECTION)
      .countDocuments({ organizationId: this.orgId });
  }

  async setCanonicalDataset(
    id: ObjectId,
    link: CanonicalDatasetLink | null,
  ): Promise<PresetDocument | null> {
    if (link === null) {
      return this.db
        .collection<PresetDocument>(PRESETS_COLLECTION)
        .findOneAndUpdate(
          { _id: id, organizationId: this.orgId },
          {
            $unset: { canonicalDataset: "" },
            $set: { updatedAt: new Date() },
          },
          { returnDocument: "after" },
        );
    }

    return this.db
      .collection<PresetDocument>(PRESETS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        {
          $set: {
            canonicalDataset: link,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );
  }

  async setDriftWatch(
    id: ObjectId,
    config: DriftWatchConfig | null,
  ): Promise<PresetDocument | null> {
    if (config === null) {
      return this.db
        .collection<PresetDocument>(PRESETS_COLLECTION)
        .findOneAndUpdate(
          { _id: id, organizationId: this.orgId },
          {
            $unset: { driftWatch: "" },
            $set: { updatedAt: new Date() },
          },
          { returnDocument: "after" },
        );
    }

    return this.db
      .collection<PresetDocument>(PRESETS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        {
          $set: {
            driftWatch: config,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );
  }

  async setValidatedSelection(
    id: ObjectId,
    selection: ValidatedSelection | null,
  ): Promise<PresetDocument | null> {
    if (selection === null) {
      return this.db
        .collection<PresetDocument>(PRESETS_COLLECTION)
        .findOneAndUpdate(
          { _id: id, organizationId: this.orgId },
          {
            $unset: { validatedSelection: "" },
            $set: { updatedAt: new Date() },
          },
          { returnDocument: "after" },
        );
    }

    return this.db
      .collection<PresetDocument>(PRESETS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        {
          $set: {
            validatedSelection: selection,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );
  }
}
