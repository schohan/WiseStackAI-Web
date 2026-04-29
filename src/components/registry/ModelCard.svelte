<script lang="ts">
	interface ModelWithProvider {
		_id: string;
		identifier: string;
		displayName: string;
		capabilities: string[];
		contextWindow: number;
		pricing: { input1kTokens: number; output1kTokens: number; currency: string };
		benchmarks: Record<string, number | undefined>;
		compliance: { hipaa: boolean; gdpr: boolean; soc2: boolean };
		status: string;
		dataQuality: string;
		provider: { name: string; slug: string };
	}

	let {
		model,
		onclick,
	}: {
		model: ModelWithProvider;
		onclick: () => void;
	} = $props();

	const capabilities = $derived(model.capabilities ?? []);
	const pricing = $derived(
		model.pricing ?? { input1kTokens: 0, output1kTokens: 0, currency: "USD" },
	);
	const compliance = $derived({
		hipaa: model.compliance?.hipaa ?? false,
		gdpr: model.compliance?.gdpr ?? false,
		soc2: model.compliance?.soc2 ?? false,
	});
	const benchmarks = $derived(model.benchmarks ?? {});

	function formatPrice(price: number): string {
		if (price === 0) return "Free";
		if (price < 0.001) return `$${price.toFixed(4)}`;
		return `$${price.toFixed(3)}`;
	}

	function formatContext(tokens: number): string {
		if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
		return `${Math.round(tokens / 1_000)}K`;
	}

	let topBenchmark = $derived(() => {
		const entries = Object.entries(benchmarks).filter(([, v]) => v != null);
		if (entries.length === 0) return null;
		entries.sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
		return { name: entries[0][0], value: entries[0][1] };
	});

	let statusClass = $derived(
		model.status === "active" ? "badge--success" :
		model.status === "preview" ? "badge--warning" :
		"badge--danger"
	);
</script>

<button
	class="card p-4 text-left w-full hover:shadow-elevated hover:border-brand-300 dark:hover:border-brand-700 cursor-pointer transition-all"
	onclick={onclick}
>
	<!-- Header -->
	<div class="flex items-start justify-between gap-2 mb-3">
		<div class="min-w-0">
			<p class="text-xs font-medium text-slate-500 dark:text-slate-400 mb-0.5">
				{model.provider.name}
			</p>
			<h3 class="text-sm font-semibold text-slate-900 dark:text-white truncate">
				{model.displayName}
			</h3>
		</div>
		<span class="badge {statusClass} shrink-0">{model.status}</span>
	</div>

	<!-- Pricing -->
	<div class="grid grid-cols-2 gap-2 mb-3 text-xs">
		<div class="bg-slate-50 dark:bg-gray-900 rounded-md px-2 py-1.5">
			<span class="text-slate-500 dark:text-slate-400">Input</span>
			<p class="font-semibold text-slate-900 dark:text-white">
				{formatPrice(pricing.input1kTokens)}
			</p>
		</div>
		<div class="bg-slate-50 dark:bg-gray-900 rounded-md px-2 py-1.5">
			<span class="text-slate-500 dark:text-slate-400">Output</span>
			<p class="font-semibold text-slate-900 dark:text-white">
				{formatPrice(pricing.output1kTokens)}
			</p>
		</div>
	</div>

	<!-- Context window + top benchmark -->
	<div class="flex items-center justify-between text-xs mb-3">
		<span class="text-slate-600 dark:text-slate-400">
			Context: <span class="font-medium text-slate-900 dark:text-white">{formatContext(model.contextWindow)}</span>
		</span>
		{#if topBenchmark()}
			<span class="text-slate-600 dark:text-slate-400">
				{topBenchmark()?.name}: <span class="font-medium text-slate-900 dark:text-white">{((topBenchmark()?.value ?? 0) * 100).toFixed(1)}%</span>
			</span>
		{/if}
	</div>

	<!-- Capabilities -->
	<div class="flex flex-wrap gap-1 mb-2">
		{#each capabilities.slice(0, 4) as cap}
			<span class="badge bg-slate-100 text-slate-600 dark:bg-gray-700 dark:text-slate-300">{cap}</span>
		{/each}
		{#if capabilities.length > 4}
			<span class="badge bg-slate-100 text-slate-500 dark:bg-gray-700 dark:text-slate-400">+{capabilities.length - 4}</span>
		{/if}
	</div>

	<!-- Compliance -->
	{#if compliance.hipaa || compliance.gdpr || compliance.soc2}
		<div class="flex gap-1 pt-2 border-t border-slate-100 dark:border-gray-700">
			{#if compliance.hipaa}
				<span class="badge badge--success">HIPAA</span>
			{/if}
			{#if compliance.gdpr}
				<span class="badge badge--success">GDPR</span>
			{/if}
			{#if compliance.soc2}
				<span class="badge badge--success">SOC2</span>
			{/if}
		</div>
	{/if}
</button>
