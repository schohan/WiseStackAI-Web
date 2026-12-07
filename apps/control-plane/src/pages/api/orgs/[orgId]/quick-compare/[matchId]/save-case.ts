import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import {
	jsonResponse,
	parseObjectId,
	trialErrorResponse,
	trialService,
	withQuickCompareAuth,
} from "../../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare-http";
import {
	SAVE_AS_CASE_TASK_TYPES,
	SaveAsCaseConflictError,
	SaveAsCaseError,
	saveQuickCompareAsCase,
	type SaveAsCaseTaskType,
} from "../../../../../../lib/features/quick-compare/workflows/quick-compare/save-as-case";
import { DatasetFormatError, DatasetNameConflictError } from "../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";

export const prerender = false;

/** Save a Quick Compare as a test case: its prompt, attached file and the expected answer. */
export async function POST(context: APIContext): Promise<Response> {
	const auth = await withQuickCompareAuth(context, "dataset.create");
	if (auth instanceof Response) return auth;
	const trialId = parseObjectId(context.params.matchId, "matchId");
	if (trialId instanceof Response) return trialId;

	let body: Record<string, unknown>;
	try {
		body = (await context.request.json()) as Record<string, unknown>;
	} catch {
		return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
	}
	const taskType = body.taskType;
	if (!SAVE_AS_CASE_TASK_TYPES.includes(taskType as SaveAsCaseTaskType)) {
		return jsonResponse({ error: "taskType must be question_answering or field_extraction", code: "VALIDATION_ERROR" }, 400);
	}

	try {
		const trial = await trialService(auth.db, auth.orgId, auth).getQuickCompare(trialId);
		const dataset = await saveQuickCompareAsCase(
			auth.db,
			auth.orgId,
			trial,
			{
				reference: typeof body.reference === "string" ? body.reference : "",
				taskType: taskType as SaveAsCaseTaskType,
				...(typeof body.datasetId === "string" && body.datasetId ? { datasetId: body.datasetId } : {}),
				...(typeof body.newDatasetName === "string" ? { newDatasetName: body.newDatasetName } : {}),
			},
			{ actorId: new ObjectId(auth.session.user.id), headers: context.request.headers },
		);
		return jsonResponse({ datasetId: dataset._id.toString(), name: dataset.name, version: dataset.currentVersion }, 201);
	} catch (err) {
		if (err instanceof SaveAsCaseConflictError) {
			return jsonResponse({
				error: err.message,
				code: "DATASET_NAME_CONFLICT",
				...(err.datasetId ? { datasetId: err.datasetId } : {}),
				name: err.datasetName,
				...(err.taskType ? { taskType: err.taskType } : {}),
			}, 409);
		}
		if (err instanceof DatasetNameConflictError) {
			return jsonResponse({
				error: err.message,
				code: "DATASET_NAME_CONFLICT",
			}, 409);
		}
		if (err instanceof SaveAsCaseError || err instanceof DatasetFormatError) {
			return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
		}
		return trialErrorResponse(err);
	}
}
