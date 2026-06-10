<script lang="ts">
	import type { EvaluationScenarioSummary } from "../../lib/find";

	interface Props {
		scenarios: EvaluationScenarioSummary[];
		selectedId?: string | null;
		loading?: boolean;
		label?: string;
		onchange?: (scenario: EvaluationScenarioSummary) => void;
	}

	let {
		scenarios,
		selectedId = $bindable(null),
		loading = false,
		label = "Scenario",
		onchange,
	}: Props = $props();

	let open = $state(false);
	let search = $state("");

	const selectedScenario = $derived(
		scenarios.find((s) => s.id === selectedId) ?? null,
	);

	const filteredScenarios = $derived.by(() => {
		const query = search.trim().toLowerCase();
		if (!query) return scenarios;
		return scenarios.filter(
			(s) =>
				s.title.toLowerCase().includes(query) ||
				s.category.toLowerCase().includes(query) ||
				s.description.toLowerCase().includes(query),
		);
	});

	/** Categories sorted alphabetically, with recommended scenarios first within each. */
	const groupedScenarios = $derived.by(() => {
		const groups = new Map<string, EvaluationScenarioSummary[]>();
		for (const scenario of filteredScenarios) {
			const list = groups.get(scenario.category) ?? [];
			list.push(scenario);
			groups.set(scenario.category, list);
		}
		return [...groups.entries()]
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([category, items]) => ({
				category,
				items: [...items].sort((a, b) => {
					if (a.recommended === b.recommended) return a.title.localeCompare(b.title);
					return a.recommended ? -1 : 1;
				}),
			}));
	});

	function selectScenario(scenario: EvaluationScenarioSummary) {
		selectedId = scenario.id;
		open = false;
		search = "";
		onchange?.(scenario);
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === "Escape") {
			open = false;
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<div class="relative">
	<p class="form-label mb-1.5">{label}</p>
	<button
		type="button"
		class="form-input w-full flex items-center justify-between gap-2 text-left cursor-pointer"
		aria-haspopup="listbox"
		aria-expanded={open}
		disabled={loading}
		onclick={() => (open = !open)}
	>
		{#if loading}
			<span class="text-sm text-slate-400">Loading scenarios…</span>
		{:else if selectedScenario}
			<span class="flex items-center gap-2 min-w-0">
				<span class="text-sm font-medium text-slate-900 dark:text-white truncate">
					{selectedScenario.title}
				</span>
				<span class="badge text-[10px] shrink-0 bg-slate-100 text-slate-600 dark:bg-gray-700 dark:text-slate-300">
					{selectedScenario.category}
				</span>
			</span>
		{:else}
			<span class="text-sm text-slate-400">Select a scenario…</span>
		{/if}
		<svg
			class="w-4 h-4 text-slate-400 shrink-0 transition-transform {open ? 'rotate-180' : ''}"
			fill="none"
			stroke="currentColor"
			viewBox="0 0 24 24"
		>
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
		</svg>
	</button>

	{#if open}
		<!-- Click-away backdrop -->
		<div
			class="fixed inset-0 z-30"
			role="presentation"
			onclick={() => (open = false)}
		></div>

		<div
			class="absolute z-40 mt-1.5 w-full min-w-[18rem] rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg overflow-hidden"
		>
			<div class="p-2 border-b border-slate-100 dark:border-gray-800">
				<label class="sr-only" for="scenario-filter-search">Search scenarios</label>
				<!-- svelte-ignore a11y_autofocus -->
				<input
					id="scenario-filter-search"
					type="search"
					class="form-input text-sm w-full"
					placeholder="Search scenarios…"
					autofocus
					bind:value={search}
				/>
			</div>

			<div class="max-h-72 overflow-y-auto overscroll-contain" role="listbox" aria-label="Scenarios">
				{#if filteredScenarios.length === 0}
					<p class="p-4 text-sm text-slate-500 dark:text-slate-400 text-center">
						No scenarios match your search.
					</p>
				{:else}
					{#each groupedScenarios as group (group.category)}
						<p
							class="px-3 pt-3 pb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500"
						>
							{group.category}
						</p>
						{#each group.items as scenario (scenario.id)}
							<button
								type="button"
								role="option"
								aria-selected={selectedId === scenario.id}
								class="w-full text-left px-3 py-2 transition-colors
									{selectedId === scenario.id
									? 'bg-primary/10'
									: 'hover:bg-slate-50 dark:hover:bg-gray-800/60'}"
								onclick={() => selectScenario(scenario)}
							>
								<span class="flex items-center gap-2">
									<span class="text-sm font-medium text-slate-900 dark:text-white truncate">
										{scenario.title}
									</span>
									{#if scenario.recommended}
										<span class="badge badge--success text-[10px] shrink-0">Recommended</span>
									{/if}
								</span>
								<span class="block text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
									{scenario.description}
								</span>
							</button>
						{/each}
					{/each}
				{/if}
			</div>
		</div>
	{/if}
</div>
