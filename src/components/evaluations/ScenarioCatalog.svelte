<script lang="ts">
	interface EvaluationScenario {
		id: string;
		title: string;
		category: string;
		description: string;
		enterpriseFunctions: string[];
		inputType: string[];
		outputType: string[];
		evalMetrics: string[];
		goldenDatasetRequirements?: string;
		recommended?: boolean;
		typicalUseCases: string[];
	}

	interface Props {
		orgId: string;
	}

	let { orgId }: Props = $props();

	let scenarios = $state<EvaluationScenario[]>([]);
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

	async function fetchScenarios() {
		loading = true;
		error = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/evaluation-scenarios`);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to load scenarios");
			}
			const data = (await res.json()) as { scenarios: EvaluationScenario[] };
			scenarios = data.scenarios;
			selectedId = data.scenarios[0]?.id ?? null;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load scenarios";
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		fetchScenarios();
	});
</script>

<div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
	<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
		<div>
			<h1 class="text-2xl font-bold text-slate-900 dark:text-white">Evaluation Scenarios</h1>
			<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
				Choose the business context that defines what “good” means for a model.
			</p>
		</div>
		<a class="btn btn--primary" href="/app/evaluations/new">Run Evaluation</a>
	</div>

	{#if error}
		<div class="card p-6 text-center">
			<p class="text-sm text-danger mb-3">{error}</p>
			<button class="btn btn--secondary text-sm" onclick={fetchScenarios}>Retry</button>
		</div>
	{:else if loading}
		<div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
			<div class="space-y-3">
				{#each Array(5) as _}
					<div class="card p-5 animate-pulse">
						<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded w-1/3 mb-2"></div>
						<div class="h-3 bg-slate-100 dark:bg-gray-800 rounded w-3/4"></div>
					</div>
				{/each}
			</div>
			<div class="card p-5 animate-pulse h-80"></div>
		</div>
	{:else}
		<div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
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
							class="card p-5 w-full text-left transition-all {selectedScenario?.id === scenario.id ? 'ring-2 ring-primary bg-primary/5' : 'hover:shadow-md'}"
							onclick={() => (selectedId = scenario.id)}
						>
							<div class="flex items-start justify-between gap-4 mb-2">
								<div>
									<div class="flex items-center gap-2">
										<h2 class="text-sm font-semibold text-slate-900 dark:text-white">{scenario.title}</h2>
										{#if scenario.recommended}
											<span class="badge badge--success text-xs">Recommended</span>
										{/if}
									</div>
									<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">{scenario.category}</p>
								</div>
								<span class="badge text-xs bg-slate-100 text-slate-700 dark:bg-gray-700 dark:text-slate-300">
									{scenario.evalMetrics.length} metrics
								</span>
							</div>
							<p class="text-sm text-slate-600 dark:text-slate-400">{scenario.description}</p>
						</button>
					{/each}
				</div>
			</div>

			<aside class="card p-5 lg:sticky lg:top-20 h-fit">
				{#if selectedScenario}
					<p class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
						{selectedScenario.category}
					</p>
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white mb-2">
						{selectedScenario.title}
					</h2>
					<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">
						{selectedScenario.description}
					</p>

					<div class="space-y-4">
						<div>
							<h3 class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">Typical use cases</h3>
							<ul class="space-y-1">
								{#each selectedScenario.typicalUseCases as useCase (useCase)}
									<li class="text-sm text-slate-700 dark:text-slate-300">- {useCase}</li>
								{/each}
							</ul>
						</div>

						<div>
							<h3 class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">Required dataset</h3>
							<p class="text-sm text-slate-700 dark:text-slate-300">
								{selectedScenario.goldenDatasetRequirements ?? "Golden dataset with input and expected output records."}
							</p>
						</div>

						<div>
							<h3 class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">Metrics</h3>
							<div class="flex flex-wrap gap-1.5">
								{#each selectedScenario.evalMetrics as metric (metric)}
									<span class="badge text-xs bg-slate-100 text-slate-700 dark:bg-gray-700 dark:text-slate-300">{metric}</span>
								{/each}
							</div>
						</div>
					</div>

					<a class="btn btn--primary w-full mt-5" href={`/app/evaluations/new?scenarioId=${selectedScenario.id}`}>
						Evaluate This Scenario
					</a>
				{/if}
			</aside>
		</div>
	{/if}
</div>
