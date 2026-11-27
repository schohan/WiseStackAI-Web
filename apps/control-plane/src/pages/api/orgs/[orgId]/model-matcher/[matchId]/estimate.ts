import type { APIContext } from "astro";
import {
  parseObjectId,
  trialErrorResponse,
  trialService,
  withModelMatcherAuth,
} from "../../../../../../lib/features/model-matcher/workflows/matcher/model-matcher-http";

export const prerender = false;

export async function GET(context: APIContext): Promise<Response> {
  const auth = await withModelMatcherAuth(context, "modelMatcher.read");
  if (auth instanceof Response) return auth;

  const trialId = parseObjectId(context.params.matchId, "matchId");
  if (trialId instanceof Response) return trialId;

  try {
    const service = trialService(auth.db, auth.orgId, auth);
    const estimate = await service.estimateForModelMatcher(trialId);
    return new Response(JSON.stringify(estimate), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return trialErrorResponse(err);
  }
}
