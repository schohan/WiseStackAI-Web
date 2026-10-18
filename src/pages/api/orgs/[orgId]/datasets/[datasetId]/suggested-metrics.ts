import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
	requireAuth,
	requirePermission,
	resolveTenantContext,
} from "../../../../../../lib/middleware";
import { GoldenDatasetService } from "../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.service";
import { inferSuggestedMetrics } from "../../../../../../lib/features/golden-datasets/workflows/datasets/dataset-metrics";
import { DatasetNotFoundError } from "../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";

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
		const dataset = await service.getDataset(new ObjectId(datasetId));
		let versionSamples: { evaluationCriteria?: string[] }[] | undefined;
		if (!dataset.isSample || !dataset.sampleId) {
			const result = await service.getVersionSamples(
				new ObjectId(datasetId),
				version,
				0,
				100,
			);
			versionSamples = result.samples;
		}
		const suggestedMetrics = inferSuggestedMetrics(
			{ isSample: dataset.isSample, sampleId: dataset.sampleId },
			versionSamples,
		);
		return jsonResponse({ suggestedMetrics });
	} catch (err) {
		if (err instanceof DatasetNotFoundError) {
			return jsonResponse({ error: err.message, code: "DATASET_NOT_FOUND" }, 404);
		}
		return jsonResponse(
			{ error: "Internal server error", code: "INTERNAL_ERROR" },
			500,
		);
	}
}
