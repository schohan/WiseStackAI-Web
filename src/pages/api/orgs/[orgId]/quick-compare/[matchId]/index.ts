import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import {
  jsonResponse,
  parseObjectId,
  quickCompareView,
  trialErrorResponse,
  trialService,
  withQuickCompareAuth,
} from "../../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare-http";
import { serializeQuickCompare } from "../../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare.service";
import { jobStatus } from "../../../../../../lib/config";

export const prerender = false;

export async function GET(context: APIContext): Promise<Response> {
  const auth = await withQuickCompareAuth(context, "quickCompare.read");
  if (auth instanceof Response) return auth;

  const trialId = parseObjectId(context.params.matchId, "matchId");
  if (trialId instanceof Response) return trialId;

  try {
    const service = trialService(auth.db, auth.orgId, auth);
    const trial = await service.getQuickCompare(trialId, {
      headers: context.request.headers,
      actorId: new ObjectId(auth.session.user.id),
    });
    return jsonResponse({
      trial: await quickCompareView(auth, context.request.headers, trial),
      // How often the page re-checks a running match; updates are pushed sooner (see /events).
      pollIntervalMs: jobStatus.pollIntervalMs,
    });
  } catch (err) {
    return trialErrorResponse(err);
  }
}

export async function DELETE(context: APIContext): Promise<Response> {
  const auth = await withQuickCompareAuth(context, "quickCompare.run");
  if (auth instanceof Response) return auth;

  const trialId = parseObjectId(context.params.matchId, "matchId");
  if (trialId instanceof Response) return trialId;

  try {
    const service = trialService(auth.db, auth.orgId, auth);
    const trial = await service.cancelQuickCompare(trialId, {
      headers: context.request.headers,
      actorId: new ObjectId(auth.session.user.id),
    });
    return jsonResponse({ trial: serializeQuickCompare(trial) });
  } catch (err) {
    return trialErrorResponse(err);
  }
}
