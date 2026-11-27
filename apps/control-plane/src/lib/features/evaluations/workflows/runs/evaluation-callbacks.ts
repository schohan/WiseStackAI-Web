import { timingSafeEqual } from "node:crypto";
import { type Db, ObjectId } from "mongodb";
import { evaluationBackend } from "../../../../config";
import { EvaluationService } from "./evaluation.service";
import { EVALUATIONS_COLLECTION, type EvaluationDocument } from "./evaluation.schema";

export function rejectUnlessInternalToken(request: Request): Response | null {
  const configured = evaluationBackend.token;
  const header = request.headers.get("authorization") ?? "";
  const supplied = header.replace(/^Bearer\s+/i, "");
  if (!configured || !supplied || !sameSecret(configured, supplied)) {
    return Response.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }
  return null;
}

export async function openEvaluationForCallback(
  db: Db,
  runId: string,
): Promise<EvaluationService | null> {
  if (!ObjectId.isValid(runId)) return null;
  const doc = await db.collection<EvaluationDocument>(EVALUATIONS_COLLECTION).findOne(
    { _id: new ObjectId(runId) },
    { projection: { organizationId: 1 } },
  );
  if (!doc) return null;
  return new EvaluationService(db, doc.organizationId);
}

export function callbackResponse(outcome: "ok" | "not_found" | "conflict"): Response {
  if (outcome === "not_found") {
    return Response.json({ error: "not_found" }, { status: 404 });
  }
  if (outcome === "conflict") {
    return Response.json({ error: "status_conflict" }, { status: 409 });
  }
  return Response.json({ ok: true });
}

function sameSecret(expected: string, supplied: string): boolean {
  const left = Buffer.from(expected);
  const right = Buffer.from(supplied);
  return left.length === right.length && timingSafeEqual(left, right);
}
