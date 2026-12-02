import { type Db, ObjectId } from "mongodb";
import {
  PRESETS_COLLECTION,
  type PresetDocument,
  type CreatePresetInput,
  type UpdatePresetInput,
  type PresetVisibility,
  type PresetKind,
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
      // Strict team scope: resources belong to the active team only.
      // Private presets are visible only to their creator.
      filter.teamId = teamId;
      if (userId) {
        filter.$or = [
          { visibility: { $ne: "private" as PresetVisibility } },
          { visibility: "private" as PresetVisibility, createdBy: userId },
        ];
      } else {
        filter.visibility = { $ne: "private" };
      }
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

  async setPinnedPrompt(
    id: ObjectId,
    pin: PresetDocument["pinnedPrompt"] | null,
  ): Promise<PresetDocument | null> {
    await this.db
      .collection<PresetDocument>(PRESETS_COLLECTION)
      .updateOne(
        { _id: id, organizationId: this.orgId },
        pin
          ? { $set: { pinnedPrompt: pin, updatedAt: new Date() } }
          : { $unset: { pinnedPrompt: "" }, $set: { updatedAt: new Date() } },
      );
    return this.findById(id);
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

    const presetKind: PresetKind =
      input.presetKind ?? "requirements_profile";

    const doc: Omit<PresetDocument, "_id"> = {
      organizationId: this.orgId,
      teamId,
      presetKind,
      name: input.name,
      requirements:
        input.requirements ??
        (presetKind === "workspace"
          ? { taskType: "general" }
          : { taskType: "chat" }),
      visibility:
        input.visibility ?? (presetKind === "workspace" ? "team" : "org"),
      createdBy,
      ...(presetKind === "workspace" ? { ownerId: createdBy } : {}),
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

}
