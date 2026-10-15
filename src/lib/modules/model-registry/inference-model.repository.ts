import { type Db, ObjectId } from "mongodb";
import {
  INFERENCE_MODELS_COLLECTION,
  INFERENCE_SYNTHETIC_ID_PREFIX,
  type InferenceModelDocument,
} from "./inference-model.schema";

const FETCH_CAP = 15_000;

export class InferenceModelRepository {
  constructor(private db: Db) {}

  /** Full scan capped for registry merge; tune with indexes / server filters later. */
  async loadAllInferenceModels(): Promise<InferenceModelDocument[]> {
    return this.db
      .collection<InferenceModelDocument>(INFERENCE_MODELS_COLLECTION)
      .find({})
      .limit(FETCH_CAP)
      .toArray();
  }

  async findOneByOpenRouterId(
    openRouterId: string,
  ): Promise<InferenceModelDocument | null> {
    const col = this.db.collection<InferenceModelDocument>(
      INFERENCE_MODELS_COLLECTION,
    );

    if (openRouterId.startsWith(INFERENCE_SYNTHETIC_ID_PREFIX)) {
      const hex = openRouterId.slice(INFERENCE_SYNTHETIC_ID_PREFIX.length);
      if (ObjectId.isValid(hex)) {
        const byOid = await col.findOne({ _id: new ObjectId(hex) });
        if (byOid) return byOid;
      }
    }

    const idFields = [
      "id",
      "slug",
      "model_id",
      "modelId",
      "modelSlug",
      "openrouter_id",
      "openrouterId",
      "canonical_slug",
      "canonicalSlug",
    ];
    const nestedPrefixes = [
      "inferenceModel",
      "inference_model",
      "data",
      "openrouter",
      "openRouter",
    ];
    const slashIdx = openRouterId.indexOf("/");
    const providerSlug = slashIdx === -1 ? undefined : openRouterId.slice(0, slashIdx);
    const modelSlugTail = slashIdx === -1 ? undefined : openRouterId.slice(slashIdx + 1);

    return col.findOne({
      $or: [
        { aliases: openRouterId },
        ...idFields.map((field) => ({ [field]: openRouterId })),
        ...nestedPrefixes.flatMap((prefix) =>
          idFields.map((field) => ({ [`${prefix}.${field}`]: openRouterId })),
        ),
        ...(providerSlug && modelSlugTail
          ? [
              { providerSlug, modelSlug: modelSlugTail },
              { provider_slug: providerSlug, model_slug: modelSlugTail },
            ]
          : []),
      ],
    });
  }

  async insertInferenceModel(
    payload: Record<string, unknown>,
  ): Promise<ObjectId> {
    const now = new Date();
    const result = await this.db
      .collection<InferenceModelDocument>(INFERENCE_MODELS_COLLECTION)
      .insertOne({
        ...payload,
        createdAt: now,
        updatedAt: now,
      } as unknown as InferenceModelDocument);
    return result.insertedId;
  }

  async updateInferenceModelById(
    id: ObjectId,
    patch: Record<string, unknown>,
  ): Promise<InferenceModelDocument | null> {
    return this.db
      .collection<InferenceModelDocument>(INFERENCE_MODELS_COLLECTION)
      .findOneAndUpdate(
        { _id: id },
        { $set: { ...patch, updatedAt: new Date() } },
        { returnDocument: "after" },
      );
  }

  async deleteInferenceModelById(id: ObjectId): Promise<boolean> {
    const result = await this.db
      .collection<InferenceModelDocument>(INFERENCE_MODELS_COLLECTION)
      .deleteOne({ _id: id });
    return result.deletedCount === 1;
  }
}
