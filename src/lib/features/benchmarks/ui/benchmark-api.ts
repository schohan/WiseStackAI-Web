import type { DatasetTestSetup } from "./run-settings";
import {
	benchmarkRecordToProjectBenchmark,
	benchmarkRunRecordToProjectRun,
} from "./benchmark-mapper";
import type { ProjectBenchmark, ProjectBenchmarkRun } from "../../../find/types";

/** Fetch all benchmarks for the active team and group by project id. */
/**
 * Each project's benchmarks as Model Comparison lists them: definitions with their runs, and
 * approvals made without a benchmark. Archived ones are left out. Keyed by project id.
 */
export async function loadBenchmarksForProjects(
	orgId: string,
	projectIds: string[],
): Promise<Record<string, ProjectBenchmark[]>> {
	if (projectIds.length === 0) return {};
	const params = new URLSearchParams({ projectIds: projectIds.join(","), includeRuns: "true" });
	const res = await fetch(`/api/orgs/${orgId}/benchmarks?${params}`);
	if (!res.ok) return {};
	const data = (await res.json()) as { benchmarks: Record<string, unknown>[] };
	const grouped: Record<string, ProjectBenchmark[]> = {};
	for (const raw of data.benchmarks ?? []) {
		const projectId = raw.projectId ? String(raw.projectId) : "";
		if (projectId) (grouped[projectId] ??= []).push(benchmarkRecordToProjectBenchmark(raw));
	}
	return grouped;
}

export async function loadBenchmarksByProject(
	orgId: string,
	teamId: string,
): Promise<Record<string, ProjectBenchmark[]>> {
	const res = await fetch(
		`/api/orgs/${orgId}/benchmarks?teamId=${encodeURIComponent(teamId)}&includeRuns=true`,
	);
	if (!res.ok) {
		return {};
	}
	const data = (await res.json()) as { benchmarks: Record<string, unknown>[] };
	const grouped: Record<string, ProjectBenchmark[]> = {};
	for (const raw of data.benchmarks ?? []) {
		const projectId = raw.projectId ? String(raw.projectId) : "";
		if (!projectId) continue;
		const ev = benchmarkRecordToProjectBenchmark(raw);
		(grouped[projectId] ??= []).push(ev);
	}
	return grouped;
}

export interface BenchmarksAccess {
	enabled: boolean;
	canRead: boolean;
	canRun: boolean;
}

export async function fetchBenchmarksAccess(orgId: string): Promise<BenchmarksAccess> {
	const res = await fetch(`/api/orgs/${orgId}/benchmarks/access`);
	if (!res.ok) return { enabled: false, canRead: false, canRun: false };
	return (await res.json()) as BenchmarksAccess;
}

export async function listProjectBenchmarks(
	orgId: string,
	projectId: string,
	options?: { archived?: boolean },
): Promise<ProjectBenchmark[]> {
	const params = new URLSearchParams({
		projectId: projectId,
		includeRuns: "true",
	});
	if (options?.archived) params.set("archived", "true");
	const res = await fetch(`/api/orgs/${orgId}/benchmarks?${params}`);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		if (res.status === 403 && data.code === "FEATURE_DISABLED") return [];
		throw new Error(data.error ?? "Failed to load benchmarks");
	}
	const data = (await res.json()) as { benchmarks: Record<string, unknown>[] };
	return (data.benchmarks ?? []).map(benchmarkRecordToProjectBenchmark);
}

export async function fetchBenchmarkDefinition(
	orgId: string,
	definitionId: string,
): Promise<ProjectBenchmark> {
	const res = await fetch(`/api/orgs/${orgId}/benchmarks/${definitionId}`);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to load benchmark");
	}
	const raw = (await res.json()) as Record<string, unknown>;
	return benchmarkRecordToProjectBenchmark(raw);
}

export async function listBenchmarkRuns(
	orgId: string,
	definitionId: string,
): Promise<ProjectBenchmarkRun[]> {
	const res = await fetch(
		`/api/orgs/${orgId}/benchmarks/${definitionId}/runs`,
	);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to load runs");
	}
	const data = (await res.json()) as { runs: Record<string, unknown>[] };
	return (data.runs ?? []).map(benchmarkRunRecordToProjectRun);
}

export async function createBenchmarkRun(
	orgId: string,
	definitionId: string,
	input?: {
		trigger?: "initial" | "manual_rerun" | "drift";
		config?: {
			metrics: string[];
			runsPerSample?: number;
			inferenceSettings?: Record<string, unknown>;
			temperature?: number;
			seed?: number;
			concurrency?: number;
			budget?: { maxCostUsd?: number; maxTokens?: number };
			timeoutSeconds?: number;
			maxRetries?: number;
			parameters?: Record<string, unknown>;
			judge?: { modelId: string; temperature?: number; seed?: number; promptTemplateId?: string };
		};
	},
): Promise<ProjectBenchmarkRun> {
	const res = await fetch(
		`/api/orgs/${orgId}/benchmarks/${definitionId}/runs`,
		{
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(input ?? {}),
		},
	);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to start benchmark run");
	}
	const raw = (await res.json()) as Record<string, unknown>;
	return benchmarkRunRecordToProjectRun(raw);
}

export async function createDraftBenchmark(
	orgId: string,
	input: {
		projectId: string;
		teamId: string;
		name: string;
		description?: string;
		scenarioId?: string;
		sourceMatchId?: string;
		/** Only these models of the comparison. Left out: all of its current run. */
		sourceInferenceIds?: string[];
		/** Null for no prompt; left out, the project's default. */
		promptChoice?: { templateId: string; version: number } | null;
	},
): Promise<ProjectBenchmark> {
	const res = await fetch(`/api/orgs/${orgId}/benchmarks`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			projectId: input.projectId,
			teamId: input.teamId,
			name: input.name,
			description: input.description,
			scenarioId: input.scenarioId,
			sourceMatchId: input.sourceMatchId,
			sourceInferenceIds: input.sourceInferenceIds,
			promptChoice: input.promptChoice,
			draft: true,
			modelIds: [],
		}),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to create benchmark");
	}
	const raw = (await res.json()) as Record<string, unknown>;
	return benchmarkRecordToProjectBenchmark(raw);
}

export async function copyBenchmark(
	orgId: string,
	projectId: string,
	benchmarkId: string,
	runId?: string,
): Promise<ProjectBenchmark> {
	const res = await fetch(`/api/orgs/${orgId}/benchmarks/${benchmarkId}/lifecycle`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ action: "copy", projectId, runId }),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as { error?: string };
		throw new Error(data.error ?? "Could not copy this benchmark");
	}
	return benchmarkRecordToProjectBenchmark(await res.json());
}

async function postBenchmarkLifecycle(
	orgId: string,
	benchmarkId: string,
	action: "archive" | "restore" | "delete" | "discard",
): Promise<ProjectBenchmark | null> {
	const res = await fetch(`/api/orgs/${orgId}/benchmarks/${benchmarkId}/lifecycle`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ action }),
	});
	const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
	if (!res.ok) {
		throw new Error(
			typeof data.error === "string" ? data.error : "Failed to update benchmark",
		);
	}
	if (action === "delete" || action === "discard") return null;
	return benchmarkRecordToProjectBenchmark(data);
}

export async function setBenchmarkArchived(
	orgId: string,
	benchmarkId: string,
	archived: boolean,
): Promise<ProjectBenchmark> {
	const benchmark = await postBenchmarkLifecycle(
		orgId,
		benchmarkId,
		archived ? "archive" : "restore",
	);
	if (!benchmark) throw new Error("Benchmark was not returned");
	return benchmark;
}

export async function deleteBenchmarkDefinition(
	orgId: string,
	benchmarkId: string,
): Promise<void> {
	await postBenchmarkLifecycle(orgId, benchmarkId, "delete");
}

/** What a draft keeps of a setup, as the update takes it. `monthlyUsd` is a limit no form shows. */
export function draftFields(setup: DatasetTestSetup, monthlyUsd?: number) {
	return {
		scenarioId: setup.scenarioId,
		...(setup.dataset ? { datasetId: setup.dataset.id, datasetVersion: setup.dataset.version } : {}),
		promptChoice: setup.promptChoice,
		requirements: {
			maxAvgLatencyMs: setup.limits.maxAvgLatencyMs,
			maxBudget: {
				...(setup.limits.perRequestUsd != null ? { perRequestUsd: setup.limits.perRequestUsd } : {}),
				...(monthlyUsd != null ? { monthlyUsd } : {}),
			},
		},
		...(setup.config ? { defaultConfig: setup.config } : {}),
	};
}

/** Saves the setup on a draft that already has its models, then runs it. */
export async function startDatasetTest(orgId: string, draftId: string, setup: DatasetTestSetup, monthlyUsd?: number): Promise<void> {
	if (!setup.config) throw new Error("Choose at least one score.");
	await updateBenchmarkDraft(orgId, draftId, draftFields(setup, monthlyUsd));
	await createBenchmarkRun(orgId, draftId, { trigger: "initial", config: setup.config });
}

/** Remove a benchmark that is still a draft and has never been run. */
export async function discardBenchmarkDraft(
	orgId: string,
	benchmarkId: string,
): Promise<void> {
	await postBenchmarkLifecycle(orgId, benchmarkId, "discard");
}

export async function updateBenchmarkDraft(
	orgId: string,
	benchmarkId: string,
	input: {
		name?: string;
		description?: string;
		scenarioId?: string;
		/** Null fields clear a limit. */
		requirements?: { maxAvgLatencyMs: number | null; maxBudget: { perRequestUsd?: number; monthlyUsd?: number } };
		shortlistedModelIds?: string[];
		modelIds?: string[];
		datasetId?: string;
		datasetVersion?: number;
		/** Null for no prompt. */
		promptChoice?: { templateId: string; version: number } | null;
		defaultConfig?: {
			metrics: string[];
			runsPerSample?: number;
			inferenceSettings?: Record<string, unknown>;
			temperature?: number;
			seed?: number;
			concurrency?: number;
			budget?: { maxCostUsd?: number; maxTokens?: number };
			timeoutSeconds?: number;
			maxRetries?: number;
			parameters?: Record<string, unknown>;
			judge?: { modelId: string; temperature?: number; seed?: number; promptTemplateId?: string };
		};
	},
): Promise<ProjectBenchmark> {
	const res = await fetch(`/api/orgs/${orgId}/benchmarks/${benchmarkId}`, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to update benchmark");
	}
	const raw = (await res.json()) as Record<string, unknown>;
	return benchmarkRecordToProjectBenchmark(raw);
}

export async function updateBenchmarkModelSelection(
	orgId: string,
	benchmarkId: string,
	modelIds: string[],
): Promise<ProjectBenchmark> {
	const res = await fetch(`/api/orgs/${orgId}/benchmarks/${benchmarkId}`, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ shortlistedModelIds: modelIds, modelIds }),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to save model selection");
	}
	const raw = (await res.json()) as Record<string, unknown>;
	return benchmarkRecordToProjectBenchmark(raw);
}

/** Whether a chosen model waits for an approver. Assumes it does when the setting can't be read; the server decides either way. */
export async function fetchApprovalRequired(orgId: string): Promise<boolean> {
	try {
		const res = await fetch(`/api/orgs/${orgId}/decisions/approval-settings`);
		const data = (await res.json()) as { settings?: { requireApproval?: boolean } };
		return data.settings?.requireApproval !== false;
	} catch {
		return true;
	}
}

export async function acceptBenchmarkApprovedModel(
	orgId: string,
	benchmarkId: string,
	tier: string,
	reason?: string,
): Promise<void> {
	const res = await fetch(
		`/api/orgs/${orgId}/benchmarks/${benchmarkId}/approve-model`,
		{
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ tier, reason }),
		},
	);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to submit model for approval");
	}
}

export async function updateBenchmarkDriftWatch(
	orgId: string,
	benchmarkId: string,
	payload: { enabled: boolean; types?: string[] },
): Promise<ProjectBenchmark> {
	const res = await fetch(
		`/api/orgs/${orgId}/benchmarks/${benchmarkId}/drift-watch`,
		{
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		},
	);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to update drift watch");
	}
	const data = (await res.json()) as { benchmark: Record<string, unknown> };
	return benchmarkRecordToProjectBenchmark(data.benchmark);
}

export async function cancelBenchmarkRun(
	orgId: string,
	runId: string,
): Promise<void> {
	const res = await fetch(`/api/orgs/${orgId}/benchmarks/${runId}`, {
		method: "DELETE",
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to cancel run");
	}
}
