import { ObjectId, type Db } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setupTestDb, teardownTestDb } from "../../../../../test/helpers/mongodb";
import { inferenceRowToRegistryModel } from "../../../../find/inference-model-selection";
import { modelReadsImages } from "../../../../model-image-input";
import { INFERENCE_MODELS_COLLECTION } from "../../../model-registry/workflows/catalog/inference-model.schema";
import { InferenceRegistryService } from "../../../model-registry/workflows/catalog/inference-registry.service";
import { STAGED_MODELS_COLLECTION } from "../../../model-registry/workflows/catalog/model-registry.schema";
import { modelsThatCannotReadImages } from "./quick-compare-attachment";

let db: Db;

beforeAll(async () => { db = await setupTestDb(); });
afterAll(teardownTestDb);

describe("Quick Compare image input", () => {
  it("agrees with the picker for legacy Vision tags, explicit inputs, and family-level tags", async () => {
    const grokIds = ["x-ai/grok-4.20", "x-ai/grok-4.20-multi-agent"];
    const textId = "example/text-only";
    const generatorId = "example/text-image-generator";
    const visionId = "example/vision";
    const familyId = new ObjectId();
    await db.collection(STAGED_MODELS_COLLECTION).insertOne({
      _id: familyId,
      artificialAnalysis: { modelSlug: "text-only" },
      capabilities: ["Vision"],
    });
    await db.collection(INFERENCE_MODELS_COLLECTION).insertMany([
      ...grokIds.map((id) => ({ id, capabilities: ["Chat", "Vision"], stagedModelId: new ObjectId().toString() })),
      {
        id: textId,
        capabilities: ["Chat", "Vision"],
        architecture: { modality: "text->text" },
      },
      {
        id: generatorId,
        input_modalities: ["text"],
        output_modalities: ["image"],
        stagedModelId: new ObjectId().toString(),
      },
      {
        data: { id: visionId, inputModalities: ["text", "image"] },
        aliases: ["example/old-vision"],
        stagedModelId: new ObjectId().toString(),
      },
    ]);

    const { models } = await new InferenceRegistryService(db).browseInferenceRegistry({});
    const selectableReaders = models.flatMap((row) => {
      const model = inferenceRowToRegistryModel(row);
      return model && modelReadsImages(model) ? [row.inferenceId] : [];
    });
    expect(await modelsThatCannotReadImages(db, [...grokIds, textId, generatorId, visionId, "example/old-vision", "example/missing"]))
      .toEqual([textId, generatorId, "example/missing"]);
    expect(selectableReaders.sort()).toEqual([...grokIds, visionId].sort());
    expect(models.find((model) => model.inferenceId === textId)?.outputModalities).toContain("Vision");
  });
});
