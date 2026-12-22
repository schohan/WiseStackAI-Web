import type { APIContext } from "astro";
import { requireDatasetAccess } from "../../../../../../lib/features/golden-datasets/workflows/datasets/dataset-access";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
	requireAuth,
	requirePermission,
	resolveTenantContext,
} from "../../../../../../lib/middleware";
import { GoldenDatasetService } from "../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.service";
import { datasetRunFacts } from "../../../../../../lib/features/benchmarks/workflows/runs/dataset-run-facts";
import { presentSample } from "../../../../../../lib/features/golden-datasets/workflows/datasets/dataset-profile";
import { GoldenDatasetRepository } from "../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.repository";
import { inferSuggestedMetrics } from "../../../../../../lib/features/golden-datasets/workflows/datasets/dataset-metrics";
import { DatasetNotFoundError } from "../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";
import { TICKET_ROUTING_SCENARIO_ID } from "../../../../../../lib/features/benchmarks/workflows/runs/ticket-routing";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
	return new Response(JSON.stringify(data), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

export async function GET({ params, request, url }: APIContext): Promise<Response> {
	const session = await requireAuth(request);
	if (session instanceof Response) return session;

	const db = getMongoDb();
	const orgId = await resolveTenantContext(db, params, session);
	if (orgId instanceof Response) return orgId;

	const permCheck = await requirePermission(db, session.user.id, orgId, "dataset.read");
	if (permCheck instanceof Response) return permCheck;
	const datasetAccess = await requireDatasetAccess(db, orgId, session.user.id, params.datasetId);
	if (datasetAccess) return datasetAccess;

	const datasetId = params.datasetId;
	if (!datasetId || !ObjectId.isValid(datasetId)) {
		return jsonResponse(
			{ error: "Invalid dataset ID", code: "INVALID_DATASET_ID" },
			400,
		);
	}

	const versionParam = url.searchParams.get("version");
	const version = versionParam ? parseInt(versionParam, 10) : 1;
	if (isNaN(version) || version < 1) {
		return jsonResponse(
			{ error: "version must be a positive integer", code: "VALIDATION_ERROR" },
			400,
		);
	}

	try {
		const service = new GoldenDatasetService(db, orgId);
		const id = new ObjectId(datasetId);
		const dataset = await service.getDataset(id);
		if (!dataset) throw new DatasetNotFoundError(datasetId);
		const shouldReadRows = !dataset.isSample || !dataset.sampleId || dataset.sampleId === TICKET_ROUTING_SCENARIO_ID;
		const versionDoc = await new GoldenDatasetRepository(db, orgId).getVersionByNumber(id, version);
		if (shouldReadRows && !versionDoc) throw new DatasetNotFoundError(`Version ${version} of dataset ${datasetId}`);
		const suggestedMetrics = inferSuggestedMetrics(
			{ isSample: dataset.isSample, sampleId: dataset.sampleId, taskType: dataset.taskType, fieldSchema: dataset.fieldSchema },
			shouldReadRows ? versionDoc?.samples : undefined,
		);
		return jsonResponse({
			suggestedMetrics,
			...(versionDoc ? { run: datasetRunFacts(dataset, versionDoc.samples.map(presentSample)) } : {}),
		});
	} catch (err) {
		if (err instanceof DatasetNotFoundError) {
			return jsonResponse({ error: err.message, code: "DATASET_NOT_FOUND" }, 404);
		}
		logger.error({ err }, "request failed");
		return jsonResponse(
			{ error: "Internal server error", code: "INTERNAL_ERROR" },
			500,
		);
	}
}
