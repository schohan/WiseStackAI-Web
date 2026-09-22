import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import {
  jsonResponse,
  parseObjectId,
  trialErrorResponse,
  trialService,
  withTrialAuth,
} from "../../../../../../../lib/modules/model-trials/trial-http";
import { serializeTrial } from "../../../../../../../lib/modules/model-trials/model-trial.service";

export const prerender = false;

export async function GET(context: APIContext): Promise<Response> {
  const auth = await withTrialAuth(context, "trial.read");
  if (auth instanceof Response) return auth;

  const trialId = parseObjectId(context.params.trialId, "trialId");
  if (trialId instanceof Response) return trialId;

  try {
    const service = trialService(auth.db, auth.orgId);
    const trial = await service.getTrial(trialId, {
      headers: context.request.headers,
      actorId: new ObjectId(auth.session.user.id),
    });
    return jsonResponse({ trial: serializeTrial(trial) });
  } catch (err) {
    return trialErrorResponse(err);
  }
}

export async function DELETE(context: APIContext): Promise<Response> {
  const auth = await withTrialAuth(context, "trial.run");
  if (auth instanceof Response) return auth;

  const trialId = parseObjectId(context.params.trialId, "trialId");
  if (trialId instanceof Response) return trialId;

  try {
    const service = trialService(auth.db, auth.orgId);
    const trial = await service.cancelTrial(trialId, {
      headers: context.request.headers,
      actorId: new ObjectId(auth.session.user.id),
    });
    return jsonResponse({ trial: serializeTrial(trial) });
  } catch (err) {
    return trialErrorResponse(err);
  }
}
