import {
	benchmarkRecordToWorkspaceBenchmark,
	benchmarkRunRecordToWorkspaceRun,
} from "./benchmark-mapper";
import type { WorkspaceBenchmark, WorkspaceBenchmarkRun } from "../../../find/types";

/** Fetch all benchmarks for the active team and group by workspace id. */
export async function loadBenchmarksByWorkspace(
	orgId: string,
	teamId: string,
): Promise<Record<string, WorkspaceBenchmark[]>> {
	const res = await fetch(
		`/api/orgs/${orgId}/benchmarks?teamId=${encodeURIComponent(teamId)}&includeRuns=true`,
	);
	if (!res.ok) {
		return {};
	}
	const data = (await res.json()) as { benchmarks: Record<string, unknown>[] };
	const grouped: Record<string, WorkspaceBenchmark[]> = {};
	for (const raw of data.benchmarks ?? []) {
		const presetId = raw.presetId ? String(raw.presetId) : "";
		if (!presetId) continue;
		const ev = benchmarkRecordToWorkspaceBenchmark(raw);
		(grouped[presetId] ??= []).push(ev);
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

export async function listWorkspaceBenchmarks(
	orgId: string,
	workspaceId: string,
	options?: { archived?: boolean },
): Promise<WorkspaceBenchmark[]> {
	const params = new URLSearchParams({
		presetId: workspaceId,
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
	return (data.benchmarks ?? []).map(benchmarkRecordToWorkspaceBenchmark);
}

export async function fetchBenchmarkDefinition(
	orgId: string,
	definitionId: string,
): Promise<WorkspaceBenchmark> {
	const res = await fetch(`/api/orgs/${orgId}/benchmarks/${definitionId}`);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to load benchmark");
	}
	const raw = (await res.json()) as Record<string, unknown>;
	return benchmarkRecordToWorkspaceBenchmark(raw);
}

export async function listBenchmarkRuns(
	orgId: string,
	definitionId: string,
): Promise<WorkspaceBenchmarkRun[]> {
	const res = await fetch(
		`/api/orgs/${orgId}/benchmarks/${definitionId}/runs`,
	);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to load runs");
	}
	const data = (await res.json()) as { runs: Record<string, unknown>[] };
	return (data.runs ?? []).map(benchmarkRunRecordToWorkspaceRun);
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
): Promise<WorkspaceBenchmarkRun> {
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
	return benchmarkRunRecordToWorkspaceRun(raw);
}

export async function createDraftBenchmark(
	orgId: string,
	input: {
		presetId: string;
		teamId: string;
		name: string;
		description?: string;
		sourceMatchId?: string;
	},
): Promise<WorkspaceBenchmark> {
	const res = await fetch(`/api/orgs/${orgId}/benchmarks`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			presetId: input.presetId,
			teamId: input.teamId,
			name: input.name,
			description: input.description,
			sourceMatchId: input.sourceMatchId,
			draft: true,
			modelIds: [],
		}),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to create benchmark");
	}
	const raw = (await res.json()) as Record<string, unknown>;
	return benchmarkRecordToWorkspaceBenchmark(raw);
}

export async function copyBenchmark(
	orgId: string,
	workspaceId: string,
	benchmarkId: string,
	runId?: string,
): Promise<WorkspaceBenchmark> {
	const res = await fetch(`/api/orgs/${orgId}/benchmarks/${benchmarkId}/lifecycle`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ action: "copy", workspaceId, runId }),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as { error?: string };
		throw new Error(data.error ?? "Could not copy this benchmark");
	}
	return benchmarkRecordToWorkspaceBenchmark(await res.json());
}

async function postBenchmarkLifecycle(
	orgId: string,
	benchmarkId: string,
	action: "archive" | "restore" | "delete" | "discard",
): Promise<WorkspaceBenchmark | null> {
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
	return benchmarkRecordToWorkspaceBenchmark(data);
}

export async function setBenchmarkArchived(
	orgId: string,
	benchmarkId: string,
	archived: boolean,
): Promise<WorkspaceBenchmark> {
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
		shortlistedModelIds?: string[];
		modelIds?: string[];
		datasetId?: string;
		datasetVersion?: number;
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
): Promise<WorkspaceBenchmark> {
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
	return benchmarkRecordToWorkspaceBenchmark(raw);
}

export async function updateBenchmarkModelSelection(
	orgId: string,
	benchmarkId: string,
	modelIds: string[],
): Promise<WorkspaceBenchmark> {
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
	return benchmarkRecordToWorkspaceBenchmark(raw);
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
): Promise<WorkspaceBenchmark> {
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
	return benchmarkRecordToWorkspaceBenchmark(data.benchmark);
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
