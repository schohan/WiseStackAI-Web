<script lang="ts">
	interface ModelWithProvider {
		_id: string;
		identifier: string;
		displayName: string;
		capabilities: string[];
		contextWindow: number;
		pricing: { input1kTokens: number; output1kTokens: number; currency: string };
		leaderboardScores: Record<string, number | undefined>;
		deploymentOptions: string[];
		compliance: { hipaa: boolean; gdpr: boolean; soc2: boolean; dataResidency: string[] };
		status: string;
		dataQuality: string;
		releasedAt?: string;
		provider: { name: string; slug: string; regions: string[]; complianceCertifications: string[] };
	}

	let {
		model,
		onclose,
		oncompare,
	}: {
		model: ModelWithProvider;
		onclose: () => void;
		oncompare?: (id: string) => void;
	} = $props();

	const pricing = $derived(
		model.pricing ?? { input1kTokens: 0, output1kTokens: 0, currency: "USD" },
	);
	const compliance = $derived({
		hipaa: model.compliance?.hipaa ?? false,
		gdpr: model.compliance?.gdpr ?? false,
		soc2: model.compliance?.soc2 ?? false,
		dataResidency: model.compliance?.dataResidency ?? [],
	});
	const capabilities = $derived(model.capabilities ?? []);
	const deploymentOptions = $derived(model.deploymentOptions ?? []);
	const providerRegions = $derived(model.provider?.regions ?? []);
	const providerCerts = $derived(model.provider?.complianceCertifications ?? []);

	function formatPrice(price: number): string {
		if (price < 0) return "Varies";
		if (price === 0) return "Free";
		if (price < 0.001) return `$${price.toFixed(4)}`;
		return `$${price.toFixed(3)}`;
	}

	function formatContext(tokens: number): string {
		if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
		return `${Math.round(tokens / 1_000)}K`;
	}

	let leaderboardScoreEntries = $derived(
		Object.entries(model.leaderboardScores ?? {})
			.filter(([, v]) => v != null)
			.sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
	);

	let statusClass = $derived(
		model.status === "active" ? "badge--success" :
		model.status === "preview" ? "badge--warning" :
		"badge--danger"
	);

	let qualityClass = $derived(
		model.dataQuality === "complete" ? "badge--success" :
		model.dataQuality === "partial" ? "badge--warning" :
		"badge--danger"
	);

	/** Values may be 0–1 (e.g. MMLU) or 0–100; bar and label are always 0–100%. */
	function leaderboardScorePercent(value: number): number {
		const v = Number.isFinite(value) ? value : 0;
		if (v <= 0) return 0;
		const raw = v <= 1 ? v * 100 : v;
		return Math.min(100, raw);
	}
</script>

<div class="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
	<!-- Backdrop -->
	<div
		class="absolute inset-0 bg-black/40 backdrop-blur-sm"
		role="button"
		tabindex="-1"
		onclick={onclose}
		onkeydown={(e) => e.key === "Escape" && onclose()}
	></div>

	<!-- Panel -->
	<div class="relative w-full max-w-xl bg-white dark:bg-gray-900 shadow-elevated overflow-y-auto">
		<!-- Header -->
		<div class="sticky top-0 z-10 bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-gray-800 px-6 py-4 flex items-center justify-between">
			<div class="min-w-0">
				<p class="text-xs font-medium text-slate-500 dark:text-slate-400">{model.provider?.name ?? "—"}</p>
				<h2 class="text-lg font-bold text-slate-900 dark:text-white truncate">{model.displayName}</h2>
			</div>
			<div class="flex items-center gap-2 shrink-0">
				{#if oncompare}
					<button
						class="btn btn--secondary text-xs"
						onclick={() => oncompare?.(model._id)}
					>
						Compare
					</button>
				{/if}
				<button
					class="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 rounded-md transition-colors"
					onclick={onclose}
					aria-label="Close"
				>
					<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
					</svg>
				</button>
			</div>
		</div>

		<div class="px-6 py-5 space-y-6">
			<!-- Status & quality badges -->
			<div class="flex items-center gap-2">
				<span class="badge {statusClass}">{model.status}</span>
				<span class="badge {qualityClass}">Data: {model.dataQuality}</span>
				{#if model.releasedAt}
					<span class="text-xs text-slate-500 dark:text-slate-400">
						Released {new Date(model.releasedAt).toLocaleDateString()}
					</span>
				{/if}
			</div>

			<!-- Identifier -->
			<div>
				<p class="text-xs text-slate-500 dark:text-slate-400 mb-1">Model Identifier</p>
				<code class="text-sm font-mono bg-slate-100 dark:bg-gray-800 px-2 py-1 rounded">{model.identifier}</code>
			</div>

			<!-- Pricing -->
			<div class="card">
				<div class="card-header">
					<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Pricing</h3>
				</div>
				<div class="card-body">
					<div class="grid grid-cols-2 gap-4">
						<div>
							<p class="text-xs text-slate-500 dark:text-slate-400">Input (per 1K tokens)</p>
							<p class="text-lg font-bold text-slate-900 dark:text-white">
								{formatPrice(pricing.input1kTokens)}
							</p>
						</div>
						<div>
							<p class="text-xs text-slate-500 dark:text-slate-400">Output (per 1K tokens)</p>
							<p class="text-lg font-bold text-slate-900 dark:text-white">
								{formatPrice(pricing.output1kTokens)}
							</p>
						</div>
					</div>
					<p class="mt-2 text-xs text-slate-400">Currency: {pricing.currency}</p>
				</div>
			</div>

			<!-- Context window -->
			<div>
				<p class="text-xs text-slate-500 dark:text-slate-400 mb-1">Context Window</p>
				<p class="text-2xl font-bold text-slate-900 dark:text-white">
					{formatContext(model.contextWindow)}
					<span class="text-sm font-normal text-slate-500">tokens</span>
				</p>
			</div>

			<!-- Benchmarks -->
			{#if leaderboardScoreEntries.length > 0}
				<div class="card">
					<div class="card-header">
						<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Leaderboard scores</h3>
					</div>
					<div class="card-body space-y-3">
						{#each leaderboardScoreEntries as [name, value]}
							{@const pct = leaderboardScorePercent(value ?? 0)}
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
			{/if}

			<!-- Capabilities -->
			<div>
				<p class="text-xs text-slate-500 dark:text-slate-400 mb-2">Capabilities</p>
				<div class="flex flex-wrap gap-1.5">
					{#each capabilities as cap}
						<span class="badge badge--info">{cap}</span>
					{/each}
				</div>
			</div>

			<!-- Deployment options -->
			{#if deploymentOptions.length > 0}
				<div>
					<p class="text-xs text-slate-500 dark:text-slate-400 mb-2">Deployment Options</p>
					<div class="flex flex-wrap gap-1.5">
						{#each deploymentOptions as opt}
							<span class="badge bg-slate-100 text-slate-700 dark:bg-gray-800 dark:text-slate-300">{opt}</span>
						{/each}
					</div>
				</div>
			{/if}

			<!-- Compliance -->
			<div class="card">
				<div class="card-header">
					<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Compliance</h3>
				</div>
				<div class="card-body">
					<div class="grid grid-cols-3 gap-3 mb-3">
						<div class="text-center">
							<div class="badge {compliance.hipaa ? 'badge--success' : 'bg-slate-100 text-slate-400 dark:bg-gray-800 dark:text-slate-500'} w-full justify-center py-1">
								HIPAA
							</div>
						</div>
						<div class="text-center">
							<div class="badge {compliance.gdpr ? 'badge--success' : 'bg-slate-100 text-slate-400 dark:bg-gray-800 dark:text-slate-500'} w-full justify-center py-1">
								GDPR
							</div>
						</div>
						<div class="text-center">
							<div class="badge {compliance.soc2 ? 'badge--success' : 'bg-slate-100 text-slate-400 dark:bg-gray-800 dark:text-slate-500'} w-full justify-center py-1">
								SOC 2
							</div>
						</div>
					</div>
					{#if compliance.dataResidency?.length > 0}
						<p class="text-xs text-slate-500 dark:text-slate-400">
							Data residency: {compliance.dataResidency.join(", ")}
						</p>
					{/if}
				</div>
			</div>

			<!-- Provider info -->
			<div>
				<p class="text-xs text-slate-500 dark:text-slate-400 mb-2">Provider Details</p>
				<div class="text-sm text-slate-700 dark:text-slate-300 space-y-1">
					<p><span class="font-medium">Name:</span> {model.provider?.name ?? "—"}</p>
					{#if providerRegions.length > 0}
						<p><span class="font-medium">Regions:</span> {providerRegions.join(", ")}</p>
					{/if}
					{#if providerCerts.length > 0}
						<p><span class="font-medium">Certifications:</span> {providerCerts.join(", ")}</p>
					{/if}
				</div>
			</div>
		</div>
	</div>
</div>
