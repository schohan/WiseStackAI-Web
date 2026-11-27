import type { APIRoute } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { parseExecutionStatusUpdate } from "../../../../../lib/modules/cross-service-contracts/execution-status-update";
import { ContractValidationError } from "../../../../../lib/modules/cross-service-contracts/errors";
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

  let update;
  try {
    update = parseExecutionStatusUpdate(body);
  } catch (err) {
    if (err instanceof ContractValidationError) {
      return Response.json(
        { error: "schema_violation", contract: err.contract },
        { status: 422 },
      );
    }
    throw err;
  }
  if (update.run_id !== runId) {
    return Response.json({ error: "run_id_mismatch" }, { status: 422 });
  }

  const service = await openEvaluationForCallback(getMongoDb(), runId);
  if (!service) return Response.json({ error: "not_found" }, { status: 404 });
  const outcome = await service.applyStatusCallback(new ObjectId(runId), update);
  return callbackResponse(outcome);
};
