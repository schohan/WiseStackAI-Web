<script lang="ts">
	import { formatModelPrice, hasKnownPrice } from "../../lib/find/model-pricing";
	import type { ProjectMatchResult } from "../../lib/find";

	interface Props {
		matches: ProjectMatchResult[];
		/** Models from a collection not already in scenario matches. */
		collectionRows?: ProjectMatchResult[];
		collectionLabel?: string | null;
		loading: boolean;
		selectedIds: Set<string>;
		onToggle: (modelId: string) => void;
		onSelectTop?: (count: number) => void;
		onClearSelection?: () => void;
	}

	let {
		matches,
		collectionRows = [],
		collectionLabel = null,
		loading,
		selectedIds,
		onToggle,
		onSelectTop,
		onClearSelection,
	}: Props = $props();

	const totalListCount = $derived(matches.length + collectionRows.length);

	let sortBy = $state<"fitScore" | "price" | "contextWindow">("fitScore");

	function sortRows(rows: ProjectMatchResult[]): ProjectMatchResult[] {
		const sorted = [...rows];
		switch (sortBy) {
			case "price":
				sorted.sort(
					(a, b) =>
						Number(hasKnownPrice(b.pricing)) - Number(hasKnownPrice(a.pricing)) ||
						a.pricing.input1kTokens +
						a.pricing.output1kTokens -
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
	}

	let sortedMatches = $derived(sortRows(matches));
	let sortedCollectionRows = $derived(sortRows(collectionRows));

	function fitScoreColor(score: number): string {
		if (score >= 80) return "text-emerald-600 dark:text-emerald-400";
		if (score >= 50) return "text-amber-600 dark:text-amber-400";
		return "text-red-500 dark:text-red-400";
	}

	function fitScoreBg(score: number): string {
		if (score >= 80) return "bg-emerald-100 dark:bg-emerald-900/40";
		if (score >= 50) return "bg-amber-100 dark:bg-amber-900/40";
		return "bg-red-100 dark:bg-red-900/40";
	}

	function formatPrice(pricing: { input1kTokens: number; output1kTokens: number }): string {
		return formatModelPrice(pricing);
	}

	function formatContextWindow(tokens: number): string {
		if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
		if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(0)}K`;
		return tokens > 0 ? tokens.toString() : "—";
	}

	function isCollectionRow(match: ProjectMatchResult): boolean {
		return match.fitScore < 0;
	}
</script>

{#snippet modelRow(match: ProjectMatchResult)}
	<label
		class="flex items-center gap-3 px-4 py-3 cursor-pointer transition-colors
			{selectedIds.has(match.modelId)
			? 'bg-primary/5'
			: 'hover:bg-slate-50 dark:hover:bg-gray-800/50'}"
	>
		<input
			type="checkbox"
			class="form-checkbox shrink-0"
			checked={selectedIds.has(match.modelId)}
			onchange={() => onToggle(match.modelId)}
		/>
		{#if isCollectionRow(match)}
			<div
				class="w-10 h-10 rounded-lg bg-brand-100 dark:bg-brand-900/40 flex items-center justify-center shrink-0"
			>
				<span class="text-[10px] font-bold text-brand-700 dark:text-brand-300 leading-tight text-center px-0.5"
					>Collection</span
				>
			</div>
		{:else}
			<div
				class="w-10 h-10 rounded-lg {fitScoreBg(match.fitScore)} flex items-center justify-center shrink-0"
			>
				<span class="text-xs font-bold {fitScoreColor(match.fitScore)}">{match.fitScore}%</span>
			</div>
		{/if}
		<div class="flex-1 min-w-0">
			<div class="flex items-center gap-2 flex-wrap">
				<span class="text-sm font-medium text-slate-900 dark:text-white">
					{match.modelName}
				</span>
				<span class="text-xs text-slate-500 dark:text-slate-400">{match.providerName}</span>
			</div>
			<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
				{#if isCollectionRow(match)}
					Saved in your collection
				{:else}
					{formatPrice(match.pricing)} · {formatContextWindow(match.contextWindow)} ctx
				{/if}
			</p>
		</div>
	</label>
{/snippet}

<div class="card flex flex-col min-h-0 overflow-hidden">
	<!-- Toolbar: stays visible above scrollable list -->
	<div
		class="shrink-0 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 dark:border-gray-700 px-4 py-3 bg-slate-50/80 dark:bg-gray-800/40"
	>
		<div class="min-w-0">
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white">
				Matching models
				{#if !loading}
					<span class="font-normal text-slate-500 dark:text-slate-400">
						· {matches.length} scenario match{matches.length === 1 ? "" : "es"}
						{#if collectionRows.length > 0}
							· {collectionRows.length} from collection
						{/if}
					</span>
				{/if}
			</h2>
			{#if !loading && totalListCount > 0}
				<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
					{selectedIds.size} selected for benchmark
				</p>
			{/if}
		</div>
		<div class="flex flex-wrap items-center gap-2">
			{#if onSelectTop && matches.length > 0}
				<button
					type="button"
					class="btn btn--ghost btn--sm"
					disabled={loading}
					onclick={() => onSelectTop(Math.min(5, matches.length))}
				>
					Select top 5
				</button>
				<button
					type="button"
					class="btn btn--ghost btn--sm"
					disabled={loading || selectedIds.size === 0}
					onclick={() => onClearSelection?.()}
				>
					Clear
				</button>
			{/if}
			{#if matches.length > 0}
				<select class="form-input text-xs py-1.5 px-2 w-auto" bind:value={sortBy}>
					<option value="fitScore">Fit score</option>
					<option value="price">Price (low first)</option>
					<option value="contextWindow">Context window</option>
				</select>
			{/if}
		</div>
	</div>

	<!-- Scrollable list -->
	<div class="flex-1 min-h-0 overflow-y-auto overscroll-contain max-h-[min(52vh,32rem)]">
		{#if loading}
			<div class="space-y-2 p-4">
				{#each Array(6) as _}
					<div class="h-14 bg-slate-100 dark:bg-gray-800 rounded-lg animate-pulse"></div>
				{/each}
			</div>
		{:else if totalListCount === 0}
			<div class="p-8 text-center">
				<p class="text-sm text-slate-500 dark:text-slate-400 mb-2">
					No models match this scenario yet. Add models from a saved collection above or the
					registry.
				</p>
				<a href="/app/registry" class="text-sm text-primary hover:underline">Browse model registry</a>
			</div>
		{:else}
			<div class="divide-y divide-slate-100 dark:divide-gray-800">
				{#each sortedMatches as match (match.modelId)}
					{@render modelRow(match)}
				{/each}
				{#if sortedCollectionRows.length > 0}
					<div
						class="px-4 py-2 bg-slate-50 dark:bg-gray-900/60 text-xs font-medium text-slate-600 dark:text-slate-400 sticky top-0 z-[1]"
					>
						From collection{collectionLabel ? `: ${collectionLabel}` : ""}
					</div>
					{#each sortedCollectionRows as match (`col-${match.modelId}`)}
						{@render modelRow(match)}
					{/each}
				{/if}
			</div>
		{/if}
	</div>
</div>
