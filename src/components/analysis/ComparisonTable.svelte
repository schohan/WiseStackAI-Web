<script lang="ts">
	interface ComparisonModel {
		modelId: string;
		displayName: string;
		identifier: string;
		providerName: string;
		providerSlug: string;
		contextWindow: number;
		status: string;
		dataQuality: string;
	}

	interface PerformanceScore {
		modelId: string;
		raw: number | null;
		normalized: number | null;
	}

	interface PerformanceDimension {
		leaderboardScore: string;
		scores: PerformanceScore[];
	}

	interface CostBreakdown {
		modelId: string;
		input: number;
		output: number;
		total: number;
	}

	interface CostDimension {
		tokensPerDay: number;
		label: string;
		costs: CostBreakdown[];
	}

	interface ComplianceEntry {
		modelId: string;
		hipaa: boolean;
		gdpr: boolean;
		soc2: boolean;
		dataResidency: string[];
	}

	interface LatencyEntry {
		modelId: string;
		p50: number | null;
		p95: number | null;
		p99: number | null;
	}

	interface LatencyDimension {
		percentile: string;
		entries: LatencyEntry[];
	}

	interface ComparisonResult {
		models: ComparisonModel[];
		dimensions: {
			performance: PerformanceDimension[];
			cost: CostDimension[];
			compliance: { entries: ComplianceEntry[] };
			latency: LatencyDimension[];
		};
	}

	interface Props {
		result: ComparisonResult;
		visibleDimensions: {
			performance: boolean;
			cost: boolean;
			compliance: boolean;
			latency: boolean;
		};
		sortKey: string | null;
		sortDirection: "asc" | "desc";
		onsort: (key: string) => void;
	}

	let { result, visibleDimensions, sortKey, sortDirection, onsort }: Props = $props();

	let collapsedSections = $state<Record<string, boolean>>({});

	function toggleSection(section: string) {
		collapsedSections = {
			...collapsedSections,
			[section]: !collapsedSections[section],
		};
	}

	function perfColor(normalized: number | null): string {
		if (normalized === null) return "text-slate-400 dark:text-slate-500";
		if (normalized >= 80) return "text-emerald-600 dark:text-emerald-400";
		if (normalized >= 50) return "text-amber-600 dark:text-amber-400";
		return "text-red-600 dark:text-red-400";
	}

	function perfBg(normalized: number | null): string {
		if (normalized === null) return "bg-slate-100 dark:bg-gray-700";
		if (normalized >= 80) return "bg-emerald-500";
		if (normalized >= 50) return "bg-amber-500";
		return "bg-red-500";
	}

	function costColor(total: number, allTotals: number[]): string {
		const sorted = [...allTotals].sort((a, b) => a - b);
		const rank = sorted.indexOf(total);
		if (rank <= 0) return "text-emerald-600 dark:text-emerald-400";
		if (rank >= sorted.length - 1) return "text-red-600 dark:text-red-400";
		return "text-amber-600 dark:text-amber-400";
	}

	function latencyColor(val: number | null, allVals: (number | null)[]): string {
		if (val === null) return "text-slate-400 dark:text-slate-500";
		const valid = allVals.filter((v): v is number => v !== null);
		if (valid.length === 0) return "text-slate-400 dark:text-slate-500";
		const sorted = [...valid].sort((a, b) => a - b);
		const rank = sorted.indexOf(val);
		if (rank <= 0) return "text-emerald-600 dark:text-emerald-400";
		if (rank >= sorted.length - 1) return "text-red-600 dark:text-red-400";
		return "text-amber-600 dark:text-amber-400";
	}

	function sortIndicator(key: string): string {
		if (sortKey !== key) return "";
		return sortDirection === "asc" ? " \u2191" : " \u2193";
	}

	function formatNumber(n: number): string {
		if (n >= 1000) return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
		if (n >= 1) return n.toFixed(2);
		if (n >= 0.01) return n.toFixed(4);
		return n.toFixed(6);
	}

	function formatLeaderboardScoreName(key: string): string {
		const names: Record<string, string> = {
			mmlu: "MMLU",
			humanEval: "HumanEval",
		};
		return names[key] ?? key.charAt(0).toUpperCase() + key.slice(1);
	}
</script>

<div class="card overflow-hidden">
	<div class="overflow-x-auto">
		<table class="w-full text-sm">
			<!-- Sticky model header -->
			<thead>
				<tr class="bg-slate-50 dark:bg-gray-800/50">
					<th class="sticky left-0 z-10 bg-slate-50 dark:bg-gray-800/50 px-4 py-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider min-w-[180px]">
						Dimension
					</th>
					{#each result.models as model (model.modelId)}
						<th class="px-4 py-3 text-center min-w-[160px]">
							<div class="text-sm font-semibold text-slate-900 dark:text-white">{model.displayName}</div>
							<div class="text-xs text-slate-500 dark:text-slate-400">{model.providerName}</div>
						</th>
					{/each}
				</tr>
			</thead>

			<tbody class="divide-y divide-slate-100 dark:divide-gray-700">
				<!-- Context window row -->
				<tr class="hover:bg-slate-50/50 dark:hover:bg-gray-800/30">
					<td class="sticky left-0 z-10 bg-white dark:bg-gray-800 px-4 py-2.5">
						<button
							class="text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
							onclick={() => onsort("contextWindow")}
						>
							Context Window{sortIndicator("contextWindow")}
						</button>
					</td>
					{#each result.models as model (model.modelId)}
						<td class="px-4 py-2.5 text-center text-sm text-slate-900 dark:text-white">
							{(model.contextWindow / 1000).toFixed(0)}K
						</td>
					{/each}
				</tr>

				<!-- Performance section -->
				{#if visibleDimensions.performance && result.dimensions.performance.length > 0}
					<tr class="bg-slate-50/70 dark:bg-gray-800/40">
						<td
							class="sticky left-0 z-10 bg-slate-50/70 dark:bg-gray-800/40 px-4 py-2 cursor-pointer"
							colspan={result.models.length + 1}
						>
							<button class="flex items-center gap-1.5 w-full text-left" onclick={() => toggleSection("performance")}>
								<svg
									class="w-3.5 h-3.5 text-slate-400 transition-transform {collapsedSections['performance'] ? '' : 'rotate-90'}"
									fill="none" stroke="currentColor" viewBox="0 0 24 24"
								>
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
								</svg>
								<span class="text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider">Performance</span>
							</button>
						</td>
					</tr>
					{#if !collapsedSections["performance"]}
						{#each result.dimensions.performance as dim (dim.leaderboardScore)}
							<tr class="hover:bg-slate-50/50 dark:hover:bg-gray-800/30">
								<td class="sticky left-0 z-10 bg-white dark:bg-gray-800 px-4 py-2.5 pl-8">
									<button
										class="text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
										onclick={() => onsort(`perf:${dim.leaderboardScore}`)}
									>
										{formatLeaderboardScoreName(dim.leaderboardScore)}{sortIndicator(`perf:${dim.leaderboardScore}`)}
									</button>
								</td>
								{#each result.models as model (model.modelId)}
									{@const score = dim.scores.find((s) => s.modelId === model.modelId)}
									<td class="px-4 py-2.5 text-center">
										{#if score?.raw != null}
											<div class="flex flex-col items-center gap-1">
												<span class="text-sm font-medium {perfColor(score.normalized)}">{score.raw.toFixed(1)}</span>
												<div class="w-full max-w-[80px] h-1.5 rounded-full bg-slate-100 dark:bg-gray-700 overflow-hidden">
													<div
														class="h-full rounded-full {perfBg(score.normalized)}"
														style="width: {score.normalized ?? 0}%"
													></div>
												</div>
											</div>
										{:else}
											<span class="text-xs text-slate-400 dark:text-slate-500">N/A</span>
										{/if}
									</td>
								{/each}
							</tr>
						{/each}
					{/if}
				{/if}

				<!-- Cost section -->
				{#if visibleDimensions.cost && result.dimensions.cost.length > 0}
					<tr class="bg-slate-50/70 dark:bg-gray-800/40">
						<td
							class="sticky left-0 z-10 bg-slate-50/70 dark:bg-gray-800/40 px-4 py-2 cursor-pointer"
							colspan={result.models.length + 1}
						>
							<button class="flex items-center gap-1.5 w-full text-left" onclick={() => toggleSection("cost")}>
								<svg
									class="w-3.5 h-3.5 text-slate-400 transition-transform {collapsedSections['cost'] ? '' : 'rotate-90'}"
									fill="none" stroke="currentColor" viewBox="0 0 24 24"
								>
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
								</svg>
								<span class="text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider">Cost (USD / day)</span>
							</button>
						</td>
					</tr>
					{#if !collapsedSections["cost"]}
						{#each result.dimensions.cost as dim (dim.tokensPerDay)}
							{@const allTotals = dim.costs.map((c) => c.total)}
							<tr class="hover:bg-slate-50/50 dark:hover:bg-gray-800/30">
								<td class="sticky left-0 z-10 bg-white dark:bg-gray-800 px-4 py-2.5 pl-8">
									<button
										class="text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
										onclick={() => onsort(`cost:${dim.tokensPerDay}`)}
									>
										{dim.label}{sortIndicator(`cost:${dim.tokensPerDay}`)}
									</button>
								</td>
								{#each result.models as model (model.modelId)}
									{@const cost = dim.costs.find((c) => c.modelId === model.modelId)}
									<td class="px-4 py-2.5 text-center">
										{#if cost}
											<span class="text-sm font-medium {costColor(cost.total, allTotals)}">
												${formatNumber(cost.total)}
											</span>
											<div class="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
												in: ${formatNumber(cost.input)} / out: ${formatNumber(cost.output)}
											</div>
										{:else}
											<span class="text-xs text-slate-400 dark:text-slate-500">N/A</span>
										{/if}
									</td>
								{/each}
							</tr>
						{/each}
					{/if}
				{/if}

				<!-- Compliance section -->
				{#if visibleDimensions.compliance && result.dimensions.compliance.entries.length > 0}
					<tr class="bg-slate-50/70 dark:bg-gray-800/40">
						<td
							class="sticky left-0 z-10 bg-slate-50/70 dark:bg-gray-800/40 px-4 py-2 cursor-pointer"
							colspan={result.models.length + 1}
						>
							<button class="flex items-center gap-1.5 w-full text-left" onclick={() => toggleSection("compliance")}>
								<svg
									class="w-3.5 h-3.5 text-slate-400 transition-transform {collapsedSections['compliance'] ? '' : 'rotate-90'}"
									fill="none" stroke="currentColor" viewBox="0 0 24 24"
								>
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
								</svg>
								<span class="text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider">Compliance</span>
							</button>
						</td>
					</tr>
					{#if !collapsedSections["compliance"]}
						{#each ["hipaa", "gdpr", "soc2"] as standard (standard)}
							<tr class="hover:bg-slate-50/50 dark:hover:bg-gray-800/30">
								<td class="sticky left-0 z-10 bg-white dark:bg-gray-800 px-4 py-2.5 pl-8">
									<span class="text-xs font-medium text-slate-700 dark:text-slate-300 uppercase">
										{standard === "hipaa" ? "HIPAA" : standard === "gdpr" ? "GDPR" : "SOC 2"}
									</span>
								</td>
								{#each result.models as model (model.modelId)}
									{@const entry = result.dimensions.compliance.entries.find((e) => e.modelId === model.modelId)}
									{@const compliant = entry?.[standard as "hipaa" | "gdpr" | "soc2"] ?? false}
									<td class="px-4 py-2.5 text-center">
										{#if compliant}
											<span class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-100 dark:bg-emerald-900/40">
												<svg class="w-4 h-4 text-emerald-600 dark:text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
													<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
												</svg>
											</span>
										{:else}
											<span class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-red-100 dark:bg-red-900/40">
												<svg class="w-4 h-4 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
													<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
												</svg>
											</span>
										{/if}
									</td>
								{/each}
							</tr>
						{/each}
						<!-- Data residency row -->
						<tr class="hover:bg-slate-50/50 dark:hover:bg-gray-800/30">
							<td class="sticky left-0 z-10 bg-white dark:bg-gray-800 px-4 py-2.5 pl-8">
								<span class="text-xs font-medium text-slate-700 dark:text-slate-300">Data Residency</span>
							</td>
							{#each result.models as model (model.modelId)}
								{@const entry = result.dimensions.compliance.entries.find((e) => e.modelId === model.modelId)}
								<td class="px-4 py-2.5 text-center">
									{#if entry?.dataResidency?.length}
										<div class="flex flex-wrap gap-1 justify-center">
											{#each entry.dataResidency as region (region)}
												<span class="badge text-xs bg-slate-100 text-slate-700 dark:bg-gray-700 dark:text-slate-300">
													{region}
												</span>
											{/each}
										</div>
									{:else}
										<span class="text-xs text-slate-400 dark:text-slate-500">None</span>
									{/if}
								</td>
							{/each}
						</tr>
					{/if}
				{/if}

				<!-- Latency section -->
				{#if visibleDimensions.latency && result.dimensions.latency.length > 0}
					<tr class="bg-slate-50/70 dark:bg-gray-800/40">
						<td
							class="sticky left-0 z-10 bg-slate-50/70 dark:bg-gray-800/40 px-4 py-2 cursor-pointer"
							colspan={result.models.length + 1}
						>
							<button class="flex items-center gap-1.5 w-full text-left" onclick={() => toggleSection("latency")}>
								<svg
									class="w-3.5 h-3.5 text-slate-400 transition-transform {collapsedSections['latency'] ? '' : 'rotate-90'}"
									fill="none" stroke="currentColor" viewBox="0 0 24 24"
								>
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
								</svg>
								<span class="text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider">Latency (ms)</span>
							</button>
						</td>
					</tr>
					{#if !collapsedSections["latency"]}
						{#each result.dimensions.latency as dim (dim.percentile)}
							{@const allVals = dim.entries.map((e) => e[dim.percentile as "p50" | "p95" | "p99"])}
							<tr class="hover:bg-slate-50/50 dark:hover:bg-gray-800/30">
								<td class="sticky left-0 z-10 bg-white dark:bg-gray-800 px-4 py-2.5 pl-8">
									<button
										class="text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white uppercase"
										onclick={() => onsort(`latency:${dim.percentile}`)}
									>
										{dim.percentile}{sortIndicator(`latency:${dim.percentile}`)}
									</button>
								</td>
								{#each result.models as model (model.modelId)}
									{@const entry = dim.entries.find((e) => e.modelId === model.modelId)}
									{@const val = entry?.[dim.percentile as "p50" | "p95" | "p99"] ?? null}
									<td class="px-4 py-2.5 text-center">
										{#if val !== null}
											<span class="text-sm font-medium {latencyColor(val, allVals)}">
												{val.toFixed(0)}ms
											</span>
										{:else}
											<span class="text-xs text-slate-400 dark:text-slate-500">N/A</span>
										{/if}
									</td>
								{/each}
							</tr>
						{/each}
					{/if}
				{/if}
			</tbody>
		</table>
	</div>
</div>
