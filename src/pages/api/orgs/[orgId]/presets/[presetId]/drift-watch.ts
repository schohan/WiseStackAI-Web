import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
	requireAuth,
	requirePermission,
	resolveTenantContext,
} from "../../../../../../lib/middleware";
import { EvaluationRepository } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.repository";
import { toCustomerEvaluation } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation-customer";
import { EvaluationService } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.service";
import { EvaluationNotFoundError } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.schema";
import {
	EvaluationDriftWatchError,
	type DriftWatchType,
} from "../../../../../../lib/features/evaluations/workflows/runs/evaluation-governance.schema";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
	return new Response(JSON.stringify(data), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

function validatePresetId(presetId: string | undefined): Response | ObjectId {
	if (!presetId || !ObjectId.isValid(presetId)) {
		return jsonResponse(
			{ error: "Invalid preset ID", code: "INVALID_PRESET_ID" },
			400,
		);
	}
	return new ObjectId(presetId);
}

export async function PUT({ params, request }: APIContext): Promise<Response> {
	const session = await requireAuth(request);
	if (session instanceof Response) return session;

	const db = getMongoDb();
	const orgId = await resolveTenantContext(db, params, session);
	if (orgId instanceof Response) return orgId;

	const permCheck = await requirePermission(
		db,
		session.user.id,
		orgId,
		"preset.update",
	);
	if (permCheck instanceof Response) return permCheck;
	const driftPermission = await requirePermission(
		db,
		session.user.id,
		orgId,
		"drift.configure",
	);
	if (driftPermission instanceof Response) return driftPermission;

	const presetOid = validatePresetId(params.presetId);
	if (presetOid instanceof Response) return presetOid;

	let body: Record<string, unknown>;
	try {
		body = (await request.json()) as Record<string, unknown>;
	} catch {
		return jsonResponse(
			{ error: "Invalid JSON body", code: "INVALID_BODY" },
			400,
		);
	}

	if (typeof body.enabled !== "boolean") {
		return jsonResponse(
			{ error: "enabled must be a boolean", code: "VALIDATION_ERROR" },
			400,
		);
	}

	const evalIdRaw = body.evaluationId;
	if (typeof evalIdRaw !== "string" || !ObjectId.isValid(evalIdRaw)) {
		return jsonResponse(
			{ error: "evaluationId must be a valid ObjectId", code: "VALIDATION_ERROR" },
			400,
		);
	}

	const types = Array.isArray(body.types)
		? (body.types as unknown[]).map(String)
		: undefined;

	try {
		const evalRepo = new EvaluationRepository(db, orgId);
		const evaluation = await evalRepo.findById(new ObjectId(evalIdRaw));
		if (!evaluation?.presetId?.equals(presetOid)) {
			return jsonResponse(
				{ error: "Evaluation is not linked to this workspace", code: "INVALID_STATE" },
				409,
			);
		}

		const service = new EvaluationService(db, orgId);
		const updated = await service.setDriftWatch(
			new ObjectId(evalIdRaw),
			{
				enabled: body.enabled,
				types: types as DriftWatchType[] | undefined,
				functionalRecheck: typeof body.functionalRecheck === "boolean" ? body.functionalRecheck : undefined,
				maxChallengers: body.maxChallengers === undefined ? undefined : Number(body.maxChallengers),
			},
			{
				headers: request.headers,
				actorId: new ObjectId(session.user.id),
			},
		);

		return jsonResponse({ evaluation: toCustomerEvaluation(updated) });
	} catch (err) {
		if (err instanceof EvaluationNotFoundError) {
			return jsonResponse(
				{ error: err.message, code: "NOT_FOUND" },
				404,
			);
		}
		if (err instanceof EvaluationDriftWatchError) {
			const code = err.message.includes("add-on")
				? "UPGRADE_REQUIRED"
				: "VALIDATION_ERROR";
			return jsonResponse({ error: err.message, code }, code === "UPGRADE_REQUIRED" ? 403 : 400);
		}
		return jsonResponse(
			{ error: "Internal server error", code: "INTERNAL_ERROR" },
			500,
		);
	}
}
