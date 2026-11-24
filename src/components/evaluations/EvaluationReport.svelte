<script lang="ts">
	import ExportMenu from "./ExportMenu.svelte";
	import ShareModal from "./ShareModal.svelte";
	import ResponseUsage from "../shared/ResponseUsage.svelte";
	import { usageFromStoredMetrics } from "../../lib/provider-usage";
	import { pollEvaluationUntilDone, progressPercent } from "../../lib/evaluation-poll";
	import { createEvaluationRun } from "../../lib/find/evaluation-api";
	import { FIND_ROUTES } from "../../lib/find";
	import {
		distinctServedModel,
		runModelDetail,
		runModelTitle,
		type RunModelSnapshot,
	} from "../../lib/modules/platform-models/run-model";
	import {
		EVALUATION_INTERNAL_FAILURE_MESSAGE,
		isInsufficientCreditsFailure,
	} from "../../lib/features/evaluations/workflows/runs/evaluation-failure-message";

	interface ModelResult {
		modelId: string;
		scores: Record<string, number>;
		rank: number;
	}

	interface EvaluationResult {
		_id: string;
		evaluationId: string;
		modelId: string;
		sampleIndex: number;
		runIndex: number;
		input: string;
		expectedOutput: string;
		actualOutput: string;
		scores: Record<string, number>;
		metadata: {
			latencyMs: number;
			tokenCount: number;
			cost: number;
			promptTokens?: number;
			completionTokens?: number;
			cachedTokens?: number;
			reasoningTokens?: number;
			providerCostUsd?: number;
			finishReason?: string;
			nativeFinishReason?: string;
			generationId?: string;
			servedModel?: string;
			provider?: string;
		};
		createdAt: string;
	}

	interface EvalRecommendation {
		tier: "performance" | "budget" | "balanced";
		modelId: string;
		modelName: string;
		providerName: string;
		rationale: string;
		projectedMonthlyCost?: number;
		projectedMonthlyCostUsd?: number;
		projectedCostPerRequestUsd?: number;
		projectedAnnualCostUsd?: number;
		observedTestRunCostUsd?: number;
	}

	interface Evaluation {
		_id: string;
		name: string;
		description?: string;
		teamId: string;
		presetId?: string;
		datasetId: string;
		datasetVersion: number;
		modelIds: string[];
		modelSnapshots?: Array<RunModelSnapshot & { modelId: string }>;
		config: {
			metrics: string[];
			runsPerSample: number;
			temperature?: number;
		};
		status: "queued" | "running" | "completed" | "failed" | "cancelled";
		errorMessage?: string;
		definitionId?: string;
		presetId?: string;
		startedAt?: string;
		completedAt?: string;
		summary?: { modelResults: ModelResult[] };
		recommendations?: {
			presetName: string;
			generatedAt: string;
			recommendations: EvalRecommendation[];
		};
		createdAt: string;
	}

	interface Props {
		orgId: string;
		evaluationId: string;
		onback: () => void;
	}

	let { orgId, evaluationId, onback }: Props = $props();

	let evaluation = $state<Evaluation | null>(null);
	let results = $state<EvaluationResult[]>([]);
	let modelNames = $state<Record<string, string>>({});
	let loading = $state(true);
	let error = $state<string | null>(null);

	let activeTab = $state<"summary" | "details" | "samples">("summary");
	let expandedSample = $state<number | null>(null);
	let selectedModelFilter = $state<string>("all");
	let showShareModal = $state(false);
	let pollProgressPct = $state<number | null>(null);
	let rerunBusy = $state(false);
	let rerunError = $state<string | null>(null);

	let sortedModelResults = $derived(
		evaluation?.summary?.modelResults
			? [...evaluation.summary.modelResults].sort((a, b) => a.rank - b.rank)
			: [],
	);

	let metrics = $derived(evaluation?.config.metrics ?? []);

	let filteredResults = $derived(
		selectedModelFilter === "all"
			? results
			: results.filter((r) => r.modelId === selectedModelFilter),
	);

	let uniqueSampleIndices = $derived(
		[...new Set(filteredResults.map((r) => r.sampleIndex))].sort(
			(a, b) => a - b,
		),
	);

	async function rerunEvaluation() {
		const definitionId = evaluation?.definitionId;
		if (!definitionId) return;
		rerunBusy = true;
		rerunError = null;
		try {
			const run = await createEvaluationRun(orgId, definitionId, { trigger: "manual_rerun" });
			if (evaluation?.presetId && run._id) {
				window.location.href = FIND_ROUTES.workspaceEvaluationRunResults(
					evaluation.presetId,
					definitionId,
					run._id,
				);
				return;
			}
			window.location.href = `/app/evaluations/${run._id}`;
		} catch (err) {
			rerunError = err instanceof Error ? err.message : "Could not start a new run";
			rerunBusy = false;
		}
	}

	function toggleSample(index: number) {
		expandedSample = expandedSample === index ? null : index;
	}

	function formatScore(value: number, metric: string): string {
		if (metric === "hallucinationRate") {
			return `${(value * 100).toFixed(1)}%`;
		}
		return (value * 100).toFixed(1) + "%";
	}

	function scoreColorClass(value: number, metric: string): string {
		const effective =
			metric === "hallucinationRate" ? 1 - value : value;
		if (effective >= 0.8) return "text-green-600 dark:text-green-400";
		if (effective >= 0.6)
			return "text-yellow-600 dark:text-yellow-400";
		return "text-red-600 dark:text-red-400";
	}

	function formatDate(dateStr: string): string {
		return new Date(dateStr).toLocaleString("en-US", {
			dateStyle: "medium",
			timeStyle: "short",
		});
	}

	function formatDuration(start: string, end: string): string {
		const ms = new Date(end).getTime() - new Date(start).getTime();
		if (ms < 1000) return `${ms}ms`;
		return `${(ms / 1000).toFixed(1)}s`;
	}

	function snapshotFor(modelId: string) {
		return evaluation?.modelSnapshots?.find((item) => item.modelId === modelId);
	}

	function getModelName(modelId: string): string {
		return runModelTitle(snapshotFor(modelId), modelNames[modelId]);
	}

	function getModelDetail(modelId: string): string {
		const snapshot = snapshotFor(modelId);
		const served = distinctServedModel(
			results.filter((row) => row.modelId === modelId).map((row) => row.metadata?.servedModel),
			snapshot?.requestedInferenceId,
		);
		if (!snapshot && modelNames[modelId]) return modelId;
		return runModelDetail(snapshot, { servedModel: served, fallbackId: modelId });
	}

	async function loadCatalogNames(ids: string[]) {
		const missing = ids.filter((id) => id && !modelNames[id] && !snapshotFor(id)?.displayName);
		if (missing.length === 0) return;
		const loaded = await Promise.all(
			missing.map(async (id) => {
				const res = await fetch(`/api/models/${id}`);
				if (!res.ok) return null;
				const data = (await res.json()) as { model?: { _id?: string; displayName?: string } };
				return data.model ?? null;
			}),
		);
		const names = { ...modelNames };
		for (const model of loaded) {
			if (!model?._id || !model.displayName) continue;
			names[String(model._id)] = model.displayName;
		}
		modelNames = names;
	}

	$effect(() => {
		void loadReportWithPolling();
	});

	async function loadReportWithPolling() {
		loading = true;
		error = null;
		pollProgressPct = null;
		try {
			const evalRes = await fetch(`/api/orgs/${orgId}/evaluations/${evaluationId}`);
			if (!evalRes.ok) {
				const data = (await evalRes.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `Failed to load evaluation`);
			}
			let current = (await evalRes.json()) as Evaluation;
			evaluation = current;

			if (current.status === "queued" || current.status === "running") {
				const terminal = await pollEvaluationUntilDone(orgId, evaluationId, {
					onTick: (ev) => {
						current = ev as unknown as Evaluation;
						evaluation = current;
						pollProgressPct = progressPercent(
							ev.progress as { completed: number; total: number } | undefined,
						);
					},
				});
				evaluation = terminal.evaluation as unknown as Evaluation;
			}

			if (evaluation?.modelIds?.length) {
				await loadCatalogNames(evaluation.modelIds);
			}

			if (evaluation?.status === "completed") {
				const resultsRes = await fetch(
					`/api/orgs/${orgId}/evaluations/${evaluationId}/results?limit=500`,
				);
				if (resultsRes.ok) {
					const data = (await resultsRes.json()) as { results: EvaluationResult[] };
					results = data.results;
				}
			}
		} catch (err) {
			error =
				err instanceof Error ? err.message : "Failed to load report";
		} finally {
			loading = false;
		}
	}
</script>

<div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
	<!-- Header -->
	<div class="flex items-center justify-between mb-6">
		<div class="flex items-center gap-3">
			<button class="btn btn--ghost btn--icon" onclick={onback} aria-label="Back to evaluations">
				<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
				</svg>
			</button>
			<div>
				<h1 class="text-2xl font-bold text-slate-900 dark:text-white">
					{evaluation?.name ?? "Evaluation Report"}
				</h1>
				{#if evaluation}
					<p class="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
						{formatDate(evaluation.createdAt)}
						{#if evaluation.startedAt && evaluation.completedAt}
							&middot; Duration: {formatDuration(evaluation.startedAt, evaluation.completedAt)}
						{/if}
					</p>
				{/if}
			</div>
		</div>
		{#if evaluation?.status === "completed"}
			<div class="flex items-center gap-2">
				<button
					class="btn btn--secondary"
					onclick={() => (showShareModal = true)}
				>
					<svg class="w-4 h-4 mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7.217 10.907a2.25 2.25 0 100 2.186m0-2.186c.18.324.283.696.283 1.093s-.103.77-.283 1.093m0-2.186l9.566-5.314m-9.566 7.5l9.566 5.314m0 0a2.25 2.25 0 103.935 2.186 2.25 2.25 0 00-3.935-2.186zm0-12.814a2.25 2.25 0 103.933-2.185 2.25 2.25 0 00-3.933 2.185z" />
					</svg>
					Share
				</button>
				<ExportMenu {orgId} {evaluationId} evaluationName={evaluation.name} />
			</div>
		{/if}
	</div>

	<!-- Error -->
	{#if error}
		<div class="card p-6 text-center">
			<p class="text-sm text-danger mb-3">{error}</p>
			<button class="btn btn--secondary text-sm" onclick={() => void loadReportWithPolling()}>Retry</button>
		</div>

	<!-- Loading -->
	{:else if loading}
		<div class="space-y-4">
			{#each Array(3) as _}
				<div class="card p-6 animate-pulse">
					<div class="h-5 bg-slate-200 dark:bg-gray-700 rounded w-1/4 mb-3"></div>
					<div class="h-4 bg-slate-100 dark:bg-gray-800 rounded w-full mb-2"></div>
					<div class="h-4 bg-slate-100 dark:bg-gray-800 rounded w-3/4"></div>
				</div>
			{/each}
		</div>

	<!-- Non-completed states -->
	{:else if evaluation && evaluation.status !== "completed"}
		<div class="card p-12 text-center">
			{#if evaluation.status === "running" || evaluation.status === "queued"}
				<div class="mx-auto w-12 h-12 rounded-full border-4 border-primary border-t-transparent animate-spin mb-4"></div>
				<h3 class="text-base font-medium text-slate-900 dark:text-white mb-1">
					{evaluation.status === "queued" ? "Evaluation Queued" : "Evaluation Running"}
				</h3>
				<p class="text-sm text-slate-500 dark:text-slate-400">Results will appear here once complete.</p>
				{#if pollProgressPct != null}
					<div class="mt-4 max-w-xs mx-auto">
						<div class="h-2 rounded-full bg-slate-200 dark:bg-gray-700 overflow-hidden">
							<div class="h-full bg-primary transition-all" style="width: {pollProgressPct}%"></div>
						</div>
						<p class="text-xs text-slate-500 mt-1">{pollProgressPct}%</p>
					</div>
				{/if}
			{:else if evaluation.status === "failed"}
				{@const failureMessage = evaluation.errorMessage?.trim() || EVALUATION_INTERNAL_FAILURE_MESSAGE}
				<h3 class="text-base font-medium text-danger mb-1">Evaluation Failed</h3>
				<p class="text-sm text-danger">{failureMessage}</p>
				{#if isInsufficientCreditsFailure(failureMessage)}
					<a href="/app/settings/billing" class="mt-3 inline-block text-sm font-medium text-primary hover:underline">
						Add credits
					</a>
				{/if}
				{#if evaluation.definitionId}
					<div class="mt-4">
						<button
							type="button"
							class="btn btn--primary text-sm"
							disabled={rerunBusy}
							onclick={rerunEvaluation}
						>
							{rerunBusy ? "Starting…" : "Run again"}
						</button>
						{#if rerunError}
							<p class="mt-2 text-sm text-danger">{rerunError}</p>
						{/if}
					</div>
				{/if}
			{:else}
				<h3 class="text-base font-medium text-slate-500 mb-1">Evaluation Cancelled</h3>
				<p class="text-sm text-slate-400">This evaluation was cancelled.</p>
			{/if}
		</div>

	<!-- Completed: Tabs -->
	{:else if evaluation}
		<!-- Tab nav -->
		<div class="flex border-b border-slate-200 dark:border-gray-700 mb-6">
			{#each [{ id: "summary", label: "Summary" }, { id: "details", label: "Per-Model" }, { id: "samples", label: "Per-Sample" }] as tab (tab.id)}
				<button
					class="px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors
						{activeTab === tab.id
							? 'border-primary text-primary'
							: 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'}"
					onclick={() => (activeTab = tab.id as typeof activeTab)}
				>
					{tab.label}
				</button>
			{/each}
		</div>

		<!-- Summary Tab -->
		{#if activeTab === "summary"}
			<div class="space-y-6">
				<!-- Rankings table -->
				<div class="card">
					<div class="card-header">
						<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Model Rankings</h3>
					</div>
					<div class="overflow-x-auto">
						<table class="w-full text-sm">
							<thead>
								<tr class="border-b border-slate-200 dark:border-gray-700">
									<th class="text-left px-4 py-3 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide">Rank</th>
									<th class="text-left px-4 py-3 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide">Model</th>
									{#each metrics as metric (metric)}
										<th class="text-right px-4 py-3 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide">{metric}</th>
									{/each}
								</tr>
							</thead>
							<tbody>
								{#each sortedModelResults as mr (mr.modelId)}
									<tr class="border-b border-slate-100 dark:border-gray-800 {mr.rank === 1 ? 'bg-green-50/50 dark:bg-green-900/10' : ''}">
										<td class="px-4 py-3">
											<span class="inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold
												{mr.rank === 1 ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300' :
												mr.rank === 2 ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300' :
												'bg-slate-100 text-slate-600 dark:bg-gray-700 dark:text-slate-400'}">
												{mr.rank}
											</span>
										</td>
										<td class="px-4 py-3 font-medium text-slate-900 dark:text-white">
											{getModelName(mr.modelId)}
											<p class="text-xs font-normal text-slate-500 dark:text-slate-400">{getModelDetail(mr.modelId)}</p>
										</td>
										{#each metrics as metric (metric)}
											<td class="px-4 py-3 text-right font-mono {scoreColorClass(mr.scores[metric] ?? 0, metric)}">
												{formatScore(mr.scores[metric] ?? 0, metric)}
											</td>
										{/each}
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</div>

				<!-- Summary stats -->
				<div class="grid gap-4 sm:grid-cols-3">
					<div class="card p-4">
						<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">Models Evaluated</p>
						<p class="text-2xl font-bold text-slate-900 dark:text-white">{evaluation.modelIds.length}</p>
					</div>
					<div class="card p-4">
						<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">Total Results</p>
						<p class="text-2xl font-bold text-slate-900 dark:text-white">{results.length}</p>
					</div>
					<div class="card p-4">
						<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">Metrics</p>
						<p class="text-2xl font-bold text-slate-900 dark:text-white">{metrics.length}</p>
					</div>
				</div>
				{#if evaluation.recommendations?.recommendations?.length}
					<div class="card">
						<div class="card-header">
							<h3 class="text-sm font-semibold text-slate-900 dark:text-white">
								Three-tier recommendations
							</h3>
							<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
								From this evaluation run
								{#if evaluation.recommendations.presetName}
									&middot; {evaluation.recommendations.presetName}
								{/if}
							</p>
						</div>
						<div class="card-body grid gap-4 sm:grid-cols-3">
							{#each evaluation.recommendations.recommendations as rec (rec.tier)}
								<div
									class="rounded-lg border border-slate-200 dark:border-gray-700 p-4 space-y-2"
								>
									<span
										class="inline-block text-xs font-semibold uppercase tracking-wide px-2 py-0.5 rounded bg-slate-100 dark:bg-gray-800 text-slate-700 dark:text-slate-300"
									>
										{rec.tier}
									</span>
									<p class="text-sm font-semibold text-slate-900 dark:text-white">
										{rec.modelName}
									</p>
									<p class="text-xs text-slate-500 dark:text-slate-400">{rec.providerName}</p>
									<p class="text-sm text-slate-600 dark:text-slate-400 leading-snug">
										{rec.rationale}
									</p>
									<p class="text-xs text-slate-500">
										Observed test run:
										{rec.observedTestRunCostUsd == null ? "—" : `$${rec.observedTestRunCostUsd.toFixed(6)}`}
										· Projected monthly:
										{rec.projectedMonthlyCostUsd == null ? "workload required" : `$${rec.projectedMonthlyCostUsd.toFixed(2)}`}
										· Per request:
										{rec.projectedCostPerRequestUsd == null ? "—" : `$${rec.projectedCostPerRequestUsd.toFixed(6)}`}
										· Annual:
										{rec.projectedAnnualCostUsd == null ? "—" : `$${rec.projectedAnnualCostUsd.toFixed(2)}`}
									</p>
								</div>
							{/each}
						</div>
					</div>
				{/if}
				</div>

		<!-- Per-Model Tab -->
		{:else if activeTab === "details"}
			<div class="space-y-4">
				{#each sortedModelResults as mr (mr.modelId)}
					{@const modelResults = results.filter((r) => r.modelId === mr.modelId)}
					{@const avgLatency = modelResults.length > 0 ? Math.round(modelResults.reduce((s, r) => s + r.metadata.latencyMs, 0) / modelResults.length) : 0}
					{@const totalCost = modelResults.reduce((s, r) => s + r.metadata.cost, 0)}

					<div class="card">
						<div class="card-header flex items-center justify-between">
							<div class="flex items-center gap-2">
								<span class="inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold bg-slate-100 text-slate-600 dark:bg-gray-700 dark:text-slate-400">
									{mr.rank}
								</span>
								<h3 class="text-sm font-semibold text-slate-900 dark:text-white">
									{getModelName(mr.modelId)}
								</h3>
							</div>
							<div class="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
								<span>Avg Latency: {avgLatency}ms</span>
								<span>Cost: ${totalCost.toFixed(4)}</span>
							</div>
						</div>
						<div class="card-body">
							<div class="grid gap-3 sm:grid-cols-3">
								{#each metrics as metric (metric)}
									{@const score = mr.scores[metric] ?? 0}
									<div class="flex items-center justify-between p-2 rounded bg-slate-50 dark:bg-gray-800/50">
										<span class="text-xs text-slate-600 dark:text-slate-400 capitalize">{metric}</span>
										<span class="text-sm font-mono font-medium {scoreColorClass(score, metric)}">
											{formatScore(score, metric)}
										</span>
									</div>
								{/each}
							</div>
						</div>
					</div>
				{/each}
			</div>

		<!-- Per-Sample Tab -->
		{:else if activeTab === "samples"}
			<div class="space-y-2">
				<!-- Model filter -->
				<div class="flex items-center gap-3 mb-4">
					<label for="model-filter" class="text-sm text-slate-600 dark:text-slate-400">Filter by model:</label>
					<select id="model-filter" class="form-input w-auto text-sm" bind:value={selectedModelFilter}>
						<option value="all">All Models</option>
						{#each evaluation.modelIds as modelId (modelId)}
							<option value={modelId}>{getModelName(modelId)}</option>
						{/each}
					</select>
				</div>

				{#each uniqueSampleIndices as sampleIndex (sampleIndex)}
					{@const sampleResults = filteredResults.filter((r) => r.sampleIndex === sampleIndex)}
					{@const firstResult = sampleResults[0]}
					{@const isExpanded = expandedSample === sampleIndex}

					<div class="card">
						<button
							class="w-full p-4 text-left flex items-center justify-between"
							onclick={() => toggleSample(sampleIndex)}
						>
							<div class="min-w-0 flex-1">
								<span class="text-xs font-medium text-slate-500 dark:text-slate-400">Sample {sampleIndex + 1}</span>
								{#if firstResult}
									<p class="text-sm text-slate-900 dark:text-white truncate mt-0.5">{firstResult.input}</p>
								{/if}
							</div>
							<svg
								class="w-5 h-5 text-slate-400 shrink-0 ml-3 transition-transform {isExpanded ? 'rotate-180' : ''}"
								fill="none" stroke="currentColor" viewBox="0 0 24 24"
							>
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
							</svg>
						</button>

						{#if isExpanded && firstResult}
							<div class="border-t border-slate-200 dark:border-gray-700 p-4 space-y-4">
								<div class="grid gap-3 sm:grid-cols-2">
									<div>
										<p class="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Input</p>
										<p class="text-sm text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-gray-800/50 rounded p-2 whitespace-pre-wrap">{firstResult.input}</p>
									</div>
									<div>
										<p class="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Expected Output</p>
										<p class="text-sm text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-gray-800/50 rounded p-2 whitespace-pre-wrap">{firstResult.expectedOutput}</p>
									</div>
								</div>

								{#each sampleResults as result (result._id)}
									<div class="border border-slate-200 dark:border-gray-700 rounded-lg p-3">
										<div class="flex items-center justify-between mb-2">
											<span class="text-xs font-medium text-slate-700 dark:text-slate-300">
												{getModelName(result.modelId)} — Run {result.runIndex + 1}
											</span>
											<span class="text-xs text-slate-500 dark:text-slate-400">
												{result.metadata.latencyMs}ms &middot; {result.metadata.tokenCount} tokens
											</span>
										</div>
										<p class="text-sm text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-gray-800/50 rounded p-2 mb-2 whitespace-pre-wrap">{result.actualOutput}</p>
										<ResponseUsage
											latencyMs={result.metadata.latencyMs}
											usage={usageFromStoredMetrics(result.metadata)}
											estimatedCostUsd={result.metadata.cost}
										/>
										<div class="flex flex-wrap gap-2 mt-2">
											{#each metrics as metric (metric)}
												{@const score = result.scores[metric]}
												{#if score !== undefined}
													<span class="text-xs font-mono {scoreColorClass(score, metric)}">
														{metric}: {formatScore(score, metric)}
													</span>
												{/if}
											{/each}
										</div>
									</div>
								{/each}
							</div>
						{/if}
					</div>
				{/each}

				{#if uniqueSampleIndices.length === 0}
					<div class="card p-8 text-center">
						<p class="text-sm text-slate-500 dark:text-slate-400">No sample results available.</p>
					</div>
				{/if}
			</div>
		{/if}
	{/if}
</div>

{#if showShareModal}
	<ShareModal
		{orgId}
		{evaluationId}
		onclose={() => (showShareModal = false)}
		onsuccess={() => (showShareModal = false)}
	/>
{/if}
