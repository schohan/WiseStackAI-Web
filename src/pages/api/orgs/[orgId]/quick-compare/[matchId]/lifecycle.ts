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

  const action = body.action;
  if (action !== "archive" && action !== "restore" && action !== "delete") {
    return jsonResponse(
      { error: "action must be archive, restore, or delete", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const ctx = {
    headers: context.request.headers,
    actorId: new ObjectId(auth.session.user.id),
  };

  try {
    const service = trialService(auth.db, auth.orgId, auth);
    if (action === "delete") {
      await service.deleteQuickCompare(trialId, ctx);
      return jsonResponse({ deleted: true });
    }
    const trial =
      action === "archive"
        ? await service.setArchived(trialId, true, ctx)
        : await service.setArchived(trialId, false, ctx);
    return jsonResponse({ trial: serializeQuickCompare(trial) });
  } catch (err) {
    return trialErrorResponse(err);
  }
}
