import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import {
  jsonResponse,
  parseObjectId,
  trialErrorResponse,
  trialService,
  withModelMatcherAuth,
} from "../../../../../../lib/features/model-matcher/workflows/matcher/model-matcher-http";
import { serializeModelMatcher } from "../../../../../../lib/features/model-matcher/workflows/matcher/model-matcher.service";
import type {
  ModelMatcherJudgmentPreference,
  ModelMatcherJudgmentRater,
  ModelMatcherJudgmentStars,
} from "../../../../../../lib/features/model-matcher/workflows/matcher/model-matcher.schema";

export const prerender = false;

export async function POST(context: APIContext): Promise<Response> {
  const auth = await withModelMatcherAuth(context, "modelMatcher.run");
  if (auth instanceof Response) return auth;

  const trialId = parseObjectId(context.params.matchId, "matchId");
  if (trialId instanceof Response) return trialId;

  let body: Record<string, unknown>;
  try {
    body = (await context.request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  const leftInferenceId =
    typeof body.leftInferenceId === "string" ? body.leftInferenceId.trim() : "";
  const rightInferenceId =
    typeof body.rightInferenceId === "string" ? body.rightInferenceId.trim() : "";
  const preference = body.preference as ModelMatcherJudgmentPreference;
  const rater =
    typeof body.rater === "string"
      ? (body.rater as ModelMatcherJudgmentRater)
      : undefined;
  const stars =
    body.stars && typeof body.stars === "object"
      ? (body.stars as ModelMatcherJudgmentStars)
      : undefined;

  if (!leftInferenceId || !rightInferenceId) {
    return jsonResponse(
      {
        error: "leftInferenceId and rightInferenceId are required",
        code: "VALIDATION_ERROR",
      },
      400,
    );
  }

  try {
    const service = trialService(auth.db, auth.orgId, auth);
    const trial = await service.addJudgment(
      trialId,
      {
        leftInferenceId,
        rightInferenceId,
        preference,
        stars,
        rater,
      },
      {
        headers: context.request.headers,
        actorId: new ObjectId(auth.session.user.id),
      },
    );
    return jsonResponse({ trial: serializeModelMatcher(trial) });
  } catch (err) {
    return trialErrorResponse(err);
  }
}
