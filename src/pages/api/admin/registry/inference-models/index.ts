import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requireSuperadminOrNotFound } from "../../../../../lib/middleware";
import { AdminRegistryService } from "../../../../../lib/features/model-registry/workflows/catalog/admin-registry.service";
import type { InferenceRegistryFilters } from "../../../../../lib/features/model-registry/workflows/catalog/inference-model.schema";
import { logger } from "../../../../../lib/shared/logger";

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
  const guard = await requireSuperadminOrNotFound(db, session.user.id);
  if (guard instanceof Response) return guard;

  const url = new URL(request.url);
  const filters: InferenceRegistryFilters = {};

  const search = url.searchParams.get("search");
  if (search) filters.search = search;

  const status = url.searchParams.get("status");
  if (status) filters.status = status;

  const limit = url.searchParams.get("limit");
  if (limit) filters.limit = Number(limit);

  const offset = url.searchParams.get("offset");
  if (offset) filters.offset = Number(offset);

  const capabilities = url.searchParams.getAll("capability");
  if (capabilities.length) filters.capabilities = capabilities;

  const providerPrefix = url.searchParams.get("providerPrefix");
  if (providerPrefix) filters.providerPrefix = providerPrefix;

  const sort = url.searchParams.get("sort");
  if (sort) filters.sort = sort;

  const order = url.searchParams.get("order");
  if (order === "asc" || order === "desc") filters.order = order;

  try {
    const service = new AdminRegistryService(db);
    if (url.searchParams.get("view") === "groups") {
      const result = await service.summarizeInferenceByProvider({
        search: filters.search,
        capabilities: filters.capabilities,
        providerPrefix: filters.providerPrefix,
      });
      return jsonResponse(result);
    }
    const result = await service.listInferenceModels(filters);
    return jsonResponse(result);
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
