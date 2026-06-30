import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requireSuperadminOrNotFound } from "../../../../../lib/middleware";
import { AdminRegistryService } from "../../../../../lib/modules/model-registry/admin-registry.service";
import type { ModelFilters } from "../../../../../lib/modules/model-registry/model-registry.schema";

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
  const filters: ModelFilters = {};

  const search = url.searchParams.get("search");
  if (search) filters.search = search;

  const status = url.searchParams.get("status");
  if (
    status === "active" ||
    status === "deprecated" ||
    status === "preview" ||
    status === "inactive"
  ) {
    filters.status = status;
  }

  const provider = url.searchParams.get("provider");
  if (provider) filters.provider = provider;

  const limit = url.searchParams.get("limit");
  if (limit) filters.limit = Number(limit);

  const offset = url.searchParams.get("offset");
  if (offset) filters.offset = Number(offset);

  const capabilities = url.searchParams.getAll("capability");
  if (capabilities.length) filters.capabilities = capabilities;

  try {
    const service = new AdminRegistryService(db);
    const result = await service.listStagedModels(filters);
    return jsonResponse(result);
  } catch {
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
