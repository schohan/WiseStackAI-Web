import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";
import {
  BenchmarkInvalidStateError,
  BenchmarkNotFoundError,
} from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.schema";
import { BenchmarkService } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.service";
import { RunLimitError } from "../../../../../../lib/modules/run-limits/run-limits";

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

async function handle(
  { params, request }: APIContext,
  permission: "benchmark.read" | "benchmark.run",
  run: (service: BenchmarkService, benchmarkId: ObjectId, actorId: ObjectId) => Promise<void>,
): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const denied = await requirePermission(db, session.user.id, orgId, permission);
  if (denied instanceof Response) return denied;
  if (!params.benchmarkId || !ObjectId.isValid(params.benchmarkId)) {
    return json({ error: "Invalid benchmark ID", code: "VALIDATION_ERROR" }, 400);
  }
  const benchmarkId = new ObjectId(params.benchmarkId);
  const service = new BenchmarkService(db, orgId);
  try {
    await run(service, benchmarkId, new ObjectId(session.user.id));
    return json(await service.getScheduleView(benchmarkId));
  } catch (err) {
    if (err instanceof RunLimitError) return json({ error: err.message, code: err.code }, 400);
    if (err instanceof BenchmarkNotFoundError) return json({ error: err.message, code: "NOT_FOUND" }, 404);
    if (err instanceof BenchmarkInvalidStateError) return json({ error: err.message, code: "INVALID_STATE" }, 409);
    throw err;
  }
}

/** The benchmark's repeat runs (null when it has none), the limit on them, and the credits each uses. */
export async function GET(context: APIContext): Promise<Response> {
  return handle(context, "benchmark.read", async () => {});
}

/** Body: { frequency }. A run frequency turns repeat runs on or changes them; null turns them off. */
export async function PUT(context: APIContext): Promise<Response> {
  const body = (await context.request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || body.frequency === undefined) {
    return json({ error: "Send frequency: a run frequency, or null to turn repeat runs off", code: "VALIDATION_ERROR" }, 400);
  }
  return handle(context, "benchmark.run", (service, benchmarkId, actorId) =>
    service.setSchedule(benchmarkId, body.frequency, { actorId, headers: context.request.headers }),
  );
}
