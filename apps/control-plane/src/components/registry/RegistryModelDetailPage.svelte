<script lang="ts">
	import AddToScenarioModelSelection from "../find/AddToScenarioModelSelection.svelte";
	import { REGISTRY_ROUTES } from "../../lib/registry/routes";
	import {
		collectionsContainingModel,
		listModelCollections,
		type ModelCollectionSummary,
	} from "../../lib/registry/model-collection-api";
	import ModelQuickPrompt from "./ModelQuickPrompt.svelte";
	import SaveToCollectionModal from "./SaveToCollectionModal.svelte";

	interface RegistryHostingEndpoint {
		providerName: string;
		tag: string;
		inputPer1mTokens: number;
		outputPer1mTokens: number;
		uptimeLast30m?: number | null;
		maxCompletionTokens?: number | null;
		quantization?: string;
	}

	interface RegistryModelEnrichment {
		description?: string;
		inputModalities?: string[];
		huggingFaceId?: string;
		knowledgeCutoff?: string;
		releasedAt?: string;
		expirationDate?: string;
		supportedParameters?: string[];
		maxCompletionTokens?: number | null;
		isModerated?: boolean;
		hostingEndpoints?: RegistryHostingEndpoint[];
		hostingProviderCount?: number;
		priceRangeInputPer1m?: { min: number; max: number };
		priceRangeOutputPer1m?: { min: number; max: number };
		extendedPricing?: {
			inputCacheReadPer1m?: number;
			inputCacheWritePer1m?: number;
			imagePerUnit?: number;
			webSearchPerRequest?: number;
			requestPerUnit?: number;
		};
		reasoning?: {
			mandatory?: boolean;
			defaultEnabled?: boolean;
			defaultEffort?: string;
			supportedEfforts?: string[];
		};
		providerRegions?: string[];
		providerComplianceCertifications?: string[];
		complianceHints?: {
			hipaa?: boolean;
			gdpr?: boolean;
			soc2?: boolean;
			dataResidency?: string[];
		};
		medianTimeToFirstTokenSeconds?: number | null;
		medianOutputTokensPerSecond?: number | null;
	}

	interface DetailModel {
		inferenceId: string;
		name: string;
		outputModalities: string[];
		contextTokens: number;
		pricing: { input1kTokens: number; output1kTokens: number; currency: string };
		leaderboardScores: Record<string, number | undefined>;
		compliance?: { hipaa: boolean; gdpr: boolean; soc2: boolean; dataResidency?: string[] };
		deploymentOptions?: string[];
		status?: string;
		dataQuality?: string;
		providerLabel: string;
		catalogModelId?: string;
		enrichment?: RegistryModelEnrichment;
	}

	let {
		orgId,
		modelRef,
		activeTeamId,
		teams = [],
	}: {
		orgId: string;
		modelRef: string;
		activeTeamId?: string;
		teams?: { id: string; name: string }[];
	} = $props();

	let workspaceIdFromUrl = $state("");
	let collectionOpen = $state(false);
	let collectionMessage = $state<string | null>(null);
	let containingCollections = $state<ModelCollectionSummary[]>([]);
	let membershipRefresh = $state(0);

	function readWorkspaceFromUrl() {
		if (typeof window === "undefined") return;
		workspaceIdFromUrl = new URLSearchParams(window.location.search).get("workspaceId") ?? "";
	}

	let model = $state<DetailModel | null>(null);
	let loadError = $state<string | null>(null);
	let loading = $state(true);

	const enrichment = $derived(model?.enrichment ?? {});
	const pricing = $derived(
		model?.pricing ?? { input1kTokens: 0, output1kTokens: 0, currency: "USD" },
	);
	const compliance = $derived({
		hipaa: model?.compliance?.hipaa ?? enrichment.complianceHints?.hipaa ?? false,
		gdpr: model?.compliance?.gdpr ?? enrichment.complianceHints?.gdpr ?? false,
		soc2: model?.compliance?.soc2 ?? enrichment.complianceHints?.soc2 ?? false,
		dataResidency:
			model?.compliance?.dataResidency?.length
				? model.compliance.dataResidency
				: (enrichment.complianceHints?.dataResidency ?? []),
	});
	const modalities = $derived(model?.outputModalities ?? []);
	const inputModalities = $derived(enrichment.inputModalities ?? []);
	const deploymentOptions = $derived(model?.deploymentOptions ?? []);
	const hostingEndpoints = $derived(
		[...(enrichment.hostingEndpoints ?? [])].sort(
			(a, b) => a.inputPer1mTokens - b.inputPer1mTokens,
		),
	);
	const supportedParameters = $derived(enrichment.supportedParameters ?? []);

	let leaderboardScoreEntries = $derived(
		model
			? Object.entries(model.leaderboardScores ?? {})
					.filter(([, v]) => v != null)
					.sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
			: [],
	);

	function formatPrice(price: number): string {
		if (price === 0) return "—";
		if (price < 0.001) return `$${price.toFixed(4)}`;
		return `$${price.toFixed(3)}`;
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

	function formatDate(value: string | undefined): string {
		if (!value) return "—";
		const d = new Date(value);
		if (Number.isNaN(d.getTime())) return value;
		return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
	}

	function leaderboardScorePercent(value: number): number {
		const v = Number.isFinite(value) ? value : 0;
		if (v <= 0) return 0;
		const raw = v <= 1 ? v * 100 : v;
		return Math.min(100, raw);
	}

	function formatUptime(value: number | null | undefined): string {
		if (value == null) return "—";
		return `${value.toFixed(1)}%`;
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

	$effect(() => {
		const inferenceId = model?.inferenceId;
		const catalogModelId = model?.catalogModelId;
		const teamId = activeTeamId;
		void membershipRefresh;
		if (!inferenceId || !teamId) {
			containingCollections = [];
			return;
		}

		let cancelled = false;
		void listModelCollections(orgId, teamId)
			.then((collections) => {
				if (cancelled) return;
				containingCollections = collectionsContainingModel(
					collections,
					inferenceId,
					catalogModelId,
				);
			})
			.catch(() => {
				if (!cancelled) containingCollections = [];
			});

		return () => {
			cancelled = true;
		};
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

<div class="max-w-[1440px]">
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
					{#if containingCollections.length > 0}
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-2">
							In
							{#each containingCollections as col, i (col._id)}
								{#if i > 0}<span>, </span>{/if}
								<a
									href={REGISTRY_ROUTES.collections(col._id)}
									class="font-medium text-brand-600 hover:text-brand-500"
								>{col.name}</a>
							{/each}
						</p>
					{/if}
					{#if enrichment.description}
						<p class="text-sm text-slate-600 dark:text-slate-300 mt-3 leading-relaxed">{enrichment.description}</p>
					{/if}
				</div>
				<div class="flex flex-col items-start sm:items-end gap-2 shrink-0">
					<div class="flex flex-wrap items-center gap-2">
						<button
							type="button"
							class="btn btn--secondary text-sm"
							onclick={() => {
								collectionMessage = null;
								collectionOpen = true;
							}}
						>
							Add to collection
						</button>
						<a href="#quick-prompt" class="btn btn--primary text-sm">Try prompt</a>
					</div>
					<div class="flex flex-wrap items-center gap-2">
						{#if model.status}
							<span class="badge {statusClass}">{model.status}</span>
						{/if}
						{#if model.dataQuality}
							<span class="badge {qualityClass}">Data: {model.dataQuality}</span>
						{/if}
						{#if enrichment.hostingProviderCount && enrichment.hostingProviderCount > 1}
							<span class="badge badge--info">{enrichment.hostingProviderCount} hosts</span>
						{/if}
					</div>
				</div>
			</div>

			{#if collectionMessage}
				<p class="text-sm text-emerald-700 dark:text-emerald-300">{collectionMessage}</p>
			{/if}

	<ModelQuickPrompt
		{orgId}
		inferenceId={model.inferenceId}
		modelName={model.name}
		status={model.status}
		outputModalities={model.outputModalities}
		{teams}
		{activeTeamId}
		teamId={activeTeamId}
		workspaceId={workspaceIdFromUrl}
	/>

			<div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
				<div class="card p-3">
					<p class="text-slate-500 dark:text-slate-400">Released</p>
					<p class="font-semibold text-slate-900 dark:text-white mt-0.5">{formatDate(enrichment.releasedAt)}</p>
				</div>
				<div class="card p-3">
					<p class="text-slate-500 dark:text-slate-400">Knowledge cutoff</p>
					<p class="font-semibold text-slate-900 dark:text-white mt-0.5">{formatDate(enrichment.knowledgeCutoff)}</p>
				</div>
				<div class="card p-3">
					<p class="text-slate-500 dark:text-slate-400">Max output</p>
					<p class="font-semibold text-slate-900 dark:text-white mt-0.5">
						{enrichment.maxCompletionTokens ? formatContext(enrichment.maxCompletionTokens) : "—"}
					</p>
				</div>
				<div class="card p-3">
					<p class="text-slate-500 dark:text-slate-400">Moderated</p>
					<p class="font-semibold text-slate-900 dark:text-white mt-0.5">
						{enrichment.isModerated == null ? "—" : enrichment.isModerated ? "Yes" : "No"}
					</p>
				</div>
			</div>

			{#if enrichment.huggingFaceId}
				<p class="text-xs text-slate-500">
					HuggingFace:
					<a
						href={`https://huggingface.co/${enrichment.huggingFaceId}`}
						target="_blank"
						rel="noopener noreferrer"
						class="text-brand-600 hover:text-brand-500 font-mono"
					>{enrichment.huggingFaceId}</a>
				</p>
			{/if}

			<div class="card">
				<div class="card-header">
					<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Pricing (per 1K tokens)</h2>
					{#if enrichment.priceRangeInputPer1m && enrichment.priceRangeOutputPer1m && (enrichment.priceRangeInputPer1m.min !== enrichment.priceRangeInputPer1m.max || enrichment.priceRangeOutputPer1m.min !== enrichment.priceRangeOutputPer1m.max)}
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
							Across hosts: {formatPer1m(enrichment.priceRangeInputPer1m.min)}–{formatPer1m(enrichment.priceRangeInputPer1m.max)} in /
							{formatPer1m(enrichment.priceRangeOutputPer1m.min)}–{formatPer1m(enrichment.priceRangeOutputPer1m.max)} out per 1M
						</p>
					{/if}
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
					{#if enrichment.extendedPricing}
						<div class="mt-3 pt-3 border-t border-slate-100 dark:border-gray-800 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
							{#if enrichment.extendedPricing.inputCacheReadPer1m}
								<div><span class="text-slate-500">Cache read / 1M</span> <span class="font-medium">{formatPer1m(enrichment.extendedPricing.inputCacheReadPer1m)}</span></div>
							{/if}
							{#if enrichment.extendedPricing.inputCacheWritePer1m}
								<div><span class="text-slate-500">Cache write / 1M</span> <span class="font-medium">{formatPer1m(enrichment.extendedPricing.inputCacheWritePer1m)}</span></div>
							{/if}
							{#if enrichment.extendedPricing.webSearchPerRequest}
								<div><span class="text-slate-500">Web search</span> <span class="font-medium">{formatPer1m(enrichment.extendedPricing.webSearchPerRequest)}</span></div>
							{/if}
						</div>
					{/if}
					<p class="mt-2 text-xs text-slate-400">Currency: {pricing.currency}</p>
				</div>
			</div>

			{#if hostingEndpoints.length > 0}
				<div class="card">
					<div class="card-header">
						<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Available inference providers</h2>
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">Per-provider pricing and uptime from OpenRouter</p>
					</div>
					<div class="card-body overflow-x-auto">
						<table class="w-full text-xs">
							<thead>
								<tr class="text-left text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-gray-800">
									<th class="pb-2 pr-3 font-medium">Inference provider</th>
									<th class="pb-2 pr-3 font-medium">Input / 1M</th>
									<th class="pb-2 pr-3 font-medium">Output / 1M</th>
									<th class="pb-2 pr-3 font-medium">Uptime 30d</th>
									<th class="pb-2 font-medium">Quantization</th>
								</tr>
							</thead>
							<tbody>
								{#each hostingEndpoints as ep}
									<tr class="border-b border-slate-50 dark:border-gray-800/50 last:border-0">
										<td class="py-2 pr-3 font-medium text-slate-900 dark:text-white">{ep.providerName}</td>
										<td class="py-2 pr-3">{formatPer1m(ep.inputPer1mTokens)}</td>
										<td class="py-2 pr-3">{formatPer1m(ep.outputPer1mTokens)}</td>
										<td class="py-2 pr-3">{formatUptime(ep.uptimeLast30m)}</td>
										<td class="py-2">{ep.quantization ?? "—"}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</div>
			{/if}

			<div>
				<p class="text-xs text-slate-500 dark:text-slate-400 mb-1">Context window</p>
				<p class="text-2xl font-bold text-slate-900 dark:text-white">
					{formatContext(model.contextTokens)}
					<span class="text-sm font-normal text-slate-500">tokens</span>
				</p>
			</div>

			{#if enrichment.medianTimeToFirstTokenSeconds != null || enrichment.medianOutputTokensPerSecond != null}
				<div class="grid grid-cols-2 gap-3">
					{#if enrichment.medianTimeToFirstTokenSeconds != null}
						<div class="card p-3">
							<p class="text-xs text-slate-500">Median TTFT</p>
							<p class="text-lg font-bold text-slate-900 dark:text-white">{enrichment.medianTimeToFirstTokenSeconds.toFixed(2)}s</p>
						</div>
					{/if}
					{#if enrichment.medianOutputTokensPerSecond != null}
						<div class="card p-3">
							<p class="text-xs text-slate-500">Output speed</p>
							<p class="text-lg font-bold text-slate-900 dark:text-white">{enrichment.medianOutputTokensPerSecond.toFixed(0)} tok/s</p>
						</div>
					{/if}
				</div>
			{/if}

			{#if leaderboardScoreEntries.length > 0}
				<div class="card">
					<div class="card-header">
						<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Leaderboard scores</h2>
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
			{:else}
				<div class="card p-4">
					<p class="text-sm text-slate-500 dark:text-slate-400">No leaderboard scores available.</p>
				</div>
			{/if}

			<div class="grid sm:grid-cols-2 gap-4">
				<div>
					<p class="text-xs text-slate-500 dark:text-slate-400 mb-2">Input modalities</p>
					<div class="flex flex-wrap gap-1.5">
						{#each inputModalities as mod}
							<span class="badge badge--info">{mod}</span>
						{/each}
						{#if inputModalities.length === 0}
							<span class="text-sm text-slate-400">—</span>
						{/if}
					</div>
				</div>
				<div>
					<p class="text-xs text-slate-500 dark:text-slate-400 mb-2">Output capabilities</p>
					<div class="flex flex-wrap gap-1.5">
						{#each modalities as cap}
							<span class="badge badge--info">{cap}</span>
						{/each}
						{#if modalities.length === 0}
							<span class="text-sm text-slate-400">—</span>
						{/if}
					</div>
				</div>
			</div>

			{#if supportedParameters.length > 0}
				<div>
					<p class="text-xs text-slate-500 dark:text-slate-400 mb-2">Supported API parameters</p>
					<div class="flex flex-wrap gap-1.5">
						{#each supportedParameters as param}
							<span class="badge bg-slate-100 text-slate-700 dark:bg-gray-800 dark:text-slate-300">{param}</span>
						{/each}
					</div>
				</div>
			{/if}

			{#if enrichment.reasoning?.supportedEfforts?.length}
				<div>
					<p class="text-xs text-slate-500 dark:text-slate-400 mb-2">Reasoning efforts</p>
					<div class="flex flex-wrap gap-1.5">
						{#each enrichment.reasoning.supportedEfforts as effort}
							<span class="badge bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200">{effort}</span>
						{/each}
					</div>
				</div>
			{/if}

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

			<div class="card">
				<div class="card-header">
					<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Compliance</h2>
					{#if enrichment.providerComplianceCertifications?.length}
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
							Provider certs: {enrichment.providerComplianceCertifications.join(", ")}
						</p>
					{/if}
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
					{:else if enrichment.providerRegions?.length}
						<p class="text-xs text-slate-500 dark:text-slate-400">Provider regions: {enrichment.providerRegions.join(", ")}</p>
					{/if}
				</div>
			</div>
		</div>

		<SaveToCollectionModal
			{orgId}
			{activeTeamId}
			selectedInferenceIds={[model.inferenceId]}
			selectedCatalogModelIds={model.catalogModelId ? [model.catalogModelId] : []}
			open={collectionOpen}
			onclose={() => (collectionOpen = false)}
			onsaved={(message) => {
				collectionMessage = message;
				collectionOpen = false;
				membershipRefresh += 1;
			}}
		/>
	{/if}
</div>
