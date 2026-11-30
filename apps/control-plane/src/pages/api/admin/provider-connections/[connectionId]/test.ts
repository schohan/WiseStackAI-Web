import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  ProviderConnectionTestError,
  testStoredProviderConnection,
} from "../../../../../lib/features/model-ingestion/workflows/source-management/provider-connection-health";
import { ProviderConnectionNotFoundError } from "../../../../../lib/features/model-ingestion/workflows/source-management/provider-connection.schema";
import { requireAuth, requireSuperadmin } from "../../../../../lib/middleware";

export const prerender = false;

export async function POST({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const forbidden = await requireSuperadmin(db, session.user.id);
  if (forbidden instanceof Response) return forbidden;

  try {
    return Response.json(await testStoredProviderConnection(db, params.connectionId ?? ""));
  } catch (err) {
    if (err instanceof ProviderConnectionTestError) {
      return Response.json({ error: err.message, code: err.code }, { status: err.status });
    }
    if (err instanceof ProviderConnectionNotFoundError) {
      return Response.json({ error: "Provider source not found.", code: "NOT_FOUND" }, { status: 404 });
    }
    console.error("[provider-connections/test] Could not read provider source", err);
    return Response.json({ error: "Could not test the source.", code: "INTERNAL_ERROR" }, { status: 500 });
  }
}
