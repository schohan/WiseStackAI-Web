import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
	requireAuth,
	requirePermission,
	resolveTenantContext,
} from "../../../../../../lib/middleware";
import { BenchmarkRepository } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.repository";
import { toCustomerBenchmark } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark-customer";
import { BenchmarkService } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.service";
import { BenchmarkNotFoundError } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.schema";
import {
	BenchmarkDriftWatchError,
	type DriftWatchType,
} from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark-governance.schema";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
	return new Response(JSON.stringify(data), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

function validateProjectId(projectId: string | undefined): Response | ObjectId {
	if (!projectId || !ObjectId.isValid(projectId)) {
		return jsonResponse(
			{ error: "Invalid project ID", code: "INVALID_PROJECT_ID" },
			400,
		);
	}
	return new ObjectId(projectId);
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
		"project.update",
	);
	if (permCheck instanceof Response) return permCheck;
	const driftPermission = await requirePermission(
		db,
		session.user.id,
		orgId,
		"drift.configure",
	);
	if (driftPermission instanceof Response) return driftPermission;

	const projectOid = validateProjectId(params.projectId);
	if (projectOid instanceof Response) return projectOid;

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

	const evalIdRaw = body.benchmarkId;
	if (typeof evalIdRaw !== "string" || !ObjectId.isValid(evalIdRaw)) {
		return jsonResponse(
			{ error: "benchmarkId must be a valid ObjectId", code: "VALIDATION_ERROR" },
			400,
		);
	}

	const types = Array.isArray(body.types)
		? (body.types as unknown[]).map(String)
		: undefined;

	try {
		const evalRepo = new BenchmarkRepository(db, orgId);
		const benchmark = await evalRepo.findById(new ObjectId(evalIdRaw));
		if (!benchmark?.projectId?.equals(projectOid)) {
			return jsonResponse(
				{ error: "Benchmark is not linked to this project", code: "INVALID_STATE" },
				409,
			);
		}

		const service = new BenchmarkService(db, orgId);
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

		return jsonResponse({ benchmark: toCustomerBenchmark(updated) });
	} catch (err) {
		if (err instanceof BenchmarkNotFoundError) {
			return jsonResponse(
				{ error: err.message, code: "NOT_FOUND" },
				404,
			);
		}
		if (err instanceof BenchmarkDriftWatchError) {
			const code = err.message.includes("add-on")
				? "UPGRADE_REQUIRED"
				: "VALIDATION_ERROR";
			return jsonResponse({ error: err.message, code }, code === "UPGRADE_REQUIRED" ? 403 : 400);
		}
		logger.error({ err }, "request failed");
		return jsonResponse(
			{ error: "Internal server error", code: "INTERNAL_ERROR" },
			500,
		);
	}
}
