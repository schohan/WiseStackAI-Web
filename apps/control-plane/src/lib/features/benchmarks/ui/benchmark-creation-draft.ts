import { z } from "zod";
import { createWorkspaceCreationDraft } from "../../../find/workspace-creation-draft";

export const benchmarkCreationDraftSchema = z.object({
	benchmarkId: z.string().nullable(),
	step: z.enum(["models", "dataset", "run"]),
	name: z.string(),
	description: z.string(),
	modelIds: z.array(z.string()),
	datasetId: z.string(),
	datasetVersion: z.number().int().nonnegative(),
	metrics: z.array(z.string()),
	metricsDatasetKey: z.string().nullable(),
	judgeModelId: z.string(),
	parametersText: z.string().optional(),
	runConfig: z.object({
		runsPerSample: z.number(),
		inferenceSettings: z.record(z.string(), z.unknown()).optional(),
		temperature: z.number().optional(),
		seed: z.number().optional(),
		concurrency: z.number().optional(),
		budget: z.object({ maxCostUsd: z.number().optional(), maxTokens: z.number().optional() }).optional(),
		timeoutSeconds: z.number().optional(),
		maxRetries: z.number().optional(),
		parameters: z.record(z.string(), z.unknown()).optional(),
	}),
});

export type BenchmarkCreationDraft = z.infer<typeof benchmarkCreationDraftSchema>;

export function openBenchmarkCreationDraft(
	scope: { userId: string; orgId: string; workspaceId: string; teamId: string },
	benchmarkId?: string,
) {
	const newDraftStore = createWorkspaceCreationDraft("benchmark", scope, benchmarkCreationDraftSchema);
	const newDraft = newDraftStore.read();
	if (!benchmarkId || benchmarkId === newDraft?.benchmarkId) {
		return { store: newDraftStore, draft: newDraft };
	}
	const existingDraftStore = createWorkspaceCreationDraft(
		"benchmark", { ...scope, flowId: benchmarkId }, benchmarkCreationDraftSchema,
	);
	return { store: existingDraftStore, draft: existingDraftStore.read() };
}
