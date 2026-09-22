import type { APIContext } from "astro";
import {
  parseObjectId,
  trialErrorResponse,
  trialService,
  withTrialAuth,
} from "../../../../../../../lib/modules/model-trials/trial-http";

export const prerender = false;

export async function GET(context: APIContext): Promise<Response> {
  const auth = await withTrialAuth(context, "trial.read");
  if (auth instanceof Response) return auth;

  const trialId = parseObjectId(context.params.trialId, "trialId");
  if (trialId instanceof Response) return trialId;

  try {
    const service = trialService(auth.db, auth.orgId);
    const estimate = await service.estimateForTrial(trialId);
    return new Response(JSON.stringify(estimate), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return trialErrorResponse(err);
  }
}
