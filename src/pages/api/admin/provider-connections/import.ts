import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import { ProviderConnectionValidationError } from "../../../../lib/features/model-ingestion/workflows/source-management/provider-connection.schema";
import { ProviderConnectionService } from "../../../../lib/features/model-ingestion/workflows/source-management/provider-connection.service";
import { ProviderSourceImportService } from "../../../../lib/features/model-ingestion/workflows/source-management/provider-source-import.service";
import { logger } from "../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  try {
    const ctx = {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    };
    if (body && typeof body === "object" && "document" in body && "mode" in body && !("providers" in body)) {
      const importer = new ProviderSourceImportService(db);
      if (body.mode === "preview") return jsonResponse(await importer.preview(body.document));
      if (body.mode === "apply") {
        const selection = "selection" in body ? body.selection : undefined;
        return jsonResponse(await importer.apply(body.document, selection, ctx));
      }
      throw new ProviderConnectionValidationError("Import mode must be preview or apply");
    }
    const result = await new ProviderConnectionService(db).importConnections(body, ctx);
    return jsonResponse(result);
  } catch (err) {
    if (err instanceof ProviderConnectionValidationError) {
      return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    logger.error({ err }, "[provider-connections] import");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
