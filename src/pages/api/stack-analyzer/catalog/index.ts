/**
 * GET /api/stack-analyzer/catalog – provider and model catalog.
 * Mock data aligned with backend skeleton (req 11, 13). Replace with real backend.
 */
import type { APIRoute } from "astro";
import type { CatalogResponse, ProviderEntry, ModelEntry } from "../../../../lib/stack-analyzer-types.js";

export const prerender = false;

const OPENAI_PROVIDER: ProviderEntry = {
  provider_id: "openai",
  name: "OpenAI",
  sla_availability: 0.9995,
  regions: ["us", "eu"],
  compliance: ["SOC2", "ISO27001"],
};

const AWS_PROVIDER: ProviderEntry = {
  provider_id: "aws_bedrock",
  name: "AWS Bedrock",
  sla_availability: 0.999,
  regions: ["us-east-1", "eu-west-1"],
  compliance: ["SOC2", "HIPAA"],
};

const MOCK_PROVIDERS: ProviderEntry[] = [OPENAI_PROVIDER, AWS_PROVIDER];

const MOCK_MODELS: ModelEntry[] = [
  {
    model_id: "gpt-4.1",
    provider_id: "openai",
    context_window: 128_000,
    modalities: ["text", "vision"],
    max_output_tokens: 16_384,
    supports_tools: true,
    pricing_output_per_1m: 15.0,
    provider: OPENAI_PROVIDER,
  },
  {
    model_id: "claude-3",
    provider_id: "aws_bedrock",
    context_window: 200_000,
    modalities: ["text"],
    max_output_tokens: 100_000,
    supports_tools: false,
    pricing_output_per_1m: 25.0,
    provider: AWS_PROVIDER,
  },
];

export const GET: APIRoute = async () => {
  const body: CatalogResponse = {
    providers: MOCK_PROVIDERS,
    models: MOCK_MODELS,
  };
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
};
