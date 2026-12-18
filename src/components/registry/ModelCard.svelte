<script lang="ts">
	import { formatPer1MPrice } from "../../lib/find/model-pricing";
	interface RegistryInferenceRow {
		inferenceId: string;
		name: string;
		outputModalities: string[];
		contextTokens: number;
		pricing: { input1kTokens: number; output1kTokens: number; currency: string };
		leaderboardScores: Record<string, number | undefined>;
		status?: string;
		providerLabel: string;
		catalogModelId?: string;
		hostingProviderCount?: number;
		priceRangeInputPer1m?: { min: number; max: number };
		priceRangeOutputPer1m?: { min: number; max: number };
		descriptionSnippet?: string;
	}

	let {
		model,
		href,
		selectable = false,
		selected = false,
		onToggle,
		notAllowed = null,
	}: {
		model: RegistryInferenceRow;
		href: string;
		/** Why the org's model access lists exclude this model, if they do. Shown, not hidden. */
		notAllowed?: string | null;
		selectable?: boolean;
		selected?: boolean;
		onToggle?: (inferenceId: string, next: boolean, catalogModelId?: string) => void;
	} = $props();

	const modalities = $derived(model.outputModalities ?? []);
	const pricing = $derived(
		model.pricing ?? { input1kTokens: 0, output1kTokens: 0, currency: "USD" },
	);
	const leaderboardScores = $derived(model.leaderboardScores ?? {});

	function formatPrice(per1k: number): string {
		return per1k === 0 ? "—" : formatPer1MPrice(per1k);
	}

	function formatPer1m(price: number): string {
		if (price === 0) return "Free";
		if (price < 0.01) return `$${price.toFixed(3)}`;
		return `$${price.toFixed(2)}`;
	}

	function formatContext(tokens: number): string {
		if (!tokens) return "—";
		if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
		return `${Math.round(tokens / 1_000)}K`;
	}

	let topLeaderboardScore = $derived.by(() => {
		const entries = Object.entries(leaderboardScores).filter(
			([, v]) => typeof v === "number" && v > 0,
		);
		if (entries.length === 0) return null;
		entries.sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
		return { name: entries[0][0], value: entries[0][1] };
	});

	let statusClass = $derived(
		model.status === "active" ? "badge--success" :
		model.status === "preview" ? "badge--warning" :
		model.status === "deprecated" || model.status === "inactive" ? "badge--danger" :
		"badge--info"
	);

	function handleCheckboxChange(e: Event) {
		const target = e.currentTarget as HTMLInputElement;
		onToggle?.(model.inferenceId, target.checked, model.catalogModelId);
	}
</script>

<div
	class="card p-4 text-left w-full transition-all relative
		{selectable && selected ? 'ring-2 ring-brand-500 border-brand-400 dark:border-brand-600' : ''}
		{selectable ? '' : 'hover:shadow-elevated hover:border-brand-300 dark:hover:border-brand-700'}"
>
	{#if selectable}
		<label
			class="absolute top-3 left-3 z-10 flex items-center gap-1.5 cursor-pointer"
			onclick={(e) => e.stopPropagation()}
		>
			<input
				type="checkbox"
				class="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
				checked={selected}
				onchange={handleCheckboxChange}
				aria-label={`Select ${model.name}`}
			/>
		</label>
	{/if}

	<a
		class="block no-underline text-inherit {selectable ? 'pl-7' : ''} hover:opacity-95"
		{href}
	>
		<div class="flex items-start justify-between gap-2 mb-3">
			<div class="min-w-0">
				<p class="text-xs font-medium text-slate-500 dark:text-slate-400 mb-0.5">
					{model.providerLabel}
				</p>
				<h3 class="text-sm font-semibold text-slate-900 dark:text-white truncate">
					{model.name}
				</h3>
				{#if notAllowed}
					<p class="mt-1 text-xs font-medium text-amber-700 dark:text-amber-300" title={`Not allowed in this organization: ${notAllowed}`}>
						Not allowed in this organization
					</p>
				{/if}
			</div>
			{#if model.status}
				<span class="badge {statusClass} shrink-0">{model.status}</span>
			{/if}
			{#if model.hostingProviderCount && model.hostingProviderCount > 1}
				<span class="badge badge--info shrink-0">{model.hostingProviderCount} hosts</span>
			{/if}
		</div>

		{#if model.descriptionSnippet}
			<p class="text-[11px] text-slate-500 dark:text-slate-400 mb-2 line-clamp-2">{model.descriptionSnippet}</p>
		{/if}

		<div class="grid grid-cols-2 gap-2 mb-3 text-xs">
			<div class="bg-slate-50 dark:bg-gray-900 rounded-md px-2 py-1.5">
				<span class="text-slate-500 dark:text-slate-400">Input / 1M</span>
				<p class="font-semibold text-slate-900 dark:text-white">
					{formatPrice(pricing.input1kTokens)}
				</p>
			</div>
			<div class="bg-slate-50 dark:bg-gray-900 rounded-md px-2 py-1.5">
				<span class="text-slate-500 dark:text-slate-400">Output / 1M</span>
				<p class="font-semibold text-slate-900 dark:text-white">
					{formatPrice(pricing.output1kTokens)}
				</p>
			</div>
		</div>

		{#if model.priceRangeInputPer1m && model.priceRangeOutputPer1m && (model.priceRangeInputPer1m.min !== model.priceRangeInputPer1m.max || model.priceRangeOutputPer1m.min !== model.priceRangeOutputPer1m.max)}
			<p class="text-[10px] text-slate-500 dark:text-slate-400 mb-2">
				Host range: {formatPer1m(model.priceRangeInputPer1m.min)}–{formatPer1m(model.priceRangeInputPer1m.max)} in /
				{formatPer1m(model.priceRangeOutputPer1m.min)}–{formatPer1m(model.priceRangeOutputPer1m.max)} out per 1M
			</p>
		{/if}

		<div class="flex items-center justify-between text-xs mb-3 gap-2 flex-wrap">
			<span class="text-slate-600 dark:text-slate-400">
				Context: <span class="font-medium text-slate-900 dark:text-white">{formatContext(model.contextTokens)}</span>
			</span>
			{#if topLeaderboardScore}
				<span class="text-slate-600 dark:text-slate-400">
					{topLeaderboardScore.name}: <span class="font-medium text-slate-900 dark:text-white">{((topLeaderboardScore.value ?? 0) <= 1 ? (topLeaderboardScore.value ?? 0) * 100 : (topLeaderboardScore.value ?? 0)).toFixed(1)}%</span>
				</span>
			{:else}
				<span class="text-slate-400 dark:text-slate-500 text-[11px]">No leaderboard score match</span>
			{/if}
		</div>

		<div class="mb-1">
			<p class="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">Capabilities</p>
			<div class="flex flex-wrap gap-1">
				{#each modalities.slice(0, 6) as cap}
					<span class="badge bg-slate-100 text-slate-600 dark:bg-gray-700 dark:text-slate-300">{cap}</span>
				{/each}
				{#if modalities.length > 6}
					<span class="badge bg-slate-100 text-slate-500 dark:bg-gray-700 dark:text-slate-400">+{modalities.length - 6}</span>
				{/if}
				{#if modalities.length === 0}
					<span class="text-xs text-slate-400">—</span>
				{/if}
			</div>
		</div>
	</a>
</div>
