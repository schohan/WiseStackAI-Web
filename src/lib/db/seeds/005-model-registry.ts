import type { Db } from "mongodb";
import type { Seed } from "./001-rbac.js";
import {
  PROVIDERS_COLLECTION,
  STAGED_MODELS_COLLECTION,
  type ModelPricing,
  type ModelCompliance,
  type ModelBenchmarks,
} from "../../features/model-registry/workflows/catalog/model-registry.schema.js";

interface ProviderSeed {
  name: string;
  slug: string;
  apiBaseUrl: string;
  authMethod: string;
  regions: string[];
  dataProcessingLocations: string[];
  complianceCertifications: string[];
  termsUrl: string;
  status: "active" | "inactive";
}

interface ModelSeed {
  providerSlug: string;
  identifier: string;
  displayName: string;
  capabilities: string[];
  contextWindow: number;
  pricing: ModelPricing;
  benchmarks: ModelBenchmarks;
  deploymentOptions: string[];
  compliance: ModelCompliance;
  status: "active" | "deprecated" | "preview" | "inactive";
  dataQuality: "complete" | "partial" | "unverified";
  releasedAt?: Date;
}

const PROVIDERS: ProviderSeed[] = [
  {
    name: "OpenAI",
    slug: "openai",
    apiBaseUrl: "https://api.openai.com/v1",
    authMethod: "bearer",
    regions: ["us-east", "us-west", "eu-west"],
    dataProcessingLocations: ["US", "EU"],
    complianceCertifications: ["SOC2", "GDPR", "CCPA"],
    termsUrl: "https://openai.com/policies/terms-of-use",
    status: "active",
  },
  {
    name: "Anthropic",
    slug: "anthropic",
    apiBaseUrl: "https://api.anthropic.com/v1",
    authMethod: "api-key",
    regions: ["us-east", "eu-west"],
    dataProcessingLocations: ["US"],
    complianceCertifications: ["SOC2", "GDPR"],
    termsUrl: "https://www.anthropic.com/policies/terms-of-service",
    status: "active",
  },
  {
    name: "Google (Gemini)",
    slug: "google-gemini",
    apiBaseUrl: "https://generativelanguage.googleapis.com/v1",
    authMethod: "api-key",
    regions: ["us-central", "us-east", "eu-west", "asia-east"],
    dataProcessingLocations: ["US", "EU", "Asia"],
    complianceCertifications: ["SOC2", "GDPR", "HIPAA", "ISO27001"],
    termsUrl: "https://ai.google.dev/gemini-api/terms",
    status: "active",
  },
  {
    name: "Meta (Llama)",
    slug: "meta-llama",
    apiBaseUrl: "https://llama-api.meta.com/v1",
    authMethod: "bearer",
    regions: ["us-east", "us-west"],
    dataProcessingLocations: ["US"],
    complianceCertifications: ["SOC2"],
    termsUrl: "https://ai.meta.com/llama/license/",
    status: "active",
  },
  {
    name: "Mistral AI",
    slug: "mistral",
    apiBaseUrl: "https://api.mistral.ai/v1",
    authMethod: "bearer",
    regions: ["eu-west", "us-east"],
    dataProcessingLocations: ["EU", "US"],
    complianceCertifications: ["SOC2", "GDPR"],
    termsUrl: "https://mistral.ai/terms-of-service",
    status: "active",
  },
  {
    name: "Cohere",
    slug: "cohere",
    apiBaseUrl: "https://api.cohere.com/v1",
    authMethod: "bearer",
    regions: ["us-east", "us-west", "eu-west"],
    dataProcessingLocations: ["US", "EU", "Canada"],
    complianceCertifications: ["SOC2", "GDPR"],
    termsUrl: "https://cohere.com/terms-of-use",
    status: "active",
  },
  {
    name: "AWS Bedrock",
    slug: "aws-bedrock",
    apiBaseUrl: "https://bedrock-runtime.us-east-1.amazonaws.com",
    authMethod: "aws-sigv4",
    regions: [
      "us-east-1",
      "us-west-2",
      "eu-west-1",
      "ap-southeast-1",
      "ap-northeast-1",
    ],
    dataProcessingLocations: ["US", "EU", "Asia"],
    complianceCertifications: [
      "SOC2",
      "GDPR",
      "HIPAA",
      "ISO27001",
      "FedRAMP",
    ],
    termsUrl: "https://aws.amazon.com/service-terms/",
    status: "active",
  },
  {
    name: "Azure OpenAI",
    slug: "azure-openai",
    apiBaseUrl: "https://{deployment}.openai.azure.com/openai",
    authMethod: "api-key",
    regions: [
      "eastus",
      "westus",
      "westeurope",
      "southeastasia",
      "japaneast",
    ],
    dataProcessingLocations: ["US", "EU", "Asia"],
    complianceCertifications: [
      "SOC2",
      "GDPR",
      "HIPAA",
      "ISO27001",
      "FedRAMP",
    ],
    termsUrl: "https://www.microsoft.com/licensing/terms",
    status: "active",
  },
];

const MODELS: ModelSeed[] = [
  // ── OpenAI ──────────────────────────────────────────────
  {
    providerSlug: "openai",
    identifier: "gpt-4o",
    displayName: "GPT-4o",
    capabilities: ["chat", "code", "vision", "function-calling"],
    contextWindow: 128_000,
    pricing: { input1kTokens: 0.0025, output1kTokens: 0.01, currency: "USD" },
    benchmarks: { mmlu: 88.7, humanEval: 90.2 },
    deploymentOptions: ["api", "azure"],
    compliance: {
      hipaa: true,
      gdpr: true,
      soc2: true,
      dataResidency: ["US", "EU"],
    },
    status: "active",
    dataQuality: "complete",
    releasedAt: new Date("2024-05-13"),
  },
  {
    providerSlug: "openai",
    identifier: "gpt-4o-mini",
    displayName: "GPT-4o Mini",
    capabilities: ["chat", "code", "vision", "function-calling"],
    contextWindow: 128_000,
    pricing: {
      input1kTokens: 0.00015,
      output1kTokens: 0.0006,
      currency: "USD",
    },
    benchmarks: { mmlu: 82.0, humanEval: 87.0 },
    deploymentOptions: ["api", "azure"],
    compliance: {
      hipaa: true,
      gdpr: true,
      soc2: true,
      dataResidency: ["US", "EU"],
    },
    status: "active",
    dataQuality: "complete",
    releasedAt: new Date("2024-07-18"),
  },
  {
    providerSlug: "openai",
    identifier: "o1",
    displayName: "o1",
    capabilities: ["chat", "code", "reasoning"],
    contextWindow: 200_000,
    pricing: { input1kTokens: 0.015, output1kTokens: 0.06, currency: "USD" },
    benchmarks: { mmlu: 91.8, humanEval: 92.4 },
    deploymentOptions: ["api"],
    compliance: {
      hipaa: true,
      gdpr: true,
      soc2: true,
      dataResidency: ["US"],
    },
    status: "active",
    dataQuality: "complete",
    releasedAt: new Date("2024-12-17"),
  },

  // ── Anthropic ───────────────────────────────────────────
  {
    providerSlug: "anthropic",
    identifier: "claude-3-5-sonnet",
    displayName: "Claude 3.5 Sonnet",
    capabilities: ["chat", "code", "vision", "function-calling"],
    contextWindow: 200_000,
    pricing: { input1kTokens: 0.003, output1kTokens: 0.015, currency: "USD" },
    benchmarks: { mmlu: 88.7, humanEval: 92.0 },
    deploymentOptions: ["api", "aws-bedrock", "google-vertex"],
    compliance: {
      hipaa: false,
      gdpr: true,
      soc2: true,
      dataResidency: ["US"],
    },
    status: "active",
    dataQuality: "complete",
    releasedAt: new Date("2024-10-22"),
  },
  {
    providerSlug: "anthropic",
    identifier: "claude-3-5-haiku",
    displayName: "Claude 3.5 Haiku",
    capabilities: ["chat", "code", "function-calling"],
    contextWindow: 200_000,
    pricing: { input1kTokens: 0.001, output1kTokens: 0.005, currency: "USD" },
    benchmarks: { mmlu: 75.2, humanEval: 88.1 },
    deploymentOptions: ["api", "aws-bedrock"],
    compliance: {
      hipaa: false,
      gdpr: true,
      soc2: true,
      dataResidency: ["US"],
    },
    status: "active",
    dataQuality: "complete",
    releasedAt: new Date("2024-11-04"),
  },
  {
    providerSlug: "anthropic",
    identifier: "claude-3-opus",
    displayName: "Claude 3 Opus",
    capabilities: ["chat", "code", "vision"],
    contextWindow: 200_000,
    pricing: { input1kTokens: 0.015, output1kTokens: 0.075, currency: "USD" },
    benchmarks: { mmlu: 86.8, humanEval: 84.9 },
    deploymentOptions: ["api"],
    compliance: {
      hipaa: false,
      gdpr: true,
      soc2: true,
      dataResidency: ["US"],
    },
    status: "active",
    dataQuality: "complete",
    releasedAt: new Date("2024-03-04"),
  },

  // ── Google (Gemini) ─────────────────────────────────────
  {
    providerSlug: "google-gemini",
    identifier: "gemini-2.0-flash",
    displayName: "Gemini 2.0 Flash",
    capabilities: ["chat", "code", "vision", "function-calling"],
    contextWindow: 1_000_000,
    pricing: {
      input1kTokens: 0.0001,
      output1kTokens: 0.0004,
      currency: "USD",
    },
    benchmarks: { mmlu: 84.0, humanEval: 89.0 },
    deploymentOptions: ["api", "google-vertex"],
    compliance: {
      hipaa: true,
      gdpr: true,
      soc2: true,
      dataResidency: ["US", "EU", "Asia"],
    },
    status: "active",
    dataQuality: "complete",
    releasedAt: new Date("2025-02-05"),
  },
  {
    providerSlug: "google-gemini",
    identifier: "gemini-1.5-pro",
    displayName: "Gemini 1.5 Pro",
    capabilities: ["chat", "code", "vision", "function-calling"],
    contextWindow: 2_000_000,
    pricing: {
      input1kTokens: 0.00125,
      output1kTokens: 0.005,
      currency: "USD",
    },
    benchmarks: { mmlu: 85.9, humanEval: 84.1 },
    deploymentOptions: ["api", "google-vertex"],
    compliance: {
      hipaa: true,
      gdpr: true,
      soc2: true,
      dataResidency: ["US", "EU", "Asia"],
    },
    status: "active",
    dataQuality: "complete",
    releasedAt: new Date("2024-05-14"),
  },

  // ── Meta (Llama) ────────────────────────────────────────
  {
    providerSlug: "meta-llama",
    identifier: "llama-3.1-405b",
    displayName: "Llama 3.1 405B",
    capabilities: ["chat", "code", "function-calling"],
    contextWindow: 128_000,
    pricing: { input1kTokens: 0.005, output1kTokens: 0.016, currency: "USD" },
    benchmarks: { mmlu: 87.3, humanEval: 89.0 },
    deploymentOptions: ["api", "on-prem", "aws-bedrock", "azure"],
    compliance: {
      hipaa: false,
      gdpr: true,
      soc2: false,
      dataResidency: ["US"],
    },
    status: "active",
    dataQuality: "partial",
    releasedAt: new Date("2024-07-23"),
  },
  {
    providerSlug: "meta-llama",
    identifier: "llama-3.1-70b",
    displayName: "Llama 3.1 70B",
    capabilities: ["chat", "code", "function-calling"],
    contextWindow: 128_000,
    pricing: { input1kTokens: 0.0009, output1kTokens: 0.0009, currency: "USD" },
    benchmarks: { mmlu: 82.0, humanEval: 80.5 },
    deploymentOptions: ["api", "on-prem", "aws-bedrock", "azure"],
    compliance: {
      hipaa: false,
      gdpr: true,
      soc2: false,
      dataResidency: ["US"],
    },
    status: "active",
    dataQuality: "partial",
    releasedAt: new Date("2024-07-23"),
  },
  {
    providerSlug: "meta-llama",
    identifier: "llama-3.1-8b",
    displayName: "Llama 3.1 8B",
    capabilities: ["chat", "code"],
    contextWindow: 128_000,
    pricing: {
      input1kTokens: 0.0001,
      output1kTokens: 0.0001,
      currency: "USD",
    },
    benchmarks: { mmlu: 69.4, humanEval: 72.6 },
    deploymentOptions: ["api", "on-prem", "aws-bedrock", "azure"],
    compliance: {
      hipaa: false,
      gdpr: true,
      soc2: false,
      dataResidency: ["US"],
    },
    status: "active",
    dataQuality: "partial",
    releasedAt: new Date("2024-07-23"),
  },

  // ── Mistral AI ──────────────────────────────────────────
  {
    providerSlug: "mistral",
    identifier: "mistral-large",
    displayName: "Mistral Large",
    capabilities: ["chat", "code", "function-calling"],
    contextWindow: 128_000,
    pricing: { input1kTokens: 0.002, output1kTokens: 0.006, currency: "USD" },
    benchmarks: { mmlu: 84.0, humanEval: 82.0 },
    deploymentOptions: ["api", "aws-bedrock", "azure"],
    compliance: {
      hipaa: false,
      gdpr: true,
      soc2: true,
      dataResidency: ["EU", "US"],
    },
    status: "active",
    dataQuality: "complete",
    releasedAt: new Date("2024-11-18"),
  },
  {
    providerSlug: "mistral",
    identifier: "mistral-medium",
    displayName: "Mistral Medium",
    capabilities: ["chat", "code"],
    contextWindow: 32_000,
    pricing: {
      input1kTokens: 0.0027,
      output1kTokens: 0.0081,
      currency: "USD",
    },
    benchmarks: { mmlu: 75.3, humanEval: 73.0 },
    deploymentOptions: ["api"],
    compliance: {
      hipaa: false,
      gdpr: true,
      soc2: true,
      dataResidency: ["EU"],
    },
    status: "deprecated",
    dataQuality: "complete",
    releasedAt: new Date("2023-12-11"),
  },
  {
    providerSlug: "mistral",
    identifier: "mistral-small",
    displayName: "Mistral Small",
    capabilities: ["chat", "code", "function-calling"],
    contextWindow: 32_000,
    pricing: {
      input1kTokens: 0.0002,
      output1kTokens: 0.0006,
      currency: "USD",
    },
    benchmarks: { mmlu: 72.2, humanEval: 70.0 },
    deploymentOptions: ["api", "aws-bedrock"],
    compliance: {
      hipaa: false,
      gdpr: true,
      soc2: true,
      dataResidency: ["EU"],
    },
    status: "active",
    dataQuality: "complete",
    releasedAt: new Date("2024-09-18"),
  },

  // ── Cohere ──────────────────────────────────────────────
  {
    providerSlug: "cohere",
    identifier: "command-r-plus",
    displayName: "Command R+",
    capabilities: ["chat", "rag", "function-calling"],
    contextWindow: 128_000,
    pricing: { input1kTokens: 0.003, output1kTokens: 0.015, currency: "USD" },
    benchmarks: { mmlu: 75.7, humanEval: 68.0 },
    deploymentOptions: ["api", "aws-bedrock", "azure"],
    compliance: {
      hipaa: false,
      gdpr: true,
      soc2: true,
      dataResidency: ["US", "EU", "Canada"],
    },
    status: "active",
    dataQuality: "complete",
    releasedAt: new Date("2024-04-04"),
  },
  {
    providerSlug: "cohere",
    identifier: "command-r",
    displayName: "Command R",
    capabilities: ["chat", "rag", "function-calling"],
    contextWindow: 128_000,
    pricing: {
      input1kTokens: 0.0005,
      output1kTokens: 0.0015,
      currency: "USD",
    },
    benchmarks: { mmlu: 68.2, humanEval: 56.0 },
    deploymentOptions: ["api", "aws-bedrock"],
    compliance: {
      hipaa: false,
      gdpr: true,
      soc2: true,
      dataResidency: ["US", "Canada"],
    },
    status: "active",
    dataQuality: "complete",
    releasedAt: new Date("2024-03-11"),
  },
];

async function seedProviders(db: Db): Promise<Map<string, unknown>> {
  const collection = db.collection(PROVIDERS_COLLECTION);
  const slugToId = new Map<string, unknown>();
  const now = new Date();

  for (const provider of PROVIDERS) {
    const existing = await collection.findOne({ slug: provider.slug });

    if (existing) {
      slugToId.set(provider.slug, existing._id);
      console.log(`  – Provider already exists: ${provider.name}`);
      continue;
    }

    const result = await collection.insertOne({
      ...provider,
      createdAt: now,
      updatedAt: now,
    });

    slugToId.set(provider.slug, result.insertedId);
    console.log(`  ✓ Seeded provider: ${provider.name}`);
  }

  return slugToId;
}

async function seedModels(
  db: Db,
  slugToProviderId: Map<string, unknown>,
): Promise<void> {
  const collection = db.collection(STAGED_MODELS_COLLECTION);
  const now = new Date();

  for (const model of MODELS) {
    const providerId = slugToProviderId.get(model.providerSlug);
    if (!providerId) {
      console.log(
        `  ✗ Skipping model ${model.identifier}: provider "${model.providerSlug}" not found`,
      );
      continue;
    }

    const existing = await collection.findOne({
      identifier: model.identifier,
      providerId,
    });

    if (existing) {
      console.log(`  – Model already exists: ${model.displayName}`);
      continue;
    }

    const { providerSlug: _, ...rest } = model;

    await collection.insertOne({
      ...rest,
      providerId,
      createdAt: now,
      updatedAt: now,
    });

    console.log(`  ✓ Seeded model: ${model.displayName}`);
  }
}

export const seed005ModelRegistry: Seed = {
  name: "model-registry",
  version: 5,
  async run(db: Db): Promise<void> {
    console.log("[seed-005] Seeding providers …");
    const slugToProviderId = await seedProviders(db);

    console.log("[seed-005] Seeding models …");
    await seedModels(db, slugToProviderId);

    const providerCount = await db
      .collection(PROVIDERS_COLLECTION)
      .countDocuments();
    const modelCount = await db
      .collection(STAGED_MODELS_COLLECTION)
      .countDocuments();

    console.log(
      `[seed-005] Done — ${providerCount} providers, ${modelCount} models in registry.`,
    );
  },
};
