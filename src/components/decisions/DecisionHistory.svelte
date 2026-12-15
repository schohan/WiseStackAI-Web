<script lang="ts">
	import DecisionDetailView from "./DecisionDetailView.svelte";
	import { projectTabPageClass } from "../../lib/find/project-tab-layout";
	import { scenarioLabel } from "../../lib/find/scenario-label";
	import { GENERAL_SCENARIO_KEY } from "../../lib/find/approval-scope";
	import { BENCHMARK_SCENARIO_SEEDS } from "../../lib/modules/benchmark-scenarios/benchmark-scenario.catalog";

	const scenarioOptions = [...BENCHMARK_SCENARIO_SEEDS]
		.map((scenario) => ({ id: scenario.id, title: scenario.title }))
		.sort((a, b) => a.title.localeCompare(b.title));

	interface Team {
		_id: string;
		name: string;
	}

	interface SelectedModel {
		modelId: string;
		modelName: string;
		providerName: string;
	}

	interface DecisionSummary {
		benchmarkId: string;
		benchmarkName: string;
		projectName: string | null;
		/** Null for General. */
		scenarioId?: string | null;
		datasetId: string;
		selectedModel: SelectedModel | null;
		tierChosen: string;
		decisionStatus?: "approved" | "superseded" | "proposed" | "changes_requested" | "rejected" | "withdrawn" | "recorded";
		selectedBy: string | null;
		selectedAt: string | null;
		overrideReason: string | null;
		benchmarkSummary: unknown;
		/** Set when the model was picked without a benchmark. */
		withoutBenchmark?: { reason: string; quickCompareId: string; modelName: string } | null;
		teamId: string;
		createdAt: string;
		completedAt: string | null;
	}

	interface Props {
		orgId: string;
		teams: Team[];
		activeTeamId?: string;
		activeTeamName?: string;
		projectFilterId?: string;
		embedded?: boolean;
		canExportBrief?: boolean;
	}

	let {
		orgId,
		teams,
		activeTeamId,
		activeTeamName,
		projectFilterId = "",
		embedded = false,
		canExportBrief = false,
	}: Props = $props();

	let decisions = $state<DecisionSummary[]>([]);
	let total = $state(0);
	let loading = $state(true);
	let error = $state<string | null>(null);

	let view = $state<"list" | "detail">("list");
	let selectedBenchmarkId = $state<string | null>(null);

	// Filters
	let searchText = $state("");
	let selectedTeamId = $state(activeTeamId ?? "");
	let dateFrom = $state("");
	let dateTo = $state("");
	let scenarioFilterId = $state("");

	// Pagination
	let page = $state(0);
	const pageSize = 20;

	let searchTimeout: ReturnType<typeof setTimeout> | undefined;

	let totalPages = $derived(Math.max(1, Math.ceil(total / pageSize)));

	const tierConfig: Record<string, { label: string; class: string }> = {
		performance: { label: "Performance", class: "badge--info" },
		budget: { label: "Budget", class: "badge--success" },
		balanced: { label: "Balanced", class: "badge--warning" },
		manual: { label: "No benchmark", class: "badge--neutral" },
	};

	async function fetchDecisions() {
		loading = true;
		error = null;
		try {
			const params = new URLSearchParams();
			params.set("limit", String(pageSize));
			params.set("offset", String(page * pageSize));
			if (searchText.trim()) params.set("search", searchText.trim());
			if (selectedTeamId) params.set("teamId", selectedTeamId);
			if (scenarioFilterId) params.set("scenarioId", scenarioFilterId);
			if (dateFrom) params.set("from", new Date(dateFrom).toISOString());
			if (dateTo) {
				const end = new Date(dateTo);
				end.setHours(23, 59, 59, 999);
				params.set("to", end.toISOString());
			}
			if (projectFilterId) {
				params.set("projectId", projectFilterId);
			}

			const res = await fetch(`/api/orgs/${orgId}/decisions?${params}`);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as { decisions: DecisionSummary[]; total: number };
			decisions = data.decisions;
			total = data.total;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load decisions";
		} finally {
			loading = false;
		}
	}

	function handleSearchInput(e: Event) {
		const target = e.target as HTMLInputElement;
		clearTimeout(searchTimeout);
		searchTimeout = setTimeout(() => {
			searchText = target.value;
			page = 0;
		}, 300);
	}

	function handleDateFromChange(e: Event) {
		dateFrom = (e.target as HTMLInputElement).value;
		page = 0;
	}

	function handleDateToChange(e: Event) {
		dateTo = (e.target as HTMLInputElement).value;
		page = 0;
	}

	function clearFilters() {
		searchText = "";
		dateFrom = "";
		dateTo = "";
		scenarioFilterId = "";
		page = 0;
	}

	let hasFilters = $derived(searchText.trim() !== "" || dateFrom !== "" || dateTo !== "" || scenarioFilterId !== "");

	function viewDetail(benchmarkId: string) {
		selectedBenchmarkId = benchmarkId;
		view = "detail";
	}

	function handleDetailBack() {
		view = "list";
		selectedBenchmarkId = null;
	}

	function getTeamName(teamIdVal: string): string {
		return teams.find((t) => t._id === teamIdVal)?.name ?? "Unknown Team";
	}

	function formatDate(dateStr: string): string {
		return new Date(dateStr).toLocaleDateString("en-US", {
			month: "short",
			day: "numeric",
			year: "numeric",
		});
	}

	function formatDateTime(dateStr: string): string {
		return new Date(dateStr).toLocaleString("en-US", {
			month: "short",
			day: "numeric",
			year: "numeric",
			hour: "numeric",
			minute: "2-digit",
		});
	}

	$effect(() => {
		// Re-fetch whenever filter state changes
		void searchText;
		void selectedTeamId;
		void dateFrom;
		void dateTo;
		void scenarioFilterId;
		void page;
		fetchDecisions();
	});
</script>

{#if view === "detail" && selectedBenchmarkId}
	<DecisionDetailView
		{orgId}
		benchmarkId={selectedBenchmarkId}
		{embedded}
		{canExportBrief}
		onback={handleDetailBack}
	/>
{:else}
	<div class={projectTabPageClass(embedded)}>
		{#if !embedded}
			<!-- Header -->
			<div class="mb-6">
				<h1 class="text-2xl font-bold text-slate-900 dark:text-white">Decision History</h1>
				<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
					{#if projectFilterId}
						Model selection decisions for this project.
					{:else}
						Chronological log of all model selection decisions for your team.
					{/if}
				</p>
			</div>
		{/if}

		<!-- Filters -->
		<div class="card p-4 mb-6">
			<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
				<div>
					<label for="decision-search" class="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Search</label>
					<input
						id="decision-search"
						type="text"
						placeholder="Model, project, benchmark..."
						class="w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-1.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
						value={searchText}
						oninput={handleSearchInput}
					/>
				</div>
				<div>
					<p class="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Team</p>
					<p class="text-sm text-slate-900 dark:text-white py-1.5">{activeTeamName ?? "—"}</p>
				</div>
				<div>
					<label for="decision-scenario" class="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Scenario</label>
					<select
						id="decision-scenario"
						class="w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-1.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
						value={scenarioFilterId}
						onchange={(e) => {
							scenarioFilterId = (e.target as HTMLSelectElement).value;
							page = 0;
						}}
					>
						<option value="">All scenarios</option>
						<option value={GENERAL_SCENARIO_KEY}>General</option>
						{#each scenarioOptions as scenario (scenario.id)}
							<option value={scenario.id}>{scenario.title}</option>
						{/each}
					</select>
				</div>
				<div>
					<label for="decision-from" class="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">From</label>
					<input
						id="decision-from"
						type="date"
						class="w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-1.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
						value={dateFrom}
						onchange={handleDateFromChange}
					/>
				</div>
				<div>
					<label for="decision-to" class="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">To</label>
					<input
						id="decision-to"
						type="date"
						class="w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-1.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
						value={dateTo}
						onchange={handleDateToChange}
					/>
				</div>
			</div>
			{#if hasFilters}
				<div class="mt-3 flex items-center justify-between">
					<span class="text-xs text-slate-500 dark:text-slate-400">
						{total} result{total !== 1 ? "s" : ""}
					</span>
					<button
						class="text-xs text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300 font-medium"
						onclick={clearFilters}
					>
						Clear filters
					</button>
				</div>
			{/if}
		</div>

		<!-- Content -->
		{#if error}
			<div class="card p-6 text-center">
				<p class="text-sm text-danger mb-3">{error}</p>
				<button class="btn btn--secondary text-sm" onclick={fetchDecisions}>Retry</button>
			</div>
		{:else if loading && decisions.length === 0}
			<div class="space-y-3">
				{#each Array(4) as _}
					<div class="card p-5 animate-pulse">
						<div class="flex items-center justify-between">
							<div class="space-y-2 flex-1">
								<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded w-1/3"></div>
								<div class="h-3 bg-slate-100 dark:bg-gray-800 rounded w-1/2"></div>
							</div>
							<div class="h-6 bg-slate-200 dark:bg-gray-700 rounded w-20"></div>
						</div>
					</div>
				{/each}
			</div>
		{:else if decisions.length === 0}
			<div class="card p-12 text-center">
				<svg class="mx-auto w-12 h-12 text-slate-300 dark:text-gray-600 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
				</svg>
				<h3 class="text-base font-medium text-slate-900 dark:text-white mb-1">
					{hasFilters ? "No decisions match your filters" : "No decisions yet"}
				</h3>
				<p class="text-sm text-slate-500 dark:text-slate-400 mb-4">
					{hasFilters
						? "Try adjusting your search or filters."
						: "Decisions are recorded when a team member selects a recommendation tier after running a benchmark, or approves a model without one."}
				</p>
				{#if hasFilters}
					<button class="btn btn--secondary text-sm" onclick={clearFilters}>Clear filters</button>
				{/if}
			</div>
		{:else}
			<div class="space-y-3">
				{#each decisions as decision (decision.benchmarkId)}
					{@const tier = tierConfig[decision.tierChosen] ?? { label: decision.tierChosen, class: "bg-slate-200 text-slate-600 dark:bg-gray-700 dark:text-slate-400" }}
					<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
					<div
						class="card p-5 w-full text-left hover:shadow-md transition-shadow cursor-pointer"
						onclick={() => viewDetail(decision.benchmarkId)}
						role="button"
						tabindex="0"
					>
						<div class="flex items-start justify-between gap-4">
							<div class="min-w-0 flex-1">
								<div class="flex items-center gap-3 mb-1">
									<h3 class="text-sm font-semibold text-slate-900 dark:text-white truncate">
										{decision.benchmarkName}
									</h3>
									<span class="badge {tier.class} text-xs shrink-0">{tier.label}</span>
									{#if decision.decisionStatus === "proposed"}
										<span class="badge badge--warning text-xs shrink-0">Awaiting approval</span>
									{:else if decision.decisionStatus === "approved"}
										<span class="badge badge--success text-xs shrink-0">Approved</span>
									{:else if decision.decisionStatus === "superseded"}
										<span class="badge badge--neutral text-xs shrink-0" title="A newer approval for the same scenario in this project replaced it">Replaced</span>
									{:else if decision.decisionStatus === "changes_requested"}
										<span class="badge badge--warning text-xs shrink-0">Changes requested</span>
									{:else if decision.decisionStatus === "rejected"}
										<span class="badge badge--neutral text-xs shrink-0">Rejected</span>
									{:else if decision.decisionStatus === "withdrawn"}
										<span class="badge badge--neutral text-xs shrink-0">Withdrawn</span>
									{/if}
								</div>

								{#if decision.selectedModel}
									<p class="text-sm text-slate-700 dark:text-slate-300 mb-2">
										Selected: <span class="font-medium">{decision.selectedModel.modelName}</span>
										<span class="text-slate-400 dark:text-slate-500">({decision.selectedModel.providerName})</span>
									</p>
								{/if}

								<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 dark:text-slate-500">
									{#if decision.projectName}
										<span>Project: {decision.projectName}</span>
										<span>&middot;</span>
									{/if}
									<span>Scenario: {scenarioLabel(decision.scenarioId)}</span>
									<span>&middot;</span>
									<span>{getTeamName(decision.teamId)}</span>
									<span>&middot;</span>
									<span>{decision.selectedAt ? formatDateTime(decision.selectedAt) : formatDate(decision.createdAt)}</span>
									{#if decision.overrideReason}
										<span>&middot;</span>
										<span class="text-amber-600 dark:text-amber-400">Override: {decision.overrideReason}</span>
									{/if}
									{#if decision.withoutBenchmark}
										<span>&middot;</span>
										<span class="wrap-anywhere">Why no benchmark: {decision.withoutBenchmark.reason}</span>
									{/if}
								</div>
							</div>

							<div class="shrink-0 text-slate-400 dark:text-slate-500">
								<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
								</svg>
							</div>
						</div>
					</div>
				{/each}
			</div>

			<!-- Pagination -->
			{#if totalPages > 1}
				<div class="mt-6 flex items-center justify-between">
					<p class="text-xs text-slate-500 dark:text-slate-400">
						Showing {page * pageSize + 1}–{Math.min((page + 1) * pageSize, total)} of {total}
					</p>
					<div class="flex items-center gap-2">
						<button
							class="btn btn--secondary text-xs px-3 py-1.5"
							disabled={page === 0}
							onclick={() => (page = Math.max(0, page - 1))}
						>
							Previous
						</button>
						<span class="text-xs text-slate-600 dark:text-slate-400">
							Page {page + 1} of {totalPages}
						</span>
						<button
							class="btn btn--secondary text-xs px-3 py-1.5"
							disabled={page >= totalPages - 1}
							onclick={() => (page = Math.min(totalPages - 1, page + 1))}
						>
							Next
						</button>
					</div>
				</div>
			{/if}
		{/if}
	</div>
{/if}
