import { type Db, type Filter, ObjectId } from "mongodb";
import {
  STAGED_MODELS_COLLECTION,
  PROVIDERS_COLLECTION,
  type ModelDocument,
  type ModelFilters,
  type ProviderDocument,
  type CreateModelInput,
  type UpdateModelInput,
  type UpdateProviderInput,
} from "./model-registry.schema";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

export class ModelRegistryRepository {
  constructor(private db: Db) {}

  async findModels(
    filters: ModelFilters,
  ): Promise<{ models: ModelDocument[]; total: number; limit: number; offset: number }> {
    const query: Filter<ModelDocument> = {};

    if (filters.provider) {
      if (ObjectId.isValid(filters.provider)) {
        query.providerId = new ObjectId(filters.provider);
      }
    } else if (filters.activeProviderIds?.length) {
      query.providerId = {
        $in: filters.activeProviderIds.map((id) => new ObjectId(id)),
      };
    }

    if (filters.capabilities?.length) {
      query.capabilities = { $all: filters.capabilities };
    }

    if (filters.minContextWindow != null) {
      query.contextWindow = { $gte: filters.minContextWindow };
    }

    if (filters.maxPriceInput != null) {
      query["pricing.input1kTokens"] = { $gte: 0, $lte: filters.maxPriceInput };
    }

    if (filters.maxPriceOutput != null) {
      query["pricing.output1kTokens"] = { $gte: 0, $lte: filters.maxPriceOutput };
    }

    if (filters.leaderboardScores) {
      for (const [key, threshold] of Object.entries(filters.leaderboardScores)) {
        if (threshold != null) {
          query[`leaderboardScores.${key}`] = { $gte: threshold };
        }
      }
    }

    if (filters.compliance) {
      if (filters.compliance.hipaa) query["compliance.hipaa"] = true;
      if (filters.compliance.gdpr) query["compliance.gdpr"] = true;
      if (filters.compliance.soc2) query["compliance.soc2"] = true;
    }

    if (filters.status) {
      query.status = filters.status;
    }

    if (filters.search) {
      const regex = { $regex: filters.search, $options: "i" };
      query.$or = [{ displayName: regex }, { identifier: regex }];
    }

    const limit = Math.min(filters.limit ?? DEFAULT_LIMIT, MAX_LIMIT);
    const offset = filters.offset ?? 0;

    const sortField = filters.sort ?? "displayName";
    const sortOrder = filters.order === "desc" ? -1 : 1;

    const col = this.db.collection<ModelDocument>(STAGED_MODELS_COLLECTION);

    const [models, total] = await Promise.all([
      col.find(query).sort({ [sortField]: sortOrder }).skip(offset).limit(limit).toArray(),
      col.countDocuments(query),
    ]);

        return { models, total, limit, offset };
  }

  /** All staged models matching filters (no pagination; capability filter omitted — apply in service). */
  async findAllModels(
    filters: Omit<ModelFilters, "limit" | "offset" | "capabilities">,
  ): Promise<ModelDocument[]> {
    const query: Filter<ModelDocument> = {};

    if (filters.provider) {
      if (ObjectId.isValid(filters.provider)) {
        query.providerId = new ObjectId(filters.provider);
      }
    } else if (filters.activeProviderIds?.length) {
      query.providerId = {
        $in: filters.activeProviderIds.map((id) => new ObjectId(id)),
      };
    }

    if (filters.minContextWindow != null) {
      query.contextWindow = { $gte: filters.minContextWindow };
    }

    if (filters.maxPriceInput != null) {
      query["pricing.input1kTokens"] = { $gte: 0, $lte: filters.maxPriceInput };
    }

    if (filters.maxPriceOutput != null) {
      query["pricing.output1kTokens"] = { $gte: 0, $lte: filters.maxPriceOutput };
    }

    if (filters.leaderboardScores) {
      for (const [key, threshold] of Object.entries(filters.leaderboardScores)) {
        if (threshold != null) {
          query[`leaderboardScores.${key}`] = { $gte: threshold };
        }
      }
    }

    if (filters.compliance) {
      if (filters.compliance.hipaa) query["compliance.hipaa"] = true;
      if (filters.compliance.gdpr) query["compliance.gdpr"] = true;
      if (filters.compliance.soc2) query["compliance.soc2"] = true;
    }

    if (filters.status) {
      query.status = filters.status;
    }

    if (filters.search) {
      const regex = { $regex: filters.search, $options: "i" };
      query.$or = [{ displayName: regex }, { identifier: regex }];
    }

    const sortField = filters.sort ?? "displayName";
    const sortOrder = filters.order === "desc" ? -1 : 1;

    return this.db
      .collection<ModelDocument>(STAGED_MODELS_COLLECTION)
      .find(query)
      .sort({ [sortField]: sortOrder })
      .toArray();
  }

  async findModelById(id: ObjectId): Promise<ModelDocument | null> {
    return this.db
      .collection<ModelDocument>(STAGED_MODELS_COLLECTION)
      .findOne({ _id: id });
  }

  async findModelsByIds(ids: ObjectId[]): Promise<ModelDocument[]> {
    return this.db
      .collection<ModelDocument>(STAGED_MODELS_COLLECTION)
      .find({ _id: { $in: ids } })
      .toArray();
  }

  async findModelsByArtificialAnalysisSlugs(
    slugs: string[],
  ): Promise<ModelDocument[]> {
    if (slugs.length === 0) return [];
    return this.db
      .collection<ModelDocument>(STAGED_MODELS_COLLECTION)
      .find({
        $or: [
          { "artificialAnalysis.modelSlug": { $in: slugs } },
          { modelSlug: { $in: slugs } },
        ],
      })
      .toArray();
  }

  async findProviders(): Promise<ProviderDocument[]> {
    return this.db
      .collection<ProviderDocument>(PROVIDERS_COLLECTION)
      .find({
        status: { $ne: "inactive" },
        slug: { $not: /^(?:~|@preset$)/i },
        name: { $not: /^(?:~|@preset$)/i },
      })
      .sort({ name: 1 })
      .toArray();
  }

  async findProviderById(id: ObjectId): Promise<ProviderDocument | null> {
    return this.db
      .collection<ProviderDocument>(PROVIDERS_COLLECTION)
      .findOne({ _id: id });
  }

  async findProviderBySlug(slug: string): Promise<ProviderDocument | null> {
    return this.db
      .collection<ProviderDocument>(PROVIDERS_COLLECTION)
      .findOne({ slug });
  }

  async findProviderByOpenRouterPrefix(
    prefix: string,
  ): Promise<ProviderDocument | null> {
    return this.db.collection<ProviderDocument>(PROVIDERS_COLLECTION).findOne({
      $or: [
        { slug: prefix },
        { "sourceKeys.openrouter": prefix },
        { "sourceKeys.openRouter": prefix },
      ],
    });
  }

  async findProvidersByIds(ids: ObjectId[]): Promise<ProviderDocument[]> {
    return this.db
      .collection<ProviderDocument>(PROVIDERS_COLLECTION)
      .find({ _id: { $in: ids } })
      .toArray();
  }

  // ── Superadmin CRUD ─────────────────────────────────────────────

  async createModel(input: CreateModelInput): Promise<ModelDocument> {
    const now = new Date();
    const doc: Omit<ModelDocument, "_id"> = {
      providerId: new ObjectId(input.providerId),
      identifier: input.identifier,
      displayName: input.displayName,
      capabilities: input.capabilities,
      contextWindow: input.contextWindow,
      pricing: input.pricing,
      pricingByModality: input.pricingByModality,
      leaderboardScores: input.leaderboardScores,
      latency: input.latency,
      deploymentOptions: input.deploymentOptions,
      compliance: input.compliance,
      modelCategory: input.modelCategory ?? "llm_text",
      artificialAnalysis: input.artificialAnalysis,
      status: input.status ?? "active",
      dataQuality: input.dataQuality ?? "unverified",
      releasedAt: input.releasedAt ? new Date(input.releasedAt) : undefined,
      createdAt: now,
      updatedAt: now,
    };

    const result = await this.db
      .collection(STAGED_MODELS_COLLECTION)
      .insertOne(doc);

    return { _id: result.insertedId, ...doc } as ModelDocument;
  }

  async updateModel(
    id: ObjectId,
    input: UpdateModelInput,
  ): Promise<ModelDocument | null> {
    const updates: Record<string, unknown> = { updatedAt: new Date() };

    if (input.displayName !== undefined) updates.displayName = input.displayName;
    if (input.description !== undefined) updates.description = input.description;
    if (input.capabilities !== undefined) updates.capabilities = input.capabilities;
    if (input.contextWindow !== undefined) updates.contextWindow = input.contextWindow;
    if (input.pricing !== undefined) updates.pricing = input.pricing;
    if (input.pricingByModality !== undefined) updates.pricingByModality = input.pricingByModality;
    if (input.leaderboardScores !== undefined) updates.leaderboardScores = input.leaderboardScores;
    if (input.latency !== undefined) updates.latency = input.latency;
    if (input.deploymentOptions !== undefined) updates.deploymentOptions = input.deploymentOptions;
    if (input.compliance !== undefined) updates.compliance = input.compliance;
    if (input.modelCategory !== undefined) updates.modelCategory = input.modelCategory;
    if (input.artificialAnalysis !== undefined) updates.artificialAnalysis = input.artificialAnalysis;
    if (input.openRouter !== undefined) updates.openRouter = input.openRouter;
    if (input.status !== undefined) updates.status = input.status;
    if (input.dataQuality !== undefined) updates.dataQuality = input.dataQuality;

    return this.db
      .collection<ModelDocument>(STAGED_MODELS_COLLECTION)
      .findOneAndUpdate(
        { _id: id },
        { $set: updates },
        { returnDocument: "after" },
      );
  }

  async deprecateModel(id: ObjectId): Promise<ModelDocument | null> {
    return this.db
      .collection<ModelDocument>(STAGED_MODELS_COLLECTION)
      .findOneAndUpdate(
        { _id: id },
        { $set: { status: "deprecated", deprecatedAt: new Date(), updatedAt: new Date() } },
        { returnDocument: "after" },
      );
  }

  async updateProvider(
    id: ObjectId,
    input: UpdateProviderInput,
  ): Promise<ProviderDocument | null> {
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (input.name !== undefined) updates.name = input.name;
    if (input.website !== undefined) updates.website = input.website;
    if (input.regions !== undefined) updates.regions = input.regions;
    if (input.dataProcessingLocations !== undefined) {
      updates.dataProcessingLocations = input.dataProcessingLocations;
    }
    if (input.complianceCertifications !== undefined) {
      updates.complianceCertifications = input.complianceCertifications;
    }
    if (input.termsUrl !== undefined) updates.termsUrl = input.termsUrl;

    return this.db
      .collection<ProviderDocument>(PROVIDERS_COLLECTION)
      .findOneAndUpdate({ _id: id }, { $set: updates }, { returnDocument: "after" });
  }
}
