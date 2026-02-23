<script lang="ts">
	interface MatchResult {
		modelId: string;
		modelName: string;
		providerName: string;
		fitScore: number;
		criteriaMet: Record<string, boolean>;
		pricing: { input1kTokens: number; output1kTokens: number; currency: string };
		contextWindow: number;
	}

	interface Props {
		matches: MatchResult[];
		loading: boolean;
	}

	let { matches, loading }: Props = $props();

	let sortBy = $state<"fitScore" | "price" | "contextWindow">("fitScore");

	let sortedMatches = $derived.by(() => {
		const sorted = [...matches];
		switch (sortBy) {
			case "price":
				sorted.sort(
					(a, b) =>
						a.pricing.input1kTokens + a.pricing.output1kTokens -
						(b.pricing.input1kTokens + b.pricing.output1kTokens),
				);
				break;
			case "contextWindow":
				sorted.sort((a, b) => b.contextWindow - a.contextWindow);
				break;
			default:
				sorted.sort((a, b) => b.fitScore - a.fitScore);
		}
		return sorted;
	});

	let fullMatches = $derived(sortedMatches.filter((m) => m.fitScore === 100));
	let partialMatches = $derived(sortedMatches.filter((m) => m.fitScore < 100));

	function getFitScoreColor(score: number): string {
		if (score >= 80) return "text-emerald-600 dark:text-emerald-400";
		if (score >= 50) return "text-amber-600 dark:text-amber-400";
		return "text-red-500 dark:text-red-400";
	}

	function getFitScoreBg(score: number): string {
		if (score >= 80) return "bg-emerald-100 dark:bg-emerald-900/40";
		if (score >= 50) return "bg-amber-100 dark:bg-amber-900/40";
		return "bg-red-100 dark:bg-red-900/40";
	}

	function formatCriteriaLabel(key: string): string {
		const labels: Record<string, string> = {
			taskType: "Task Type",
			performance: "Performance",
			latency: "Latency",
			budget: "Budget",
			compliance: "Compliance",
			providers: "Provider",
			deployment: "Deployment",
			contextWindow: "Context Window",
		};
		return labels[key] ?? key;
	}

	function formatPrice(pricing: { input1kTokens: number; output1kTokens: number }): string {
		return `$${pricing.input1kTokens.toFixed(4)} / $${pricing.output1kTokens.toFixed(4)}`;
	}

	function formatContextWindow(tokens: number): string {
		if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
		if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(0)}K`;
		return tokens.toString();
	}
</script>

<div>
	<div class="flex items-center justify-between mb-4">
		<h2 class="text-lg font-semibold text-slate-900 dark:text-white">
			Matching Models
			{#if !loading}
				<span class="text-sm font-normal text-slate-500 dark:text-slate-400 ml-1">
					({matches.length} found)
				</span>
			{/if}
		</h2>
		{#if matches.length > 0}
			<div class="flex items-center gap-2">
				<span class="text-xs text-slate-500 dark:text-slate-400">Sort:</span>
				<select
					class="form-input text-xs py-1 px-2"
					bind:value={sortBy}
				>
					<option value="fitScore">Fit Score</option>
					<option value="price">Price (low first)</option>
					<option value="contextWindow">Context Window</option>
				</select>
			</div>
		{/if}
	</div>

	{#if loading}
		<div class="space-y-3">
			{#each Array(3) as _}
				<div class="card p-4 animate-pulse">
					<div class="flex items-center gap-4">
						<div class="w-12 h-12 bg-slate-200 dark:bg-gray-700 rounded-lg"></div>
						<div class="flex-1 space-y-2">
							<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded w-1/3"></div>
							<div class="h-3 bg-slate-100 dark:bg-gray-800 rounded w-1/2"></div>
						</div>
						<div class="h-8 w-16 bg-slate-100 dark:bg-gray-800 rounded"></div>
					</div>
				</div>
			{/each}
		</div>
	{:else if matches.length === 0}
		<div class="card p-8 text-center">
			<svg class="mx-auto w-10 h-10 text-slate-300 dark:text-gray-600 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
			</svg>
			<p class="text-sm text-slate-500 dark:text-slate-400">
				No models match the current requirements. Try relaxing some constraints.
			</p>
		</div>
	{:else}
		<!-- Full matches -->
		{#if fullMatches.length > 0}
			<div class="mb-6">
				<h3 class="text-sm font-medium text-emerald-700 dark:text-emerald-400 mb-2 flex items-center gap-1.5">
					<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
					</svg>
					Full Matches ({fullMatches.length})
				</h3>
				<div class="space-y-2">
					{#each fullMatches as match (match.modelId)}
						<div class="card p-4 border-emerald-200 dark:border-emerald-800/50">
							<div class="flex items-center gap-4">
								<div class="w-11 h-11 rounded-lg {getFitScoreBg(match.fitScore)} flex items-center justify-center shrink-0">
									<span class="text-sm font-bold {getFitScoreColor(match.fitScore)}">{match.fitScore}%</span>
								</div>
								<div class="flex-1 min-w-0">
									<div class="flex items-center gap-2">
										<h4 class="text-sm font-semibold text-slate-900 dark:text-white truncate">{match.modelName}</h4>
										<span class="text-xs text-slate-500 dark:text-slate-400">{match.providerName}</span>
									</div>
									<div class="flex items-center gap-3 mt-1 text-xs text-slate-500 dark:text-slate-400">
										<span>{formatPrice(match.pricing)} per 1K tokens</span>
										<span>{formatContextWindow(match.contextWindow)} context</span>
									</div>
								</div>
							</div>
						</div>
					{/each}
				</div>
			</div>
		{/if}

		<!-- Partial matches -->
		{#if partialMatches.length > 0}
			<div>
				<h3 class="text-sm font-medium text-amber-700 dark:text-amber-400 mb-2 flex items-center gap-1.5">
					<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
					</svg>
					Partial Matches ({partialMatches.length})
				</h3>
				<div class="space-y-2">
					{#each partialMatches as match (match.modelId)}
						<div class="card p-4">
							<div class="flex items-center gap-4">
								<div class="w-11 h-11 rounded-lg {getFitScoreBg(match.fitScore)} flex items-center justify-center shrink-0">
									<span class="text-sm font-bold {getFitScoreColor(match.fitScore)}">{match.fitScore}%</span>
								</div>
								<div class="flex-1 min-w-0">
									<div class="flex items-center gap-2">
										<h4 class="text-sm font-semibold text-slate-900 dark:text-white truncate">{match.modelName}</h4>
										<span class="text-xs text-slate-500 dark:text-slate-400">{match.providerName}</span>
									</div>
									<div class="flex items-center gap-3 mt-1 text-xs text-slate-500 dark:text-slate-400">
										<span>{formatPrice(match.pricing)} per 1K tokens</span>
										<span>{formatContextWindow(match.contextWindow)} context</span>
									</div>
									<!-- Unmet criteria -->
									<div class="flex flex-wrap gap-1 mt-2">
										{#each Object.entries(match.criteriaMet) as [key, met]}
											{#if !met}
												<span class="inline-flex items-center gap-0.5 text-xs px-1.5 py-0.5 rounded bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800">
													<svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
														<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
													</svg>
													{formatCriteriaLabel(key)}
												</span>
											{/if}
										{/each}
									</div>
								</div>
							</div>
						</div>
					{/each}
				</div>
			</div>
		{/if}
	{/if}
</div>
