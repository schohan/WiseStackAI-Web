import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import {
  jsonResponse,
  parseObjectId,
  trialErrorResponse,
  trialService,
  withQuickCompareAuth,
} from "../../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare-http";
import { readMustHaves } from "../../../../../../lib/must-haves";
import { serializeQuickCompare } from "../../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare.service";

export const prerender = false;

/** Sets the comparison's must-haves. Body: { maxAvgLatencyMs, perRequestUsd }; null or left out is no limit. */
export async function POST(context: APIContext): Promise<Response> {
  const auth = await withQuickCompareAuth(context, "quickCompare.run");
  if (auth instanceof Response) return auth;
  const trialId = parseObjectId(context.params.matchId, "matchId");
  if (trialId instanceof Response) return trialId;

  const mustHaves = readMustHaves(await context.request.json().catch(() => null));
  if (!mustHaves) {
    return jsonResponse({ error: "maxAvgLatencyMs and perRequestUsd must be numbers above 0, or null", code: "VALIDATION_ERROR" }, 400);
  }
  try {
    const trial = await trialService(auth.db, auth.orgId, auth).setMustHaves(trialId, mustHaves, {
      headers: context.request.headers,
      actorId: new ObjectId(auth.session.user.id),
    });
    return jsonResponse({ trial: serializeQuickCompare(trial) });
  } catch (err) {
    return trialErrorResponse(err);
  }
}
