import type { APIRoute } from "astro";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getMongoDb } from "../../../../../lib/db-config";
import { TraceEventSchema } from "../../../../../lib/modules/cross-service-contracts/trace-event";
import {
  callbackResponse,
  openEvaluationForCallback,
  rejectUnlessInternalToken,
} from "../../../../../lib/features/evaluations/workflows/runs/evaluation-callbacks";

export const prerender = false;

const TraceBatchSchema = z.object({ events: z.array(TraceEventSchema) }).strict();

export const POST: APIRoute = async ({ request, params }) => {
  const denied = rejectUnlessInternalToken(request);
  if (denied) return denied;
  const runId = params.runId;
  if (!runId) return Response.json({ error: "not_found" }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
  const parsed = TraceBatchSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "schema_violation", contract: "TraceEvent" }, { status: 422 });
  }

  const service = await openEvaluationForCallback(getMongoDb(), runId);
  if (!service) return Response.json({ error: "not_found" }, { status: 404 });
  const outcome = await service.applyTraceCallback(new ObjectId(runId), parsed.data.events);
  return callbackResponse(outcome);
};
