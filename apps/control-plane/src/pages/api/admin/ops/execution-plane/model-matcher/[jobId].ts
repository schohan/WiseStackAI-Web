import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../../../lib/middleware";
import { ExecutionPlaneAdminClient } from "../../../../../../lib/modules/admin/execution-plane-admin.client";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ request, params }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const jobId = params.jobId;
  if (!jobId) return jsonResponse({ error: "Missing jobId" }, 400);

  try {
    const client = new ExecutionPlaneAdminClient();
    const detail = await client.getModelMatcherJob(jobId);
    return jsonResponse({ executionPlane: detail });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load job";
    return jsonResponse({ error: message }, 502);
  }
}
