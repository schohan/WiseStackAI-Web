import { PROVIDERS_COLLECTION } from "../../features/model-registry/workflows/catalog/model-registry.schema.js";
import type { Migration } from "../migration-runner.js";

export const migration034AmazonBedrockLabel: Migration = {
  name: "amazon-bedrock-label",
  version: 34,
  async up(db) {
    await db.collection(PROVIDERS_COLLECTION).updateOne(
      { slug: "aws-bedrock", name: "AWS Bedrock" },
      { $set: { name: "Amazon Bedrock", updatedAt: new Date() } },
    );
  },
};
