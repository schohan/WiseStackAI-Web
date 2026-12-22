import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import { BenchmarkService } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.service";
import { BenchmarkNotFoundError } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.schema";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

const TRACE_EVENT_TYPES = [
  "tool_call",
  "tool_result",
  "agent_message",
  "error",
  "state_update",
] as const;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ params, request, url }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const permission = await requirePermission(db, session.user.id, orgId, "benchmark.read");
  if (permission instanceof Response) return permission;

  const benchmarkId = params.benchmarkId;
  if (!benchmarkId || !ObjectId.isValid(benchmarkId)) {
    return jsonResponse({ error: "Invalid benchmark ID", code: "VALIDATION_ERROR" }, 400);
  }
  const modelId = url.searchParams.get("modelId");
  const metadataKey = url.searchParams.get("metadataKey") ?? undefined;
  const eventType = url.searchParams.get("eventType") ?? undefined;
  if (
    (modelId && !ObjectId.isValid(modelId)) ||
    (metadataKey && !isSafeFieldPath(metadataKey)) ||
    (metadataKey && url.searchParams.get("metadataValue") == null) ||
    (eventType && !TRACE_EVENT_TYPES.includes(eventType as (typeof TRACE_EVENT_TYPES)[number]))
  ) {
    return jsonResponse({ error: "Invalid trace filter", code: "VALIDATION_ERROR" }, 400);
  }

  const skip = Math.max(0, Number.parseInt(url.searchParams.get("skip") ?? "0", 10) || 0);
  const limit = Math.min(500, Math.max(1, Number.parseInt(url.searchParams.get("limit") ?? "100", 10) || 100));
  try {
    const { traces, total } = await new BenchmarkService(db, orgId).getTraceEvents(
      new ObjectId(benchmarkId),
      skip,
      limit,
      {
        ...(modelId ? { modelId: new ObjectId(modelId) } : {}),
        ...(url.searchParams.getAll("tag").length ? { tags: url.searchParams.getAll("tag") } : {}),
        ...(metadataKey ? {
          metadataKey,
          metadataValue: url.searchParams.get("metadataValue") ?? undefined,
        } : {}),
        ...(url.searchParams.get("status") ? { status: url.searchParams.get("status")! } : {}),
        ...(eventType ? {
          eventType: eventType as (typeof TRACE_EVENT_TYPES)[number],
        } : {}),
      },
    );
    return jsonResponse({ traces, total, skip, limit });
  } catch (error) {
    if (error instanceof BenchmarkNotFoundError) {
      return jsonResponse({ error: error.message, code: "NOT_FOUND" }, 404);
    }
    logger.error({ err: error }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}

function isSafeFieldPath(value: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_.]*$/.test(value);
}
