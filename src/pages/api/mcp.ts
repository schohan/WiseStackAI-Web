import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../lib/db-config";
import { isApiKeyAuth, requireAuth } from "../../lib/middleware/auth";
import { assertApiAccessEnabled } from "../../lib/middleware/api-key-access";
import { handleMcpTransport } from "../../lib/mcp/server";
import type { ToolServices } from "../../lib/mcp/execute-tool";

export const prerender = false;

function jsonError(error: string, code: string, status: number): Response {
  return new Response(JSON.stringify({ error, code }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function handleMcpRequest(
  request: Request,
  services?: ToolServices,
): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  if (!isApiKeyAuth(session)) {
    return jsonError("MCP requires an organization API key", "MACHINE_AUTH_REQUIRED", 401);
  }

  const db = getMongoDb();
  const enabled = await assertApiAccessEnabled(db, session);
  if (enabled) return enabled;

  const actor = {
    orgId: new ObjectId(session.apiKey.organizationId),
    userId: new ObjectId(session.user.id),
    headers: request.headers,
  };
  return handleMcpTransport(request, db, actor, session, services);
}

export async function POST(context: APIContext): Promise<Response> {
  return handleMcpRequest(context.request);
}

export async function GET(context: APIContext): Promise<Response> {
  return handleMcpRequest(context.request);
}

export async function DELETE(context: APIContext): Promise<Response> {
  return handleMcpRequest(context.request);
}
