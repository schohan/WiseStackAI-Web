import { loadPublishedDiscoveryCategories } from "../../../../lib/features/model-registry/workflows/catalog/discovery-config";
import type { APIContext } from "astro";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, resolveTenantContext } from "../../../../lib/middleware";
import { hasModelAccessRules } from "../../../../lib/find/model-access";
import { getModelAccess } from "../../../../lib/modules/model-access/model-access";
import { InferenceRegistryService } from "../../../../lib/features/model-registry/workflows/catalog/inference-registry.service";
import type { InferenceRegistryFilters } from "../../../../lib/features/model-registry/workflows/catalog/inference-model.schema";
import { logger } from "../../../../lib/shared/logger";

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

  const leaderboardScore = url.searchParams.get("leaderboardScore");
  if (leaderboardScore) {
    try {
      filters.leaderboardScores = JSON.parse(leaderboardScore) as Record<string, number>;
    } catch {
      // ignore
    }
  }

  const status = url.searchParams.get("status");
  if (status) filters.status = status;

  if (url.searchParams.get("multiHost") === "true") filters.multiHostOnly = true;

  const minHostingProviders = url.searchParams.get("minHostingProviders");
  if (minHostingProviders) filters.minHostingProviders = Number(minHostingProviders);

  const minUptime = url.searchParams.get("minUptime");
  if (minUptime) filters.minUptimePercent = Number(minUptime);

  const search = url.searchParams.get("search");
  if (search) filters.search = search;

  // `approvedFor=<orgId>` lists only the models that org's model access lists allow.
  const approvedFor = url.searchParams.get("approvedFor");
  if (approvedFor) {
    const orgId = await resolveTenantContext(db, { orgId: approvedFor }, session);
    if (orgId instanceof Response) return orgId;
    const access = await getModelAccess(db, orgId);
    if (hasModelAccessRules(access)) filters.modelAccess = access;
  }

  const sort = url.searchParams.get("sort");
  if (sort) filters.sort = sort;

  const order = url.searchParams.get("order");
  if (order === "asc" || order === "desc") filters.order = order;

  const limit = url.searchParams.get("limit");
  if (limit) filters.limit = Number(limit);

  const offset = url.searchParams.get("offset");
  if (offset) filters.offset = Number(offset);

  try {
    const categories = await loadPublishedDiscoveryCategories(db);
    const categoryId = url.searchParams.get("category");
    const taskId = url.searchParams.get("task");
    if (categoryId !== null || taskId !== null) {
      const category = categories.find((entry) => entry.id === categoryId);
      const tasks = category?.tasks.filter((entry) => taskId === null || entry.id === taskId);
      if (!tasks?.length) return jsonResponse({ error: "Discovery category or task is unavailable." }, 400);
      filters.discoveryTasks = tasks;
    }

    const service = new InferenceRegistryService(db);
    const result = await service.browseInferenceRegistry(filters, categories);
    return jsonResponse({
      models: result.models,
      facets: result.facets,
      discoveryCategories: categories,
      total: result.total,
      creators: result.creators,
      inferenceSourceCount: result.inferenceSourceCount,
      inferenceRecognizedCount: result.inferenceRecognizedCount,
    });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
