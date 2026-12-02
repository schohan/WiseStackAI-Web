<script lang="ts">
	import DecisionComments from "./DecisionComments.svelte";
	import { workspaceTabPageClass } from "../../lib/find/workspace-tab-layout";

	interface Recommendation {
		tier: string;
		modelId: string;
		providerId: string;
		modelName: string;
		providerName: string;
		projectedMonthlyCost?: number;
		projectedMonthlyCostUsd?: number;
		projectedCostPerRequestUsd?: number;
		projectedAnnualCostUsd?: number;
		observedTestRunCostUsd?: number;
		performanceScores: Record<string, number>;
		complianceStatus: Record<string, boolean>;
		latencyEstimates: { p50: number | null; p95: number | null; p99: number | null };
		rationale: string;
	}

	interface RecommendationSet {
		presetName: string;
		generatedAt: string;
		recommendations: Recommendation[];
		selectedTier: string;
		selectedBy: string | null;
		selectedAt: string | null;
		overrideReason: string | null;
		metadata: {
			totalModelsConsidered: number;
			modelsExcluded: number;
			unsatisfiedConstraints?: string[];
		};
	}

	interface Benchmark {
		_id: string;
		name: string;
		description?: string;
		teamId: string;
		datasetId: string;
		datasetVersion: number;
		modelIds: string[];
		/** Absent on a decision picked without a benchmark. */
		config?: {
			metrics: string[];
			runsPerSample: number;
			temperature?: number;
		};
		kind?: string;
		recommendation?: { withoutBenchmark?: { reason: string } };
		approvedModel?: { withoutBenchmark?: { reason: string } };
		status: string;
		summary?: {
			modelResults: Array<{
				modelId: string;
				scores: Record<string, number>;
				rank: number;
			}>;
		};
		recommendations?: RecommendationSet;
		createdAt: string;
		completedAt?: string;
	}

	interface TimelineEvent {
		type: string;
		timestamp: string;
		label: string;
		actorName?: string | null;
		note?: string;
	}

	interface DecisionDetail {
		benchmark: Benchmark;
		modelNames: Record<string, string>;
		datasetName: string | null;
		presetName: string | null;
		selectedByName: string | null;
		timeline: TimelineEvent[];
	}

	interface Props {
		orgId: string;
		benchmarkId: string;
		embedded?: boolean;
		onback: () => void;
		/** Shows "Download brief" (needs benchmark.export). */
		canExportBrief?: boolean;
	}

	let { orgId, benchmarkId, embedded = false, onback, canExportBrief = false }: Props = $props();

	let detail = $state<DecisionDetail | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);

	const tierOrder = ["performance", "balanced", "budget"];

	const tierStyles: Record<string, { label: string; badgeClass: string; ringClass: string }> = {
		performance: {
			label: "Performance",
			badgeClass: "badge--info",
			ringClass: "ring-blue-400 dark:ring-blue-500",
		},
		balanced: {
			label: "Balanced",
			badgeClass: "badge--warning",
			ringClass: "ring-amber-400 dark:ring-amber-500",
		},
		budget: {
			label: "Budget",
			badgeClass: "badge--success",
			ringClass: "ring-emerald-400 dark:ring-emerald-500",
		},
		manual: {
			label: "No benchmark",
			badgeClass: "badge--neutral",
			ringClass: "ring-slate-400 dark:ring-slate-500",
		},
	};

	const timelineIcons: Record<string, string> = {
		created: "M12 9v6m3-3H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z",
		started: "M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 010 1.972l-11.54 6.347a1.125 1.125 0 01-1.667-.986V5.653z",
		completed: "M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
		recommendation_generated: "M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z",
		selection_made: "M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.562.562 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.562.562 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z",
		recommendation: "M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
		decision: "M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
		override: "M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0z",
		policy: "M9 12.75l2.25 2.25L15 9.75M12 3l7.5 3v5.25c0 4.5-3.15 8.7-7.5 9.75-4.35-1.05-7.5-5.25-7.5-9.75V6L12 3z",
		role: "M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0z",
	};

	async function fetchDetail() {
		loading = true;
		error = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/decisions/${benchmarkId}`);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			detail = (await res.json()) as DecisionDetail;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load decision";
		} finally {
			loading = false;
		}
	}

	function formatDateTime(dateStr: string): string {
		return new Date(dateStr).toLocaleString("en-US", {
			month: "short",
			day: "numeric",
			year: "numeric",
			hour: "numeric",
			minute: "2-digit",
		});
	}

	function formatCost(cost: number): string {
		return `$${cost.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
	}

	function formatScore(value: number): string {
		return (value * 100).toFixed(1) + "%";
	}

	function sortedRecommendations(recs: Recommendation[]): Recommendation[] {
		return [...recs].sort(
			(a, b) => tierOrder.indexOf(a.tier) - tierOrder.indexOf(b.tier),
		);
	}

	$effect(() => {
		fetchDetail();
	});
</script>

<div class={workspaceTabPageClass(embedded)}>
	<!-- Back button -->
	<button
		class="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 mb-4"
		onclick={onback}
	>
		<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.75 19.5L8.25 12l7.5-7.5" />
		</svg>
		Back to Decision History
	</button>

	{#if loading}
		<div class="space-y-4">
			<div class="card p-6 animate-pulse">
				<div class="h-6 bg-slate-200 dark:bg-gray-700 rounded w-1/3 mb-3"></div>
				<div class="h-4 bg-slate-100 dark:bg-gray-800 rounded w-2/3 mb-2"></div>
				<div class="h-4 bg-slate-100 dark:bg-gray-800 rounded w-1/2"></div>
			</div>
			<div class="grid grid-cols-1 md:grid-cols-3 gap-4">
				{#each Array(3) as _}
					<div class="card p-5 animate-pulse">
						<div class="h-5 bg-slate-200 dark:bg-gray-700 rounded w-1/2 mb-3"></div>
						<div class="h-4 bg-slate-100 dark:bg-gray-800 rounded w-full mb-2"></div>
						<div class="h-4 bg-slate-100 dark:bg-gray-800 rounded w-3/4"></div>
					</div>
				{/each}
			</div>
		</div>
	{:else if error}
		<div class="card p-6 text-center">
			<p class="text-sm text-danger mb-3">{error}</p>
			<button class="btn btn--secondary text-sm" onclick={fetchDetail}>Retry</button>
		</div>
	{:else if detail}
		{@const ev = detail.benchmark}
		{@const recs = ev.recommendations}
		{@const selectedTier = recs?.selectedTier}

		<!-- Decision header -->
		<div class="card p-6 mb-6">
			<div class="flex items-start justify-between gap-4 mb-4">
				<div>
					<h1 class="text-xl font-bold text-slate-900 dark:text-white mb-1">
						{ev.name}
					</h1>
					{#if ev.description}
						<p class="text-sm text-slate-600 dark:text-slate-400">{ev.description}</p>
					{/if}
				</div>
				<div class="flex flex-wrap items-center justify-end gap-2">
					{#if selectedTier}
						{@const style = tierStyles[selectedTier] ?? { label: selectedTier, badgeClass: "bg-slate-200 text-slate-600", ringClass: "" }}
						<span class="badge {style.badgeClass} text-sm px-3 py-1">{style.label} Tier Selected</span>
					{/if}
					{#if canExportBrief}
						<a class="btn btn--secondary text-sm" href="/api/orgs/{orgId}/decisions/{benchmarkId}/brief?format=md" download>
							Download brief
						</a>
					{/if}
				</div>
			</div>

			<div class="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
				<div>
					<span class="block text-xs text-slate-500 dark:text-slate-400 mb-0.5">Preset</span>
					<span class="font-medium text-slate-900 dark:text-white">{detail.presetName ?? "—"}</span>
				</div>
				<div>
					<span class="block text-xs text-slate-500 dark:text-slate-400 mb-0.5">Dataset</span>
					<span class="font-medium text-slate-900 dark:text-white">{detail.datasetName ?? "—"}</span>
				</div>
				<div>
					<span class="block text-xs text-slate-500 dark:text-slate-400 mb-0.5">Selected By</span>
					<span class="font-medium text-slate-900 dark:text-white">{detail.selectedByName ?? "—"}</span>
				</div>
				<div>
					<span class="block text-xs text-slate-500 dark:text-slate-400 mb-0.5">Decision Date</span>
					<span class="font-medium text-slate-900 dark:text-white">
						{recs?.selectedAt ? formatDateTime(recs.selectedAt) : "—"}
					</span>
				</div>
			</div>

			{#if selectedTier === "manual"}
				<div class="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-900/20">
					<p class="text-sm font-medium text-amber-900 dark:text-amber-100">No benchmark was run. The proposer's reason:</p>
					<p class="mt-1 whitespace-pre-wrap wrap-anywhere text-sm text-slate-800 dark:text-slate-100">{recs?.recommendations[0]?.rationale ?? "—"}</p>
				</div>
			{/if}
			{#if recs?.overrideReason}
				<div class="mt-4 p-3 rounded-md bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
					<p class="text-sm text-amber-800 dark:text-amber-200">
						<span class="font-medium">Override reason:</span> {recs.overrideReason}
					</p>
				</div>
			{/if}
		</div>

		<!-- Three-tier recommendations -->
		{#if recs?.recommendations && recs.recommendations.length > 0}
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white mb-3">Recommendations</h2>
			<div class="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
				{#each sortedRecommendations(recs.recommendations) as rec (rec.tier)}
					{@const isSelected = rec.tier === selectedTier}
					{@const style = tierStyles[rec.tier] ?? { label: rec.tier, badgeClass: "", ringClass: "" }}
					<div
						class="card p-5 {isSelected ? `ring-2 ${style.ringClass}` : ''}"
					>
						<div class="flex items-center justify-between mb-3">
							<span class="badge {style.badgeClass}">{style.label}</span>
							{#if isSelected}
								<span class="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
									<svg class="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
										<path fill-rule="evenodd" d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z" clip-rule="evenodd" />
									</svg>
									Chosen
								</span>
							{/if}
						</div>

						<h3 class="text-sm font-semibold text-slate-900 dark:text-white mb-0.5">
							{rec.modelName}
						</h3>
						<p class="text-xs text-slate-500 dark:text-slate-400 mb-3">{rec.providerName}</p>

						<div class="space-y-2 text-sm">
							<div class="flex justify-between">
								<span class="text-slate-500 dark:text-slate-400">Projected Cost</span>
								<span class="font-medium text-slate-900 dark:text-white">{rec.projectedMonthlyCostUsd == null ? "Workload required" : `${formatCost(rec.projectedMonthlyCostUsd)}/mo`}</span>
							</div>
							{#if rec.projectedCostPerRequestUsd != null}
								<div class="flex justify-between">
									<span class="text-slate-500 dark:text-slate-400">Per request / annual</span>
									<span class="font-medium text-slate-900 dark:text-white">
										{formatCost(rec.projectedCostPerRequestUsd)} / {rec.projectedAnnualCostUsd == null ? "—" : formatCost(rec.projectedAnnualCostUsd)}
									</span>
								</div>
							{/if}

							{#if rec.latencyEstimates.p50 !== null}
								<div class="flex justify-between">
									<span class="text-slate-500 dark:text-slate-400">Latency (p50)</span>
									<span class="font-medium text-slate-900 dark:text-white">{rec.latencyEstimates.p50}ms</span>
								</div>
							{/if}

							{#each Object.entries(rec.performanceScores).slice(0, 3) as [metric, score] (metric)}
								<div class="flex justify-between">
									<span class="text-slate-500 dark:text-slate-400 capitalize">{metric}</span>
									<span class="font-medium text-slate-900 dark:text-white">{formatScore(score)}</span>
								</div>
							{/each}
						</div>

						{#if rec.rationale}
							<div class="mt-3 pt-3 border-t border-slate-100 dark:border-gray-700">
								<p class="text-xs text-slate-600 dark:text-slate-400 italic">{rec.rationale}</p>
							</div>
						{/if}

						<!-- Compliance badges -->
						{#if Object.keys(rec.complianceStatus).length > 0}
							<div class="mt-3 pt-3 border-t border-slate-100 dark:border-gray-700 flex flex-wrap gap-1.5">
								{#each Object.entries(rec.complianceStatus) as [cert, passed] (cert)}
									<span class="badge text-[10px] {passed ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'}">
										{cert}
									</span>
								{/each}
							</div>
						{/if}
					</div>
				{/each}
			</div>

			<!-- Metadata -->
			{#if recs.metadata}
				<div class="text-xs text-slate-400 dark:text-slate-500 mb-6">
					{recs.metadata.totalModelsConsidered} models considered &middot;
					{recs.metadata.modelsExcluded} excluded
					{#if recs.metadata.unsatisfiedConstraints && recs.metadata.unsatisfiedConstraints.length > 0}
						&middot; Unsatisfied: {recs.metadata.unsatisfiedConstraints.join(", ")}
					{/if}
				</div>
			{/if}
		{/if}

		<div class="card p-5 mb-6">
			<DecisionComments {orgId} {benchmarkId} />
		</div>

		<!-- Timeline -->
		{#if detail.timeline.length > 0}
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white mb-3">Timeline</h2>
			<div class="card p-5 mb-6">
				<ol class="relative border-l-2 border-slate-200 dark:border-gray-700 ml-3">
					{#each detail.timeline as event, i (i)}
						{@const icon = timelineIcons[event.type] ?? timelineIcons.created}
						<li class="ml-6 {i < detail.timeline.length - 1 ? 'pb-6' : ''}">
							<span class="absolute -left-3 flex items-center justify-center w-6 h-6 rounded-full bg-white dark:bg-gray-800 border-2 border-slate-300 dark:border-gray-600">
								<svg class="w-3 h-3 text-slate-500 dark:text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d={icon} />
								</svg>
							</span>
							<div>
								<p class="text-sm font-medium text-slate-900 dark:text-white">
									{event.label}{#if event.actorName}<span class="font-normal text-slate-600 dark:text-slate-300">{" "}by {event.actorName}</span>{/if}
								</p>
								<time class="text-xs text-slate-500 dark:text-slate-400">{formatDateTime(event.timestamp)}</time>
								{#if event.note}
									<p class="mt-1 whitespace-pre-wrap wrap-anywhere text-sm text-slate-700 dark:text-slate-300">{event.note}</p>
								{/if}
							</div>
						</li>
					{/each}
				</ol>
			</div>
		{/if}

		{#if !ev.config}
			{@const noBenchmark = ev.recommendation?.withoutBenchmark ?? ev.approvedModel?.withoutBenchmark}
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white mb-3">Evidence</h2>
			<div class="card p-5 text-sm">
				<p class="font-medium text-slate-900 dark:text-white">No benchmark was run.</p>
				{#if noBenchmark?.reason}
					<p class="mt-1 whitespace-pre-wrap wrap-anywhere text-slate-700 dark:text-slate-300">{noBenchmark.reason}</p>
				{/if}
			</div>
		{:else}
		<!-- Benchmark context -->
		<h2 class="text-lg font-semibold text-slate-900 dark:text-white mb-3">Benchmark Context</h2>
		<div class="card p-5">
			<div class="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
				<div>
					<span class="block text-xs text-slate-500 dark:text-slate-400 mb-0.5">Models Evaluated</span>
					<span class="font-medium text-slate-900 dark:text-white">{ev.modelIds.length}</span>
				</div>
				<div>
					<span class="block text-xs text-slate-500 dark:text-slate-400 mb-0.5">Metrics</span>
					<span class="font-medium text-slate-900 dark:text-white">{ev.config.metrics.join(", ")}</span>
				</div>
				<div>
					<span class="block text-xs text-slate-500 dark:text-slate-400 mb-0.5">Runs Per Sample</span>
					<span class="font-medium text-slate-900 dark:text-white">{ev.config.runsPerSample}</span>
				</div>
				<div>
					<span class="block text-xs text-slate-500 dark:text-slate-400 mb-0.5">Dataset Version</span>
					<span class="font-medium text-slate-900 dark:text-white">v{ev.datasetVersion}</span>
				</div>
				<div>
					<span class="block text-xs text-slate-500 dark:text-slate-400 mb-0.5">Status</span>
					<span class="font-medium text-slate-900 dark:text-white capitalize">{ev.status}</span>
				</div>
				{#if ev.config.temperature !== undefined}
					<div>
						<span class="block text-xs text-slate-500 dark:text-slate-400 mb-0.5">Temperature</span>
						<span class="font-medium text-slate-900 dark:text-white">{ev.config.temperature}</span>
					</div>
				{/if}
			</div>

			<!-- Model ranking summary -->
			{#if ev.summary?.modelResults && ev.summary.modelResults.length > 0}
				<div class="mt-4 pt-4 border-t border-slate-100 dark:border-gray-700">
					<h3 class="text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Model Rankings</h3>
					<div class="space-y-1.5">
						{#each ev.summary.modelResults as result (result.modelId)}
							{@const modelName = detail.modelNames[String(result.modelId)] ?? result.modelId}
							<div class="flex items-center gap-3 text-sm">
								<span class="w-6 h-6 flex items-center justify-center rounded-full bg-slate-100 dark:bg-gray-700 text-xs font-medium text-slate-600 dark:text-slate-300">
									{result.rank}
								</span>
								<span class="font-medium text-slate-900 dark:text-white">{modelName}</span>
								<span class="text-xs text-slate-400 dark:text-slate-500 ml-auto">
									{#each Object.entries(result.scores).slice(0, 2) as [metric, score] (metric)}
										<span class="ml-2">{metric}: {formatScore(score)}</span>
									{/each}
								</span>
							</div>
						{/each}
					</div>
				</div>
			{/if}
		</div>
		{/if}
	{/if}
</div>
