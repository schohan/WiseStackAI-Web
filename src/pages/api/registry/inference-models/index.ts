import type { APIContext } from "astro";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth } from "../../../../lib/middleware";
import { InferenceRegistryService } from "../../../../lib/modules/model-registry/inference-registry.service";
import type { InferenceRegistryFilters } from "../../../../lib/modules/model-registry/inference-model.schema";
import { EvaluationScenarioService } from "../../../../lib/modules/evaluation-scenarios/evaluation-scenario.service";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const url = new URL(request.url);
  const filters: InferenceRegistryFilters = {};

  const provider = url.searchParams.get("provider");
  if (provider) filters.providerPrefix = provider;

  const capability = url.searchParams.getAll("capability");
  if (capability.length) filters.capabilities = capability;

  const scenarioId = url.searchParams.get("scenario");
  if (scenarioId) {
    try {
      const scenario = await new EvaluationScenarioService(db).getScenario(scenarioId);
      filters.scenario = {
        id: scenario.id,
        title: scenario.title,
        category: scenario.category,
        inputType: scenario.inputType,
      };
    } catch {
      // Unknown scenario id — ignore the filter rather than fail the browse.
    }
  }

  const minContext = url.searchParams.get("minContext");
  if (minContext) filters.minContextWindow = Number(minContext);

  const maxPriceInput = url.searchParams.get("maxPriceInput");
  if (maxPriceInput) filters.maxPriceInput = Number(maxPriceInput);

  const maxPriceOutput = url.searchParams.get("maxPriceOutput");
  if (maxPriceOutput) filters.maxPriceOutput = Number(maxPriceOutput);

  const hipaa = url.searchParams.get("hipaa");
  const gdpr = url.searchParams.get("gdpr");
  const soc2 = url.searchParams.get("soc2");
  if (hipaa || gdpr || soc2) {
    filters.compliance = {};
    if (hipaa === "true") filters.compliance.hipaa = true;
    if (gdpr === "true") filters.compliance.gdpr = true;
    if (soc2 === "true") filters.compliance.soc2 = true;
  }

  const benchmark = url.searchParams.get("benchmark");
  if (benchmark) {
    try {
      filters.benchmarks = JSON.parse(benchmark) as Record<string, number>;
    } catch {
      // ignore
    }
  }

  const status = url.searchParams.get("status");
  if (status) filters.status = status;

  const search = url.searchParams.get("search");
  if (search) filters.search = search;

  const sort = url.searchParams.get("sort");
  if (sort) filters.sort = sort;

  const order = url.searchParams.get("order");
  if (order === "asc" || order === "desc") filters.order = order;

  const limit = url.searchParams.get("limit");
  if (limit) filters.limit = Number(limit);

  const offset = url.searchParams.get("offset");
  if (offset) filters.offset = Number(offset);

  try {
    const service = new InferenceRegistryService(db);
    const result = await service.browseInferenceRegistry(filters);
    return jsonResponse({
      models: result.models,
      total: result.total,
      inferenceSourceCount: result.inferenceSourceCount,
      inferenceRecognizedCount: result.inferenceRecognizedCount,
    });
  } catch {
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
