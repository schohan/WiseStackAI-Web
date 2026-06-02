<script lang="ts">
	import AddToScenarioModelSelection from "../find/AddToScenarioModelSelection.svelte";

	interface DetailModel {
		inferenceId: string;
		name: string;
		outputModalities: string[];
		contextTokens: number;
		pricing: { input1kTokens: number; output1kTokens: number; currency: string };
		benchmarks: Record<string, number | undefined>;
		compliance?: { hipaa: boolean; gdpr: boolean; soc2: boolean; dataResidency?: string[] };
		deploymentOptions?: string[];
		status?: string;
		dataQuality?: string;
		providerLabel: string;
		catalogModelId?: string;
	}

	let {
		orgId,
		modelRef,
		activeTeamId,
	}: {
		orgId: string;
		modelRef: string;
		activeTeamId?: string;
	} = $props();

	let workspaceIdFromUrl = $state("");

	function readWorkspaceFromUrl() {
		if (typeof window === "undefined") return;
		workspaceIdFromUrl = new URLSearchParams(window.location.search).get("workspaceId") ?? "";
	}

	let model = $state<DetailModel | null>(null);
	let loadError = $state<string | null>(null);
	let loading = $state(true);

	const pricing = $derived(
		model?.pricing ?? { input1kTokens: 0, output1kTokens: 0, currency: "USD" },
	);
	const compliance = $derived({
		hipaa: model?.compliance?.hipaa ?? false,
		gdpr: model?.compliance?.gdpr ?? false,
		soc2: model?.compliance?.soc2 ?? false,
		dataResidency: model?.compliance?.dataResidency ?? [],
	});
	const modalities = $derived(model?.outputModalities ?? []);
	const deploymentOptions = $derived(model?.deploymentOptions ?? []);

	let benchmarkEntries = $derived(
		model
			? Object.entries(model.benchmarks ?? {})
					.filter(([, v]) => v != null)
					.sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
			: [],
	);

	function formatPrice(price: number): string {
		if (price === 0) return "—";
		if (price < 0.001) return `$${price.toFixed(4)}`;
		return `$${price.toFixed(3)}`;
	}

	function formatContext(tokens: number): string {
		if (!tokens) return "—";
		if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
		return `${Math.round(tokens / 1_000)}K`;
	}

	function benchmarkPercent(value: number): number {
		const v = Number.isFinite(value) ? value : 0;
		if (v <= 0) return 0;
		const raw = v <= 1 ? v * 100 : v;
		return Math.min(100, raw);
	}

	async function load() {
		loading = true;
		loadError = null;
		try {
			const qs = new URLSearchParams({ ref: modelRef });
			const res = await fetch(`/api/registry/inference-models/by-ref?${qs}`);
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error((data as Record<string, string>).error ?? `HTTP ${res.status}`);
			}
			model = (data as { model: DetailModel }).model;
		} catch (e) {
			loadError = e instanceof Error ? e.message : "Failed to load model";
			model = null;
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		readWorkspaceFromUrl();
		void modelRef;
		load();
	});

	let statusClass = $derived(
		model?.status === "active" ? "badge--success" :
		model?.status === "preview" ? "badge--warning" :
		model?.status === "deprecated" || model?.status === "inactive" ? "badge--danger" :
		"badge--info",
	);

	let qualityClass = $derived(
		model?.dataQuality === "complete" ? "badge--success" :
		model?.dataQuality === "partial" ? "badge--warning" :
		model?.dataQuality === "unverified" ? "badge--danger" :
		"badge--info",
	);
</script>

<div class="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
	<p class="mb-4">
		<a href="/app/registry" class="text-sm text-brand-600 hover:text-brand-500 font-medium">
			← Back to registry
		</a>
	</p>

	{#if loading}
		<div class="card p-8 animate-pulse space-y-4">
			<div class="h-6 bg-slate-200 dark:bg-gray-700 rounded w-1/3"></div>
			<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded w-2/3"></div>
		</div>
	{:else if loadError}
		<div class="card p-6">
			<p class="text-sm text-danger">{loadError}</p>
			<button type="button" class="btn btn--secondary mt-3 text-sm" onclick={load}>Retry</button>
		</div>
	{:else if model}
		<div class="space-y-6">
			<div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
				<div class="min-w-0">
					<p class="text-xs font-medium text-slate-500 dark:text-slate-400">{model.providerLabel}</p>
					<h1 class="text-2xl font-bold text-slate-900 dark:text-white mt-1">{model.name}</h1>
					<code class="text-xs font-mono text-slate-500 dark:text-slate-400 mt-2 block break-all">{model.inferenceId}</code>
				</div>
				<div class="flex flex-wrap items-center gap-2 shrink-0">
					{#if model.status}
						<span class="badge {statusClass}">{model.status}</span>
					{/if}
					{#if model.dataQuality}
						<span class="badge {qualityClass}">Data: {model.dataQuality}</span>
					{/if}
				</div>
			</div>

			<div class="card">
				<div class="card-header">
					<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Pricing (per 1K tokens)</h2>
				</div>
				<div class="card-body">
					<div class="grid grid-cols-2 gap-4">
						<div>
							<p class="text-xs text-slate-500 dark:text-slate-400">Input</p>
							<p class="text-lg font-bold text-slate-900 dark:text-white">{formatPrice(pricing.input1kTokens)}</p>
						</div>
						<div>
							<p class="text-xs text-slate-500 dark:text-slate-400">Output</p>
							<p class="text-lg font-bold text-slate-900 dark:text-white">{formatPrice(pricing.output1kTokens)}</p>
						</div>
					</div>
					<p class="mt-2 text-xs text-slate-400">Currency: {pricing.currency} (from inference catalog)</p>
				</div>
			</div>

			<div>
				<p class="text-xs text-slate-500 dark:text-slate-400 mb-1">Context window</p>
				<p class="text-2xl font-bold text-slate-900 dark:text-white">
					{formatContext(model.contextTokens)}
					<span class="text-sm font-normal text-slate-500">tokens</span>
				</p>
			</div>

			{#if benchmarkEntries.length > 0}
				<div class="card">
					<div class="card-header">
						<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Benchmarks</h2>
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">From the <code class="text-[10px]">models</code> collection when <code class="text-[10px]">modelSlug</code> matches the OpenRouter id suffix after <code class="text-[10px]">/</code></p>
					</div>
					<div class="card-body space-y-3">
						{#each benchmarkEntries as [name, value]}
							{@const pct = benchmarkPercent(value ?? 0)}
							<div>
								<div class="flex items-center justify-between mb-1">
									<span class="text-xs font-medium text-slate-700 dark:text-slate-300 uppercase">{name}</span>
									<span class="text-xs font-semibold text-slate-900 dark:text-white">{pct.toFixed(1)}%</span>
								</div>
								<div class="w-full bg-slate-100 dark:bg-gray-800 rounded-full h-2 overflow-hidden">
									<div
										class="bg-brand-500 h-full min-w-0 rounded-full transition-all"
										style="width: {pct}%"
									></div>
								</div>
							</div>
						{/each}
					</div>
				</div>
			{:else}
				<div class="card p-4">
					<p class="text-sm text-slate-500 dark:text-slate-400">No benchmark data available.</p>
				</div>
			{/if}

			<div>
				<p class="text-xs text-slate-500 dark:text-slate-400 mb-2">Capabilities (output modalities)</p>
				<div class="flex flex-wrap gap-1.5">
					{#each modalities as cap}
						<span class="badge badge--info">{cap}</span>
					{/each}
					{#if modalities.length === 0}
						<span class="text-sm text-slate-400">—</span>
					{/if}
				</div>
			</div>

			{#if deploymentOptions.length > 0}
				<div>
					<p class="text-xs text-slate-500 dark:text-slate-400 mb-2">Deployment options</p>
					<div class="flex flex-wrap gap-1.5">
						{#each deploymentOptions as opt}
							<span class="badge bg-slate-100 text-slate-700 dark:bg-gray-800 dark:text-slate-300">{opt}</span>
						{/each}
					</div>
				</div>
			{/if}

			<AddToScenarioModelSelection
				{orgId}
				{activeTeamId}
				catalogModelId={model.catalogModelId}
				modelName={model.name}
				workspaceId={workspaceIdFromUrl}
			/>

			{#if model.compliance}
				<div class="card">
					<div class="card-header">
						<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Compliance</h2>
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">When present on the inference catalog record</p>
					</div>
					<div class="card-body">
						<div class="grid grid-cols-3 gap-3 mb-3">
							<div class="text-center">
								<div class="badge {compliance.hipaa ? 'badge--success' : 'bg-slate-100 text-slate-400 dark:bg-gray-800 dark:text-slate-500'} w-full justify-center py-1">HIPAA</div>
							</div>
							<div class="text-center">
								<div class="badge {compliance.gdpr ? 'badge--success' : 'bg-slate-100 text-slate-400 dark:bg-gray-800 dark:text-slate-500'} w-full justify-center py-1">GDPR</div>
							</div>
							<div class="text-center">
								<div class="badge {compliance.soc2 ? 'badge--success' : 'bg-slate-100 text-slate-400 dark:bg-gray-800 dark:text-slate-500'} w-full justify-center py-1">SOC 2</div>
							</div>
						</div>
						{#if compliance.dataResidency?.length}
							<p class="text-xs text-slate-500 dark:text-slate-400">Data residency: {compliance.dataResidency.join(", ")}</p>
						{/if}
					</div>
				</div>
			{/if}
		</div>
	{/if}
</div>
