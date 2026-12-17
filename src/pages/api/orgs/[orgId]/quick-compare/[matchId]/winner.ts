import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import {
  jsonResponse,
  parseObjectId,
  trialErrorResponse,
  trialService,
  withQuickCompareAuth,
} from "../../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare-http";
import { choiceNameProblem } from "../../../../../../lib/quick-compare-rules";
import { serializeQuickCompare } from "../../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare.service";

export const prerender = false;

export async function POST(context: APIContext): Promise<Response> {
  const auth = await withQuickCompareAuth(context, "quickCompare.run");
  if (auth instanceof Response) return auth;

  const trialId = parseObjectId(context.params.matchId, "matchId");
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

  const name = typeof body.name === "string" ? body.name : "";
  const nameProblem = choiceNameProblem(name);
  if (nameProblem) {
    return jsonResponse({ error: nameProblem, code: "VALIDATION_ERROR" }, 400);
  }
  const note = typeof body.note === "string" ? body.note : undefined;

  const benchmarkId =
    typeof body.benchmarkId === "string" && body.benchmarkId.trim()
      ? body.benchmarkId.trim()
      : undefined;
  const runId =
    typeof body.runId === "string" && body.runId.trim() ? body.runId.trim() : undefined;

  try {
    const service = trialService(auth.db, auth.orgId, auth);
    const result = await service.setWinner(
      trialId,
      { inferenceId, name, note, benchmarkId, runId },
      {
        headers: context.request.headers,
        actorId: new ObjectId(auth.session.user.id),
      },
    );
    return jsonResponse({
      trial: serializeQuickCompare(result.trial),
      shortlistStatus: result.shortlistStatus,
      benchmarkId: result.benchmarkId,
      winnerModelId: result.winnerModelId,
    });
  } catch (err) {
    return trialErrorResponse(err);
  }
}
