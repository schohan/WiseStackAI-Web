import { type Db, type Filter, ObjectId } from "mongodb";
import {
  ORGANIZATIONS_COLLECTION,
  DEFAULT_FEATURE_FLAGS,
  DEFAULT_SETTINGS,
  type OrganizationDocument,
  type OrganizationPlan,
  type OrganizationStatus,
  type CreateOrganizationInput,
  type UpdateOrganizationInput,
} from "./organization.schema";

export interface FindAllOptions {
  limit: number;
  offset: number;
  status?: OrganizationStatus;
}

export class OrganizationRepository {
  constructor(private db: Db) {}

  async findAll(
    options: FindAllOptions,
  ): Promise<{ organizations: OrganizationDocument[]; total: number }> {
    const filter: Filter<OrganizationDocument> = {};
    if (options.status) {
      filter.status = options.status;
    }

    const [organizations, total] = await Promise.all([
      this.db
        .collection<OrganizationDocument>(ORGANIZATIONS_COLLECTION)
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(options.offset)
        .limit(options.limit)
        .toArray(),
      this.db
        .collection<OrganizationDocument>(ORGANIZATIONS_COLLECTION)
        .countDocuments(filter),
    ]);

    return { organizations, total };
  }

  async findById(id: ObjectId): Promise<OrganizationDocument | null> {
    return this.db
      .collection<OrganizationDocument>(ORGANIZATIONS_COLLECTION)
      .findOne({ _id: id });
  }

  async findBySlug(slug: string): Promise<OrganizationDocument | null> {
    return this.db
      .collection<OrganizationDocument>(ORGANIZATIONS_COLLECTION)
      .findOne({ slug });
  }

  async create(
    input: CreateOrganizationInput,
    ownerId: ObjectId | null,
  ): Promise<OrganizationDocument> {
    const now = new Date();
    const plan = input.plan as OrganizationPlan;

    const doc: Omit<OrganizationDocument, "_id"> = {
      name: input.name,
      slug: input.slug,
      ownerId,
      plan,
      settings: { ...DEFAULT_SETTINGS, ...input.settings },
      featureFlags: { ...DEFAULT_FEATURE_FLAGS[plan] },
      status: "active",
      createdAt: now,
      updatedAt: now,
    };

    const result = await this.db
      .collection(ORGANIZATIONS_COLLECTION)
      .insertOne(doc);

    return { _id: result.insertedId, ...doc } as OrganizationDocument;
  }

  async update(
    id: ObjectId,
    input: UpdateOrganizationInput,
  ): Promise<OrganizationDocument | null> {
    const setFields: Record<string, unknown> = { updatedAt: new Date() };

    if (input.name !== undefined) setFields.name = input.name;
    if (input.settings !== undefined) {
      for (const [key, value] of Object.entries(input.settings)) {
        setFields[`settings.${key}`] = value;
      }
    }
    if (input.featureFlags !== undefined) {
      for (const [key, value] of Object.entries(input.featureFlags)) {
        setFields[`featureFlags.${key}`] = value;
      }
    }

    return this.db
      .collection<OrganizationDocument>(ORGANIZATIONS_COLLECTION)
      .findOneAndUpdate(
        { _id: id },
        { $set: setFields },
        { returnDocument: "after" },
      );
  }

  async updateStatus(
    id: ObjectId,
    status: OrganizationStatus,
  ): Promise<OrganizationDocument | null> {
    return this.db
      .collection<OrganizationDocument>(ORGANIZATIONS_COLLECTION)
      .findOneAndUpdate(
        { _id: id },
        { $set: { status, updatedAt: new Date() } },
        { returnDocument: "after" },
      );
  }
}
