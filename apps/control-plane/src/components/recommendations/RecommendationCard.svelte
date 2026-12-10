<script lang="ts">
	interface LatencyEstimates {
		p50: number | null;
		p95: number | null;
		p99: number | null;
	}

	interface Recommendation {
		tier: "performance" | "budget" | "balanced";
		modelId: string;
		providerId: string;
		modelName: string;
		providerName: string;
		projectedMonthlyCost?: number;
		projectedMonthlyCostUsd?: number;
		projectedCostPerRequestUsd?: number;
		projectedAnnualCostUsd?: number;
		performanceScores: Record<string, number>;
		complianceStatus: Record<string, boolean>;
		latencyEstimates: LatencyEstimates;
		rationale: string;
	}

	interface Props {
		recommendation: Recommendation;
		isSelected: boolean;
		selecting: boolean;
		onSelect: (tier: Recommendation["tier"]) => void;
	}

	let { recommendation, isSelected, selecting, onSelect }: Props = $props();

	const tierConfig = $derived.by(() => {
		switch (recommendation.tier) {
			case "performance":
				return {
					label: "Performance",
					color: "text-amber-600 dark:text-amber-400",
					bg: "bg-amber-50 dark:bg-amber-900/20",
					border: "border-amber-300 dark:border-amber-700",
					badgeCls: "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200",
					icon: "⚡",
				};
			case "budget":
				return {
					label: "Budget",
					color: "text-emerald-600 dark:text-emerald-400",
					bg: "bg-emerald-50 dark:bg-emerald-900/20",
					border: "border-emerald-300 dark:border-emerald-700",
					badgeCls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200",
					icon: "💰",
				};
			case "balanced":
				return {
					label: "Balanced",
					color: "text-sky-600 dark:text-sky-400",
					bg: "bg-sky-50 dark:bg-sky-900/20",
					border: "border-sky-300 dark:border-sky-700",
					badgeCls: "bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200",
					icon: "⚖️",
				};
		}
	});

	const leaderboardScoreEntries = $derived(
		Object.entries(recommendation.performanceScores).slice(0, 5),
	);

	const complianceEntries = $derived(
		Object.entries(recommendation.complianceStatus),
	);

	function formatCost(cost: number): string {
		return cost.toLocaleString("en-US", {
			style: "currency",
			currency: "USD",
			minimumFractionDigits: 2,
			maximumFractionDigits: 2,
		});
	}

	function formatLatency(ms: number | null): string {
		if (ms === null) return "N/A";
		return `${ms}ms`;
	}
</script>

<div
	class="card flex flex-col {isSelected ? `ring-2 ring-offset-2 dark:ring-offset-gray-900 ${recommendation.tier === 'performance' ? 'ring-amber-500' : recommendation.tier === 'budget' ? 'ring-emerald-500' : 'ring-sky-500'}` : ''}"
>
	<!-- Tier header -->
	<div class="card-header {tierConfig.bg} flex items-center justify-between">
		<div class="flex items-center gap-2">
			<span class="text-lg">{tierConfig.icon}</span>
			<span class="font-semibold {tierConfig.color}">{tierConfig.label}</span>
		</div>
		{#if isSelected}
			<span class="badge {tierConfig.badgeCls}">Selected</span>
		{/if}
	</div>

	<div class="card-body flex flex-col gap-5">
		<!-- Model & provider -->
		<div>
			<h3 class="text-lg font-semibold text-slate-900 dark:text-white">
				{recommendation.modelName}
			</h3>
			<p class="text-sm text-slate-500 dark:text-slate-400">
				{recommendation.providerName}
			</p>
		</div>

		<!-- Projected cost -->
		<div class="rounded-lg {tierConfig.bg} px-4 py-3">
			<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide">
				Projected Monthly Cost
			</p>
			<p class="text-2xl font-bold {tierConfig.color} mt-1">
				{recommendation.projectedMonthlyCostUsd != null
					? formatCost(recommendation.projectedMonthlyCostUsd)
					: "Workload required"}
			</p>
			<p class="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
				Based on the declared workload profile
			</p>
			{#if recommendation.projectedCostPerRequestUsd != null}
				<p class="text-xs text-slate-500 mt-1">
					{formatCost(recommendation.projectedCostPerRequestUsd)}/request ·
					{recommendation.projectedAnnualCostUsd == null ? "—" : `${formatCost(recommendation.projectedAnnualCostUsd)}/year`}
				</p>
			{/if}
		</div>

		<!-- Benchmark scores -->
		{#if leaderboardScoreEntries.length > 0}
			<div>
				<h4 class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">
					Performance Scores
				</h4>
				<div class="space-y-2">
					{#each leaderboardScoreEntries as [name, score] (name)}
						<div class="flex items-center justify-between text-sm">
							<span class="text-slate-600 dark:text-slate-300 capitalize">{name}</span>
							<div class="flex items-center gap-2">
								<div class="w-24 h-1.5 rounded-full bg-slate-200 dark:bg-gray-700">
									<div
										class="h-full rounded-full {recommendation.tier === 'performance' ? 'bg-amber-500' : recommendation.tier === 'budget' ? 'bg-emerald-500' : 'bg-sky-500'}"
										style="width: {Math.min(score, 100)}%"
									></div>
								</div>
								<span class="text-slate-700 dark:text-slate-200 font-medium w-12 text-right">
									{typeof score === "number" ? score.toFixed(1) : score}
								</span>
							</div>
						</div>
					{/each}
				</div>
			</div>
		{/if}

		<!-- Compliance -->
		<div>
			<h4 class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">
				Compliance
			</h4>
			<div class="flex flex-wrap gap-1.5">
				{#each complianceEntries as [name, status] (name)}
					<span class="badge {status ? 'badge--success' : 'badge--danger'}">
						{name.toUpperCase()} {status ? "✓" : "✗"}
					</span>
				{/each}
			</div>
		</div>

		<!-- Latency -->
		<div>
			<h4 class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">
				Latency Estimates
			</h4>
			<div class="grid grid-cols-3 gap-2 text-center">
				<div class="rounded-lg bg-slate-50 dark:bg-gray-900 px-2 py-1.5">
					<p class="text-xs text-slate-400">p50</p>
					<p class="text-sm font-medium text-slate-700 dark:text-slate-200">
						{formatLatency(recommendation.latencyEstimates.p50)}
					</p>
				</div>
				<div class="rounded-lg bg-slate-50 dark:bg-gray-900 px-2 py-1.5">
					<p class="text-xs text-slate-400">p95</p>
					<p class="text-sm font-medium text-slate-700 dark:text-slate-200">
						{formatLatency(recommendation.latencyEstimates.p95)}
					</p>
				</div>
				<div class="rounded-lg bg-slate-50 dark:bg-gray-900 px-2 py-1.5">
					<p class="text-xs text-slate-400">p99</p>
					<p class="text-sm font-medium text-slate-700 dark:text-slate-200">
						{formatLatency(recommendation.latencyEstimates.p99)}
					</p>
				</div>
			</div>
		</div>

		<!-- Rationale -->
		<div class="rounded-lg border border-slate-200 dark:border-gray-700 px-4 py-3">
			<h4 class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">
				Why this model?
			</h4>
			<p class="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
				{recommendation.rationale}
			</p>
		</div>
	</div>

	<!-- Select action -->
	<div class="px-6 py-4 border-t border-slate-200 dark:border-gray-700 mt-auto">
		{#if isSelected}
			<button class="btn btn--secondary w-full" disabled>
				Selected
			</button>
		{:else}
			<button aria-busy={selecting}
				class="btn btn--primary w-full"
				disabled={selecting}
				onclick={() => onSelect(recommendation.tier)}
			>
				{#if selecting}
					Selecting…
				{:else}
					Select {tierConfig.label}
				{/if}
			</button>
		{/if}
	</div>
</div>
