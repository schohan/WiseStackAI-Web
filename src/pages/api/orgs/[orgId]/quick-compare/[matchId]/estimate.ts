import { ObjectId } from "mongodb";
import type { APIContext } from "astro";
import {
  parseObjectId,
  trialErrorResponse,
  trialService,
  withQuickCompareAuth,
} from "../../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare-http";

export const prerender = false;

export async function GET(context: APIContext): Promise<Response> {
  const auth = await withQuickCompareAuth(context, "quickCompare.read");
  if (auth instanceof Response) return auth;

  const trialId = parseObjectId(context.params.matchId, "matchId");
  if (trialId instanceof Response) return trialId;

  try {
    const service = trialService(auth.db, auth.orgId, auth);
    const estimate = await service.estimateForQuickCompare(trialId, new ObjectId(auth.session.user.id));
    return new Response(JSON.stringify(estimate), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return trialErrorResponse(err);
  }
}
