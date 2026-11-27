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
import { withPromptProvenance } from "../../../../../../lib/modules/prompts/prompt-http";

export const prerender = false;

export async function GET(context: APIContext): Promise<Response> {
  const auth = await withModelMatcherAuth(context, "modelMatcher.read");
  if (auth instanceof Response) return auth;

  const trialId = parseObjectId(context.params.matchId, "matchId");
  if (trialId instanceof Response) return trialId;

  try {
    const service = trialService(auth.db, auth.orgId, auth);
    const trial = await service.getModelMatcher(trialId, {
      headers: context.request.headers,
      actorId: new ObjectId(auth.session.user.id),
    });
    return jsonResponse({
      trial: await withPromptProvenance(
        auth.db,
        auth.orgId,
        auth.session.user.id,
        context.request.headers,
        serializeModelMatcher(trial),
      ),
    });
  } catch (err) {
    return trialErrorResponse(err);
  }
}

export async function DELETE(context: APIContext): Promise<Response> {
  const auth = await withModelMatcherAuth(context, "modelMatcher.run");
  if (auth instanceof Response) return auth;

  const trialId = parseObjectId(context.params.matchId, "matchId");
  if (trialId instanceof Response) return trialId;

  try {
    const service = trialService(auth.db, auth.orgId, auth);
    const trial = await service.cancelModelMatcher(trialId, {
      headers: context.request.headers,
      actorId: new ObjectId(auth.session.user.id),
    });
    return jsonResponse({ trial: serializeModelMatcher(trial) });
  } catch (err) {
    return trialErrorResponse(err);
  }
}
