<script lang="ts">
	import ComparisonTable from "./ComparisonTable.svelte";

	interface ModelOption {
		_id: string;
		displayName: string;
		identifier: string;
		provider: { name: string; slug: string };
	}

	interface ProjectOption {
		_id: string;
		name: string;
	}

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
		planningScenario?: { name: string; source: "workload_profile" | "inline" };
		dimensions: {
			performance: PerformanceDimension[];
			cost: CostDimension[];
			compliance: { entries: ComplianceEntry[] };
			latency: LatencyDimension[];
		};
	}

	interface Props {
		orgId: string;
	}

	let { orgId }: Props = $props();

	let availableModels = $state<ModelOption[]>([]);
	let projects = $state<ProjectOption[]>([]);
	let selectedModelIds = $state<string[]>([]);
	let selectedProjectId = $state<string>("");
	let planningMode = $state<"profile" | "inline">("inline");
	let scenarioName = $state("Comparison workload");
	let requestsPerMonth = $state(10000);
	let inputTokensPerRequest = $state(1000);
	let outputTokensPerRequest = $state(250);
	let searchQuery = $state("");
	let modelsLoading = $state(true);
	let projectsLoading = $state(true);

	let result = $state<ComparisonResult | null>(null);
	let comparing = $state(false);
	let error = $state<string | null>(null);

	let visibleDimensions = $state({
		performance: true,
		cost: true,
		compliance: true,
		latency: true,
	});

	let sortKey = $state<string | null>(null);
	let sortDirection = $state<"asc" | "desc">("desc");

	let filteredModels = $derived(
		searchQuery.trim().length === 0
			? availableModels
			: availableModels.filter((m) => {
					const q = searchQuery.toLowerCase();
					return (
						m.displayName.toLowerCase().includes(q) ||
						m.identifier.toLowerCase().includes(q) ||
						m.provider.name.toLowerCase().includes(q)
					);
				}),
	);

	let canCompare = $derived(selectedModelIds.length >= 2 && selectedModelIds.length <= 10);

	let sortedResult = $derived.by(() => {
		if (!result || !sortKey) return result;

		const modelOrder = [...result.models];

		modelOrder.sort((a, b) => {
			const valA = getSortValue(a.modelId, sortKey!);
			const valB = getSortValue(b.modelId, sortKey!);
			if (valA === null && valB === null) return 0;
			if (valA === null) return 1;
			if (valB === null) return -1;
			return sortDirection === "asc" ? valA - valB : valB - valA;
		});

		return {
			...result,
			models: modelOrder,
		};
	});

	function getSortValue(modelId: string, key: string): number | null {
		if (!result) return null;

		if (key.startsWith("perf:")) {
			const leaderboardScore = key.slice(5);
			const dim = result.dimensions.performance.find(
				(d) => d.leaderboardScore === leaderboardScore,
			);
			const score = dim?.scores.find((s) => s.modelId === modelId);
			return score?.normalized ?? null;
		}

		if (key.startsWith("cost:")) {
			const volume = parseInt(key.slice(5), 10);
			const dim = result.dimensions.cost.find(
				(d) => d.tokensPerDay === volume,
			);
			const cost = dim?.costs.find((c) => c.modelId === modelId);
			return cost?.total ?? null;
		}

		if (key.startsWith("latency:")) {
			const percentile = key.slice(8) as "p50" | "p95" | "p99";
			const dim = result.dimensions.latency.find(
				(d) => d.percentile === percentile,
			);
			const entry = dim?.entries.find((e) => e.modelId === modelId);
			return entry?.[percentile] ?? null;
		}

		if (key === "contextWindow") {
			const model = result.models.find((m) => m.modelId === modelId);
			return model?.contextWindow ?? null;
		}

		return null;
	}

	function handleSort(key: string) {
		if (sortKey === key) {
			sortDirection = sortDirection === "asc" ? "desc" : "asc";
		} else {
			sortKey = key;
			sortDirection = key.startsWith("cost:") || key.startsWith("latency:")
				? "asc"
				: "desc";
		}
	}

	function toggleModel(modelId: string) {
		if (selectedModelIds.includes(modelId)) {
			selectedModelIds = selectedModelIds.filter((id) => id !== modelId);
		} else if (selectedModelIds.length < 10) {
			selectedModelIds = [...selectedModelIds, modelId];
		}
	}

	function removeModel(modelId: string) {
		selectedModelIds = selectedModelIds.filter((id) => id !== modelId);
	}

	function clearSelection() {
		selectedModelIds = [];
		result = null;
		sortKey = null;
		error = null;
	}

	function toggleDimension(dim: keyof typeof visibleDimensions) {
		visibleDimensions = { ...visibleDimensions, [dim]: !visibleDimensions[dim] };
	}

	async function fetchModels() {
		modelsLoading = true;
		try {
			const res = await fetch("/api/models?limit=100&status=active");
			if (!res.ok) throw new Error("Failed to load models");
			const data = (await res.json()) as { models: ModelOption[] };
			availableModels = data.models;
		} catch {
			availableModels = [];
		} finally {
			modelsLoading = false;
		}
	}

	async function fetchProjects() {
		projectsLoading = true;
		try {
			const res = await fetch(`/api/orgs/${orgId}/projects`);
			if (!res.ok) throw new Error("Failed to load projects");
			const data = (await res.json()) as { projects: ProjectOption[] };
			projects = data.projects;
		} catch {
			projects = [];
		} finally {
			projectsLoading = false;
		}
	}

	async function runComparison() {
		if (!canCompare) return;
		comparing = true;
		error = null;
		result = null;
		sortKey = null;

		try {
			const body: Record<string, unknown> = { modelIds: selectedModelIds };
			if (selectedProjectId) body.projectId = selectedProjectId;
			if (planningMode === "profile" && selectedProjectId) {
				body.workloadProfile = { scenario: "base" };
			} else {
				body.inlineScenario = {
					name: scenarioName.trim(),
					scenario: {
						requestsPerPeriod: requestsPerMonth,
						requestPeriod: "month",
						inputTokensPerRequest,
						outputTokensPerRequest,
						daysPerMonth: 30,
					},
				};
			}

			const res = await fetch(`/api/orgs/${orgId}/analysis/compare`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});

			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `Comparison failed (HTTP ${res.status})`);
			}

			result = (await res.json()) as ComparisonResult;
		} catch (err) {
			error = err instanceof Error ? err.message : "Comparison failed";
		} finally {
			comparing = false;
		}
	}

	function getSelectedModelName(id: string): string {
		const m = availableModels.find((m) => m._id === id);
		return m ? `${m.displayName} (${m.provider.name})` : id;
	}

	$effect(() => {
		fetchModels();
		fetchProjects();
	});
</script>

<div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
	<!-- Header -->
	<div class="mb-6">
		<h1 class="text-2xl font-bold text-slate-900 dark:text-white">Compare Models</h1>
		<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
			Select 2–10 models for multi-dimensional analysis across performance, cost, compliance, and latency.
		</p>
	</div>

	{#if !result}
		<!-- Model Selection -->
		<div class="card p-5 mb-6">
			<div class="flex items-center justify-between mb-4">
				<h2 class="text-sm font-semibold text-slate-900 dark:text-white">
					Select Models
					<span class="text-slate-500 dark:text-slate-400 font-normal">
						({selectedModelIds.length}/10 selected)
					</span>
				</h2>
				{#if selectedModelIds.length > 0}
					<button class="text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300" onclick={clearSelection}>
						Clear all
					</button>
				{/if}
			</div>

			<!-- Selected models pills -->
			{#if selectedModelIds.length > 0}
				<div class="flex flex-wrap gap-2 mb-4">
					{#each selectedModelIds as id (id)}
						<span class="inline-flex items-center gap-1 rounded-full bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-200 px-3 py-1 text-xs font-medium">
							{getSelectedModelName(id)}
							<button
								class="ml-0.5 hover:text-brand-900 dark:hover:text-white"
								onclick={() => removeModel(id)}
								aria-label="Remove model"
							>
								<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
								</svg>
							</button>
						</span>
					{/each}
				</div>
			{/if}

			<!-- Project selector -->
			{#if projects.length > 0}
				<div class="mb-4">
					<label for="project-select" class="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
						Load from project (optional)
					</label>
					<select
						id="project-select"
						class="form-input w-full sm:w-64 text-sm"
						bind:value={selectedProjectId}
					>
						<option value="">No project</option>
						{#each projects as project (project._id)}
							<option value={project._id}>{project.name}</option>
						{/each}
					</select>
				</div>
			{/if}

			<div class="mb-4 rounded-lg border border-slate-200 dark:border-gray-700 p-4">
				<div class="flex flex-wrap items-center gap-4 mb-3">
					<p class="text-sm font-medium">Planning scenario</p>
					<label class="text-xs"><input type="radio" bind:group={planningMode} value="inline" /> Inline</label>
					<label class="text-xs">
						<input type="radio" bind:group={planningMode} value="profile" disabled={!selectedProjectId} />
						Project profile
					</label>
				</div>
				{#if planningMode === "inline"}
					<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
						<label class="text-xs">Name<input class="form-input mt-1 w-full" bind:value={scenarioName} /></label>
						<label class="text-xs">Requests / month<input class="form-input mt-1 w-full" type="number" min="0" bind:value={requestsPerMonth} /></label>
						<label class="text-xs">Input tokens / request<input class="form-input mt-1 w-full" type="number" min="0" bind:value={inputTokensPerRequest} /></label>
						<label class="text-xs">Output tokens / request<input class="form-input mt-1 w-full" type="number" min="0" bind:value={outputTokensPerRequest} /></label>
					</div>
				{:else}
					<p class="text-xs text-slate-500">Uses the effective base workload profile for the selected project.</p>
				{/if}
			</div>

			<!-- Search -->
			<div class="mb-3">
				<input
					type="text"
					class="form-input w-full text-sm"
					placeholder="Search models by name, identifier, or provider..."
					bind:value={searchQuery}
				/>
			</div>

			<!-- Model list -->
			{#if modelsLoading}
				<div class="space-y-2">
					{#each Array(5) as _}
						<div class="h-10 bg-slate-100 dark:bg-gray-700 rounded animate-pulse"></div>
					{/each}
				</div>
			{:else if filteredModels.length === 0}
				<p class="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">
					{searchQuery ? "No models match your search." : "No models available."}
				</p>
			{:else}
				<div class="max-h-64 overflow-y-auto border border-slate-200 dark:border-gray-700 rounded-lg divide-y divide-slate-100 dark:divide-gray-700">
					{#each filteredModels as model (model._id)}
						{@const isSelected = selectedModelIds.includes(model._id)}
						{@const isDisabled = !isSelected && selectedModelIds.length >= 10}
						<button
							class="w-full flex items-center gap-3 px-3 py-2.5 text-left text-sm transition-colors
								{isSelected
									? 'bg-brand-50 dark:bg-brand-900/20'
									: isDisabled
										? 'opacity-50 cursor-not-allowed'
										: 'hover:bg-slate-50 dark:hover:bg-gray-750'}"
							onclick={() => !isDisabled && toggleModel(model._id)}
							disabled={isDisabled}
						>
							<div
								class="w-4 h-4 rounded border-2 shrink-0 flex items-center justify-center
									{isSelected
										? 'bg-brand-600 border-brand-600'
										: 'border-slate-300 dark:border-gray-600'}"
							>
								{#if isSelected}
									<svg class="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7" />
									</svg>
								{/if}
							</div>
							<div class="flex-1 min-w-0">
								<span class="font-medium text-slate-900 dark:text-white">{model.displayName}</span>
								<span class="text-slate-400 dark:text-slate-500 ml-1.5">{model.identifier}</span>
							</div>
							<span class="text-xs text-slate-500 dark:text-slate-400 shrink-0">{model.provider.name}</span>
						</button>
					{/each}
				</div>
			{/if}
		</div>

		<!-- Compare button -->
		<div class="flex items-center gap-3">
			<button
				class="btn btn--primary"
				onclick={runComparison}
				disabled={!canCompare || comparing}
			>
				{#if comparing}
					<svg class="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
						<circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
						<path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
					</svg>
					Comparing...
				{:else}
					Compare {selectedModelIds.length} Model{selectedModelIds.length !== 1 ? "s" : ""}
				{/if}
			</button>
			{#if !canCompare && selectedModelIds.length > 0 && selectedModelIds.length < 2}
				<span class="text-xs text-slate-500 dark:text-slate-400">Select at least one more model</span>
			{/if}
		</div>

		{#if error}
			<div class="mt-4 rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-3">
				<p class="text-sm text-red-800 dark:text-red-200">{error}</p>
			</div>
		{/if}

	{:else}
		<!-- Results view -->
		{#if result.planningScenario}
			<p class="mb-3 text-sm text-slate-500">
				Projected with <span class="font-medium text-slate-700 dark:text-slate-200">{result.planningScenario.name}</span>.
			</p>
		{/if}
		<div class="mb-6 flex items-center justify-between">
			<button
				class="flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
				onclick={() => { result = null; sortKey = null; error = null; }}
			>
				<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
				</svg>
				Back to selection
			</button>

			<div class="flex items-center gap-2">
				<!-- Dimension toggles -->
				{#each (["performance", "cost", "compliance", "latency"] as const) as dim}
					<button
						class="text-xs px-2.5 py-1 rounded-full border transition-colors
							{visibleDimensions[dim]
								? 'bg-brand-50 dark:bg-brand-900/30 border-brand-200 dark:border-brand-700 text-brand-700 dark:text-brand-200'
								: 'border-slate-200 dark:border-gray-700 text-slate-500 dark:text-slate-400 hover:border-slate-300'}"
						onclick={() => toggleDimension(dim)}
					>
						{dim.charAt(0).toUpperCase() + dim.slice(1)}
					</button>
				{/each}
			</div>
		</div>

		<ComparisonTable
			result={sortedResult ?? result}
			{visibleDimensions}
			{sortKey}
			{sortDirection}
			onsort={handleSort}
		/>

		<!-- Actions -->
		<div class="mt-6 flex items-center gap-3">
			<a href="/app/projects" class="btn btn--primary">
				Find models for a scenario
			</a>
			<button class="btn btn--secondary" onclick={runComparison}>
				Re-run Comparison
			</button>
		</div>
	{/if}
</div>
