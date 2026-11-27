import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../../lib/middleware";
import {
  ExecutionPlaneAdminClient,
  ExecutionPlaneAdminError,
} from "../../../../../lib/modules/admin/execution-plane-admin.client";
import {
  ExecutionPlaneConsoleError,
  prepareInvoke,
} from "../../../../../lib/modules/admin/execution-plane-console";
import {
  attachMissingSynthesisCredentialsFromDb,
  redactApiKeys,
} from "../../../../../lib/modules/admin/synthesis-console-credentials";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function authorize(request: Request): Promise<Response | null> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;
  return null;
}

export async function GET({ request }: APIContext): Promise<Response> {
  const denied = await authorize(request);
  if (denied) return denied;
  const client = new ExecutionPlaneAdminClient();
  return jsonResponse({ baseUrl: client.url });
}

export async function POST({ request }: APIContext): Promise<Response> {
  const denied = await authorize(request);
  if (denied) return denied;

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON", code: "invalid_json" }, 400);
  }
  if (typeof payload !== "object" || payload === null) {
    return jsonResponse({ error: "Invalid JSON", code: "invalid_json" }, 400);
  }

  const client = new ExecutionPlaneAdminClient();
  try {
    const prepared = prepareInvoke(payload as { operationId: unknown; pathParams?: unknown; body?: unknown });
    const outbound =
      prepared.operationId === "synthesis-run" && prepared.body
        ? await attachMissingSynthesisCredentialsFromDb(getMongoDb(), prepared.body)
        : prepared.body;
    const upstream = await client.exchange(prepared.method, prepared.path, outbound);
    return jsonResponse({
      baseUrl: client.url,
      exchange: {
        method: prepared.method,
        path: prepared.path,
        status: upstream.status,
        durationMs: upstream.durationMs,
        requestBody: outbound ? redactApiKeys(outbound) : null,
        responseBody: upstream.body,
      },
    });
  } catch (err) {
    if (err instanceof ExecutionPlaneConsoleError) {
      return jsonResponse({ error: err.message, code: err.code }, 400);
    }
    if (err instanceof ExecutionPlaneAdminError) {
      return jsonResponse({ error: err.message, baseUrl: client.url }, 502);
    }
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
