import { creditRefusal } from "../../../../../../../lib/features/billing/workflows/accounts/credit-refusal";
import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../../lib/middleware";
import { requireSynthesisJobAccess } from "../../../../../../../lib/features/golden-datasets/workflows/datasets/dataset-access";
import {
  SourceDocumentNotFoundError,
  SynthesisJobInvalidStateError,
  SynthesisJobNotFoundError,
} from "../../../../../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.schema";
import { GoldenSynthesisService } from "../../../../../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.service";
import { logger } from "../../../../../../../lib/shared/logger";

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

/** Starts a failed generation again from the same documents or text. Returns the new job's id. */
export async function POST({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const permCheck = await requirePermission(db, session.user.id, orgId, "dataset.create");
  if (permCheck instanceof Response) return permCheck;
  const jobAccess = await requireSynthesisJobAccess(db, orgId, session.user.id, params.jobId);
  if (jobAccess) return jobAccess;
  try {
    const job = await new GoldenSynthesisService(db, orgId).retryJob(new ObjectId(params.jobId), {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });
    return json({ jobId: job._id.toString() }, 201);
  } catch (err) {
    if (err instanceof SynthesisJobNotFoundError) return json({ error: err.message, code: "NOT_FOUND" }, 404);
    if (err instanceof SourceDocumentNotFoundError) {
      return json({ error: "A document is gone. Upload it again in a new generation.", code: "NOT_FOUND" }, 400);
    }
    const noCredits = creditRefusal(err);
    if (noCredits) return json(noCredits, 402);
    if (err instanceof SynthesisJobInvalidStateError) return json({ error: err.message, code: "SYNTHESIS_INVALID" }, 400);
    logger.error({ err }, "request failed");
    return json({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
