import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import {
  jsonResponse,
  parseObjectId,
  trialErrorResponse,
  trialService,
  withTrialAuth,
} from "../../../../../../../lib/modules/model-trials/trial-http";
import { serializeTrial } from "../../../../../../../lib/modules/model-trials/model-trial.service";

export const prerender = false;

export async function POST(context: APIContext): Promise<Response> {
  const auth = await withTrialAuth(context, "trial.run");
  if (auth instanceof Response) return auth;

  const trialId = parseObjectId(context.params.trialId, "trialId");
  if (trialId instanceof Response) return trialId;

  let body: Record<string, unknown>;
  try {
    body = (await context.request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  const inferenceId =
    typeof body.inferenceId === "string" ? body.inferenceId.trim() : "";
  if (!inferenceId) {
    return jsonResponse(
      { error: "inferenceId is required", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const evaluationId =
    typeof body.evaluationId === "string" && body.evaluationId.trim()
      ? body.evaluationId.trim()
      : undefined;

  try {
    const service = trialService(auth.db, auth.orgId);
    const result = await service.setWinner(
      trialId,
      { inferenceId, evaluationId },
      {
        headers: context.request.headers,
        actorId: new ObjectId(auth.session.user.id),
      },
    );
    return jsonResponse({
      trial: serializeTrial(result.trial),
      shortlistStatus: result.shortlistStatus,
      evaluationId: result.evaluationId,
      winnerModelId: result.winnerModelId,
    });
  } catch (err) {
    return trialErrorResponse(err);
  }
}
