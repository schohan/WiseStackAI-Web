<script lang="ts">
	import type { EvaluationScenarioSummary } from "../../lib/find";
	import { fetchScenarios } from "../../lib/find/workspace-api";

	interface Props {
		orgId: string;
		initialScenarioId?: string;
		compact?: boolean;
		/** When true, only scenario selection is shown (no title field). */
		scenarioOnly?: boolean;
		nameFieldLabel?: string;
		nameFieldPlaceholder?: string;
		continueButtonLabel?: string;
		continueHelpText?: string;
		onselect?: (scenario: EvaluationScenarioSummary, workspaceName: string) => void;
	}

	let {
		orgId,
		initialScenarioId,
		compact = false,
		scenarioOnly = false,
		nameFieldLabel = "Workspace name",
		nameFieldPlaceholder = "e.g. Customer support assistant",
		continueButtonLabel = "Create workspace & view models",
		continueHelpText = "You can rename this anytime from the workspace header.",
		onselect,
	}: Props = $props();

	let scenarios = $state<EvaluationScenarioSummary[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let search = $state("");
	let category = $state("");
	let selectedId = $state<string | null>(null);
	let workspaceName = $state("");
	/** Scenario id we last prefilled a default name for (don't clobber user edits). */
	let namePrefillScenarioId = $state<string | null>(null);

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

	let recommendedFirst = $derived(
		[...filteredScenarios].sort((a, b) => {
			if (a.recommended === b.recommended) return 0;
			return a.recommended ? -1 : 1;
		}),
	);

	async function loadScenarios() {
		loading = true;
		error = null;
		try {
			scenarios = await fetchScenarios(orgId);
			const preferred =
				(initialScenarioId &&
					scenarios.find((s) => s.id === initialScenarioId)?.id) ||
				scenarios.find((s) => s.recommended)?.id ||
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
		if (!selectedScenario || !onselect) return;
		if (!scenarioOnly) {
			const name = workspaceName.trim();
			if (!name) return;
			onselect(selectedScenario, name);
			return;
		}
		onselect(selectedScenario, "");
	}

	function categoryPillClass(active: boolean): string {
		return `px-3 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap ${
			active
				? "bg-brand-600 text-white shadow-sm dark:bg-brand-500"
				: "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-gray-800 dark:text-slate-300 dark:hover:bg-gray-700"
		}`;
	}

	$effect(() => {
		loadScenarios();
	});

	$effect(() => {
		if (
			selectedId &&
			filteredScenarios.length > 0 &&
			!filteredScenarios.some((s) => s.id === selectedId)
		) {
			selectedId = filteredScenarios[0]?.id ?? null;
		}
	});

	$effect(() => {
		if (scenarioOnly) return;
		const id = selectedScenario?.id ?? null;
		if (id && id !== namePrefillScenarioId) {
			workspaceName = selectedScenario!.title;
			namePrefillScenarioId = id;
		}
		if (!id) {
			namePrefillScenarioId = null;
		}
	});
</script>

{#if error}
	<div class="rounded-xl border border-slate-200 dark:border-gray-700 p-6 text-center">
		<p class="text-sm text-danger mb-3">{error}</p>
		<button type="button" class="btn btn--secondary text-sm" onclick={loadScenarios}>Retry</button>
	</div>
{:else if loading}
	<div class="space-y-4">
		<div class="h-10 bg-slate-100 dark:bg-gray-800 rounded-lg animate-pulse"></div>
		{#each Array(4) as _}
			<div class="rounded-xl border border-slate-200 dark:border-gray-700 p-5 animate-pulse">
				<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded w-1/3 mb-2"></div>
				<div class="h-3 bg-slate-100 dark:bg-gray-800 rounded w-3/4"></div>
			</div>
		{/each}
	</div>
{:else}
	<div class="grid gap-6 {compact ? '' : 'lg:grid-cols-[minmax(0,1fr)_20rem]'}">
		<div>
			<div
				class="rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50/50 dark:bg-gray-900/30 p-4 mb-4 space-y-3"
			>
				<label class="sr-only" for="scenario-search">Search scenarios</label>
				<input
					id="scenario-search"
					type="search"
					class="form-input w-full"
					placeholder="Search by name, category, or description…"
					bind:value={search}
				/>
				{#if categories.length > 0}
					<div
						class="flex flex-wrap gap-2"
						role="group"
						aria-label="Filter by category"
					>
						<button
							type="button"
							class={categoryPillClass(!category)}
							onclick={() => (category = "")}
						>
							All
						</button>
						{#each categories as option (option)}
							<button
								type="button"
								class={categoryPillClass(category === option)}
								onclick={() => (category = option)}
							>
								{option}
							</button>
						{/each}
					</div>
				{/if}
				<p class="text-xs text-slate-500 dark:text-slate-400">
					{filteredScenarios.length} scenario{filteredScenarios.length === 1 ? "" : "s"}
					{#if search.trim() || category}
						· <button type="button" class="text-primary hover:underline" onclick={() => { search = ""; category = ""; }}>Clear filters</button>
					{/if}
				</p>
			</div>

			{#if filteredScenarios.length === 0}
				<div class="rounded-xl border border-dashed border-slate-200 dark:border-gray-700 p-8 text-center">
					<p class="text-sm font-medium text-slate-900 dark:text-white mb-1">No scenarios match</p>
					<p class="text-sm text-slate-600 dark:text-slate-400 mb-3">
						Try a different search or category.
					</p>
					<button
						type="button"
						class="btn btn--secondary text-sm"
						onclick={() => {
							search = "";
							category = "";
						}}
					>
						Reset filters
					</button>
				</div>
			{:else}
				<div class="space-y-2" role="listbox" aria-label="Application scenarios">
					{#each recommendedFirst as scenario (scenario.id)}
						<button
							type="button"
							role="option"
							aria-selected={selectedScenario?.id === scenario.id}
							class="w-full text-left rounded-xl border transition-all px-4 py-4
								{selectedScenario?.id === scenario.id
								? 'border-primary bg-primary/5 ring-1 ring-primary/30 shadow-sm'
								: 'border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 hover:border-slate-300 dark:hover:border-gray-600 hover:shadow-sm'}"
							onclick={() => (selectedId = scenario.id)}
						>
							<div class="flex items-start justify-between gap-3 mb-1.5">
								<div class="min-w-0">
									<div class="flex flex-wrap items-center gap-2">
										<h2 class="text-sm font-semibold text-slate-900 dark:text-white">
											{scenario.title}
										</h2>
										{#if scenario.recommended}
											<span class="badge badge--success text-[10px]">Recommended</span>
										{/if}
									</div>
									<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
										{scenario.category}
									</p>
								</div>
								<span
									class="badge text-[10px] shrink-0 bg-slate-100 text-slate-600 dark:bg-gray-700 dark:text-slate-300"
								>
									{scenario.evalMetrics.length} metrics
								</span>
							</div>
							<p class="text-sm text-slate-600 dark:text-slate-400 line-clamp-2">
								{scenario.description}
							</p>
						</button>
					{/each}
				</div>
			{/if}
		</div>

		{#if !compact}
			<aside
				class="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-5 lg:sticky lg:top-20 h-fit"
			>
				{#if selectedScenario}
					<p
						class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1"
					>
						Selected scenario
					</p>
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white mb-2">
						{selectedScenario.title}
					</h2>
					<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">
						{selectedScenario.description}
					</p>

					{#if selectedScenario.evalMetrics.length > 0}
						<div class="mb-4">
							<p class="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
								Evaluation metrics
							</p>
							<ul class="flex flex-wrap gap-1.5">
								{#each selectedScenario.evalMetrics.slice(0, 6) as metric (metric)}
									<li>
										<span
											class="badge text-[10px] bg-slate-100 text-slate-600 dark:bg-gray-700 dark:text-slate-300"
										>
											{metric}
										</span>
									</li>
								{/each}
								{#if selectedScenario.evalMetrics.length > 6}
									<li>
										<span class="text-[10px] text-slate-500">
											+{selectedScenario.evalMetrics.length - 6} more
										</span>
									</li>
								{/if}
							</ul>
						</div>
					{/if}

					{#if onselect}
						{#if !scenarioOnly}
							<div class="mb-4">
								<label for="workspace-name" class="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
									{nameFieldLabel}
								</label>
								<input
									id="workspace-name"
									type="text"
									class="form-input text-sm w-full"
									bind:value={workspaceName}
									maxlength={120}
									placeholder={nameFieldPlaceholder || selectedScenario.title}
								/>
							</div>
						{/if}
						<button
							type="button"
							class="btn btn--primary w-full"
							disabled={!selectedScenario || (!scenarioOnly && !workspaceName.trim())}
							onclick={handleContinue}
						>
							{continueButtonLabel}
						</button>
						{#if continueHelpText}
							<p class="text-xs text-slate-500 dark:text-slate-400 mt-2 text-center">
								{continueHelpText}
							</p>
						{/if}
					{/if}
				{:else}
					<p class="text-sm text-slate-500 dark:text-slate-400">
						Select a scenario to continue.
					</p>
				{/if}
			</aside>
		{:else if onselect && selectedScenario}
			<div class="mt-4 space-y-3">
				{#if !scenarioOnly}
					<label for="workspace-name-compact" class="block text-xs font-medium text-slate-500 dark:text-slate-400">
						{nameFieldLabel}
					</label>
					<input
						id="workspace-name-compact"
						type="text"
						class="form-input text-sm w-full"
						bind:value={workspaceName}
						maxlength={120}
						placeholder={nameFieldPlaceholder || selectedScenario.title}
					/>
				{/if}
				<button
					type="button"
					class="btn btn--primary w-full"
					disabled={!scenarioOnly && !workspaceName.trim()}
					onclick={handleContinue}
				>
					{continueButtonLabel}
				</button>
			</div>
		{/if}
	</div>
{/if}
