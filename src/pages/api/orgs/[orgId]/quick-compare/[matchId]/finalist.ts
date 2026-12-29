import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import {
  jsonResponse,
  parseObjectId,
  trialErrorResponse,
  trialService,
  withQuickCompareAuth,
} from "../../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare-http";
import { serializeQuickCompare } from "../../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare.service";

export const prerender = false;

/** Keeps a model of the comparison as a finalist, or drops it. Body: { inferenceId, finalist: boolean }. */
export async function POST(context: APIContext): Promise<Response> {
  const auth = await withQuickCompareAuth(context, "quickCompare.run");
  if (auth instanceof Response) return auth;
  const trialId = parseObjectId(context.params.matchId, "matchId");
  if (trialId instanceof Response) return trialId;

  const body = (await context.request.json().catch(() => null)) as { inferenceId?: unknown; finalist?: unknown } | null;
  const inferenceId = typeof body?.inferenceId === "string" ? body.inferenceId.trim() : "";
  if (!inferenceId || typeof body?.finalist !== "boolean") {
    return jsonResponse({ error: "inferenceId and finalist (true or false) are required", code: "VALIDATION_ERROR" }, 400);
  }
  try {
    const trial = await trialService(auth.db, auth.orgId, auth).setFinalist(
      trialId,
      { inferenceId, finalist: body.finalist },
      { headers: context.request.headers, actorId: new ObjectId(auth.session.user.id) },
    );
    return jsonResponse({ trial: serializeQuickCompare(trial) });
  } catch (err) {
    return trialErrorResponse(err);
  }
}
