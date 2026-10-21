import type { APIRoute } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { EvalJobResultsResponseSchema } from "../../../../../lib/modules/evaluation-backend-client/evaluation-backend.schema";
import {
  callbackResponse,
  openEvaluationForCallback,
  rejectUnlessInternalToken,
} from "../../../../../lib/features/evaluations/workflows/runs/evaluation-callbacks";

export const prerender = false;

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
  const parsed = EvalJobResultsResponseSchema.safeParse(body);
  if (!parsed.success || parsed.data.job_id !== runId) {
    return Response.json(
      { error: "schema_violation", contract: "EvaluationResult" },
      { status: 422 },
    );
  }

  const service = await openEvaluationForCallback(getMongoDb(), runId);
  if (!service) return Response.json({ error: "not_found" }, { status: 404 });
  const outcome = await service.applyResultCallback(new ObjectId(runId), parsed.data);
  return callbackResponse(outcome);
};
