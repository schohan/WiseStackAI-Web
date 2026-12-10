<script lang="ts">
	import RecommendationCard from "./RecommendationCard.svelte";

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
		performanceScores: Record<string, number>;
		complianceStatus: Record<string, boolean>;
		latencyEstimates: LatencyEstimates;
		rationale: string;
	}

	interface RecommendationMetadata {
		totalModelsConsidered: number;
		modelsExcluded: number;
		unsatisfiedConstraints?: string[];
	}

	interface RecommendationSet {
		_id: string;
		projectName: string;
		generatedAt: string;
		recommendations: Recommendation[];
		metadata: RecommendationMetadata;
		selectedTier?: string;
		selectedBy?: string;
		selectedAt?: string;
		overrideReason?: string;
	}

	interface Props {
		orgId: string;
		projectId: string;
	}

	let { orgId, projectId }: Props = $props();

	let recSet = $state<RecommendationSet | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let selecting = $state(false);
	let showReasonInput = $state(false);
	let pendingTier = $state<Recommendation["tier"] | null>(null);
	let overrideReason = $state("");

	const apiBase = $derived(
		`/api/orgs/${orgId}/projects/${projectId}/recommendations`,
	);

	const tierOrder: Recommendation["tier"][] = ["performance", "balanced", "budget"];

	const sortedRecommendations = $derived(
		recSet
			? [...recSet.recommendations].sort(
					(a, b) => tierOrder.indexOf(a.tier) - tierOrder.indexOf(b.tier),
				)
			: [],
	);

	$effect(() => {
		fetchRecommendations();
	});

	async function fetchRecommendations() {
		loading = true;
		error = null;

		try {
			const res = await fetch(apiBase);
			if (!res.ok) {
				const data = await res.json().catch(() => null);
				throw new Error(data?.error ?? `Failed to load recommendations (${res.status})`);
			}
			recSet = await res.json();
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load recommendations";
		} finally {
			loading = false;
		}
	}

	function handleSelectTier(tier: Recommendation["tier"]) {
		pendingTier = tier;
		showReasonInput = true;
	}

	async function confirmSelection() {
		if (!pendingTier) return;

		selecting = true;
		error = null;

		try {
			const body: Record<string, string> = { tier: pendingTier };
			if (overrideReason.trim()) {
				body.guardrailOverrideReason = overrideReason.trim();
			}

			const res = await fetch(apiBase, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});

			if (!res.ok) {
				const data = await res.json().catch(() => null);
				throw new Error(selectionError(data, `Selection failed (${res.status})`));
			}

			recSet = await res.json();
			showReasonInput = false;
			pendingTier = null;
			overrideReason = "";
		} catch (err) {
			error = err instanceof Error ? err.message : "Selection failed";
		} finally {
			selecting = false;
		}
	}

	function selectionError(data: unknown, fallback: string): string {
		if (!data || typeof data !== "object") return fallback;
		const response = data as {
			error?: string;
			code?: string;
			warnings?: Array<{ message?: string; limitUsd?: number }>;
		};
		if (response.code !== "COST_GUARDRAIL_WARNING") {
			return response.error ?? fallback;
		}
		const details = (response.warnings ?? [])
			.map((warning) => `${warning.message ?? "Cost limit exceeded"} Limit: $${warning.limitUsd ?? 0}.`)
			.join(" ");
		return `${details || response.error || fallback} Add an override reason and confirm again to proceed.`;
	}

	function cancelSelection() {
		showReasonInput = false;
		pendingTier = null;
		overrideReason = "";
	}

	function formatDate(iso: string): string {
		return new Date(iso).toLocaleString("en-US", {
			dateStyle: "medium",
			timeStyle: "short",
		});
	}
</script>

<div class="space-y-6">
	<!-- Header -->
	<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
		<div>
			<h1 class="text-2xl font-bold text-slate-900 dark:text-white">
				Recommendations
			</h1>
			{#if recSet}
				<p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
					For project <span class="font-medium text-slate-700 dark:text-slate-200">{recSet.projectName}</span>
					&middot; Generated {formatDate(recSet.generatedAt)}
				</p>
			{/if}
		</div>
		{#if !loading}
			<button
				class="btn btn--secondary"
				onclick={fetchRecommendations}
			>
				Regenerate
			</button>
		{/if}
	</div>

	<!-- Error -->
	{#if error}
		<div class="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 px-4 py-3">
			<p class="text-sm text-red-700 dark:text-red-300">{error}</p>
		</div>
	{/if}

	<!-- Loading skeleton -->
	{#if loading}
		<div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
			{#each [1, 2, 3] as i (i)}
				<div class="card animate-pulse">
					<div class="card-header">
						<div class="h-5 w-24 bg-slate-200 dark:bg-gray-700 rounded"></div>
					</div>
					<div class="card-body space-y-4">
						<div class="h-6 w-40 bg-slate-200 dark:bg-gray-700 rounded"></div>
						<div class="h-4 w-28 bg-slate-200 dark:bg-gray-700 rounded"></div>
						<div class="h-16 bg-slate-100 dark:bg-gray-900 rounded-lg"></div>
						<div class="space-y-2">
							<div class="h-3 w-full bg-slate-200 dark:bg-gray-700 rounded"></div>
							<div class="h-3 w-3/4 bg-slate-200 dark:bg-gray-700 rounded"></div>
							<div class="h-3 w-5/6 bg-slate-200 dark:bg-gray-700 rounded"></div>
						</div>
					</div>
				</div>
			{/each}
		</div>

	<!-- Empty state -->
	{:else if recSet && recSet.recommendations.length === 0}
		<div class="card">
			<div class="card-body text-center py-12">
				<div class="text-4xl mb-3">🔍</div>
				<h3 class="text-lg font-semibold text-slate-900 dark:text-white mb-2">
					No Qualifying Models
				</h3>
				<p class="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mb-4">
					No models in the registry meet all the constraints defined in this project.
				</p>
				{#if recSet.metadata.unsatisfiedConstraints?.length}
					<div class="inline-flex flex-col gap-1 text-left">
						<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide">
							Unsatisfied Constraints
						</p>
						{#each recSet.metadata.unsatisfiedConstraints as constraint (constraint)}
							<span class="badge badge--warning">{constraint}</span>
						{/each}
					</div>
				{/if}
				<div class="mt-4 text-sm text-slate-500 dark:text-slate-400">
					<p>{recSet.metadata.totalModelsConsidered} model(s) considered, {recSet.metadata.modelsExcluded} excluded</p>
				</div>
			</div>
		</div>

	<!-- Recommendation cards -->
	{:else if recSet}
		<!-- Metadata bar -->
		<div class="flex items-center gap-4 text-sm text-slate-500 dark:text-slate-400">
			<span>{recSet.metadata.totalModelsConsidered} models considered</span>
			<span>&middot;</span>
			<span>{recSet.metadata.modelsExcluded} excluded</span>
			<span>&middot;</span>
			<span>{recSet.recommendations.length} tier(s) generated</span>
		</div>

		<div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
			{#each sortedRecommendations as rec (rec.tier)}
				<RecommendationCard
					recommendation={rec}
					isSelected={recSet.selectedTier === rec.tier}
					{selecting}
					onSelect={handleSelectTier}
				/>
			{/each}
		</div>

		<!-- Selection confirmation dialog -->
		{#if showReasonInput && pendingTier}
			<div class="modal" role="dialog" aria-modal="true">
				<div class="modal-panel">
					<div class="modal-header">
						<h3 class="text-lg font-semibold text-slate-900 dark:text-white">
							Confirm Selection
						</h3>
						<button
							class="btn btn--ghost btn--icon"
							onclick={cancelSelection}
							aria-label="Close"
						>
							✕
						</button>
					</div>
					<div class="modal-body space-y-4">
						<p class="text-sm text-slate-600 dark:text-slate-300">
							You are selecting the
							<span class="font-semibold capitalize">{pendingTier}</span>
							tier recommendation. This decision will be recorded in your organization's decision history.
						</p>
						<div class="form-group">
							<label for="override-reason" class="form-label">
								Reason (optional)
							</label>
							<textarea
								id="override-reason"
								class="form-input"
								rows="3"
								placeholder="Why did you choose this tier? This helps document the decision for your team."
								bind:value={overrideReason}
							></textarea>
						</div>
					</div>
					<div class="modal-footer">
						<button class="btn btn--secondary" onclick={cancelSelection}>
							Cancel
						</button>
						<button aria-busy={selecting}
							class="btn btn--primary"
							disabled={selecting}
							onclick={confirmSelection}
						>
							{#if selecting}
								Confirming…
							{:else}
								Confirm Selection
							{/if}
						</button>
					</div>
				</div>
			</div>
		{/if}

		<!-- Already selected banner -->
		{#if recSet.selectedTier}
			<div class="card">
				<div class="card-body flex items-center gap-3">
					<span class="text-lg">✅</span>
					<div>
						<p class="text-sm font-medium text-slate-900 dark:text-white">
							<span class="capitalize">{recSet.selectedTier}</span> tier selected
							{#if recSet.selectedAt}
								on {formatDate(recSet.selectedAt)}
							{/if}
						</p>
						{#if recSet.overrideReason}
							<p class="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
								Reason: {recSet.overrideReason}
							</p>
						{/if}
					</div>
				</div>
			</div>
		{/if}
	{/if}
</div>
