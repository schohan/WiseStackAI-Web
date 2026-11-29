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
import { withPromptProvenance } from "../../../../../../lib/modules/prompts/prompt-http";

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
      trial: await withPromptProvenance(
        auth.db,
        auth.orgId,
        auth.session.user.id,
        context.request.headers,
        serializeQuickCompare(trial),
      ),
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
