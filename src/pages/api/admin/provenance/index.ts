import type { APIContext } from "astro";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadminOrNotFound } from "../../../../lib/middleware";
import { parseProvenanceListQuery } from "../../../../lib/features/model-registry/workflows/catalog/provenance";
import { ProvenanceService } from "../../../../lib/features/model-registry/workflows/catalog/provenance.service";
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
  const guard = await requireSuperadminOrNotFound(db, session.user.id);
  if (guard instanceof Response) return guard;

  const query = parseProvenanceListQuery(new URL(request.url).searchParams);

  try {
    const page = await new ProvenanceService(db).getPage(query);
    return jsonResponse(page);
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
