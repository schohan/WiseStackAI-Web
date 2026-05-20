<script lang="ts">
	import type { EvaluationScenarioSummary } from "../../lib/find";
	import { fetchScenarios } from "../../lib/find/workspace-api";

	interface Props {
		orgId: string;
		initialScenarioId?: string;
		compact?: boolean;
		onselect?: (scenario: EvaluationScenarioSummary) => void;
	}

	let { orgId, initialScenarioId, compact = false, onselect }: Props = $props();

	let scenarios = $state<EvaluationScenarioSummary[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let search = $state("");
	let category = $state("");
	let selectedId = $state<string | null>(null);

	let categories = $derived(
		[...new Set(scenarios.map((scenario) => scenario.category))].sort(),
	);

	let filteredScenarios = $derived(
		scenarios.filter((scenario) => {
			const matchesCategory = !category || scenario.category === category;
			const query = search.trim().toLowerCase();
			const matchesSearch =
				!query ||
				scenario.title.toLowerCase().includes(query) ||
				scenario.description.toLowerCase().includes(query) ||
				scenario.category.toLowerCase().includes(query);
			return matchesCategory && matchesSearch;
		}),
	);

	let selectedScenario = $derived(
		filteredScenarios.find((scenario) => scenario.id === selectedId) ??
			filteredScenarios[0] ??
			null,
	);

	async function loadScenarios() {
		loading = true;
		error = null;
		try {
			scenarios = await fetchScenarios(orgId);
			const preferred =
				(initialScenarioId &&
					scenarios.find((s) => s.id === initialScenarioId)?.id) ||
				scenarios[0]?.id ||
				null;
			selectedId = preferred;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load scenarios";
		} finally {
			loading = false;
		}
	}

	function handleContinue() {
		if (selectedScenario && onselect) {
			onselect(selectedScenario);
		}
	}

	$effect(() => {
		loadScenarios();
	});
</script>

{#if error}
	<div class="card p-6 text-center">
		<p class="text-sm text-danger mb-3">{error}</p>
		<button type="button" class="btn btn--secondary text-sm" onclick={loadScenarios}>Retry</button>
	</div>
{:else if loading}
	<div class="grid gap-6 {compact ? '' : 'lg:grid-cols-[minmax(0,1fr)_22rem]'}">
		<div class="space-y-3">
			{#each Array(4) as _}
				<div class="card p-5 animate-pulse">
					<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded w-1/3 mb-2"></div>
					<div class="h-3 bg-slate-100 dark:bg-gray-800 rounded w-3/4"></div>
				</div>
			{/each}
		</div>
	</div>
{:else}
	<div class="grid gap-6 {compact ? '' : 'lg:grid-cols-[minmax(0,1fr)_22rem]'}">
		<div>
			<div class="card p-4 mb-4">
				<div class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
					<input
						type="search"
						class="form-input"
						placeholder="Search scenarios"
						bind:value={search}
					/>
					<select class="form-input" bind:value={category}>
						<option value="">All categories</option>
						{#each categories as option (option)}
							<option value={option}>{option}</option>
						{/each}
					</select>
				</div>
			</div>

			<div class="space-y-3">
				{#each filteredScenarios as scenario (scenario.id)}
					<button
						type="button"
						class="card p-5 w-full text-left transition-all {selectedScenario?.id === scenario.id
							? 'ring-2 ring-primary bg-primary/5'
							: 'hover:shadow-md'}"
						onclick={() => (selectedId = scenario.id)}
					>
						<div class="flex items-start justify-between gap-4 mb-2">
							<div>
								<div class="flex items-center gap-2">
									<h2 class="text-sm font-semibold text-slate-900 dark:text-white">
										{scenario.title}
									</h2>
									{#if scenario.recommended}
										<span class="badge badge--success text-xs">Recommended</span>
									{/if}
								</div>
								<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">{scenario.category}</p>
							</div>
							<span
								class="badge text-xs bg-slate-100 text-slate-700 dark:bg-gray-700 dark:text-slate-300"
							>
								{scenario.evalMetrics.length} metrics
							</span>
						</div>
						<p class="text-sm text-slate-600 dark:text-slate-400">{scenario.description}</p>
					</button>
				{/each}
			</div>
		</div>

		{#if !compact}
			<aside class="card p-5 lg:sticky lg:top-20 h-fit">
				{#if selectedScenario}
					<p
						class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1"
					>
						{selectedScenario.category}
					</p>
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white mb-2">
						{selectedScenario.title}
					</h2>
					<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">
						{selectedScenario.description}
					</p>

					{#if onselect}
						<button
							type="button"
							class="btn btn--primary w-full mt-5"
							disabled={!selectedScenario}
							onclick={handleContinue}
						>
							See matching models
						</button>
					{/if}
				{/if}
			</aside>
		{:else if onselect && selectedScenario}
			<button type="button" class="btn btn--primary w-full mt-4" onclick={handleContinue}>
				See matching models
			</button>
		{/if}
	</div>
{/if}
