<script lang="ts">
	import { onMount } from "svelte";
	import { listProjects } from "../../lib/find/project-api";
	import { loadBenchmarksByProject } from "../../lib/features/benchmarks/ui/benchmark-api";
	import {
		FIND_ROUTES,
		formatBenchmarkCount,
		type ProjectBenchmark,
	} from "../../lib/find";
	import ProjectListRows from "./ProjectListRows.svelte";
	import ProjectCard from "./ProjectCard.svelte";
	import { buildProjectCardView } from "../../lib/find/project-card";
	import { fetchQuickCompareSummaries, type QuickCompareProjectSummary } from "../../lib/quick-compare-api";
	import ProjectSortControl from "./ProjectSortControl.svelte";
	import {
		computeProjectStats,
		isProjectSortMode,
		readProjectSortMode,
		sortProjectsForList,
		projectMatchesFilter,
		type ProjectListFilter,
		type ProjectSortMode,
		type Project,
	} from "../../lib/find";

	interface Props {
		orgId: string;
		initialFilter?: ProjectListFilter;
		activeTeamId: string;
		/** Drops the card, for use inside a sidebar. */
		embedded?: boolean;
		/** Project whose page is open: highlighted, and listed even when archived. */
		activeProjectId?: string | null;
		/** `cards` is the Projects page grid; `rows` the compact list for sidebars. */
		layout?: "rows" | "cards";
	}

	let {
		orgId,
		initialFilter = "active",
		activeTeamId,
		embedded = false,
		activeProjectId = null,
		layout = "rows",
	}: Props = $props();
	const cards = $derived(layout === "cards");

	let projects = $state<Project[]>([]);
	let benchmarksByProject = $state<Record<string, ProjectBenchmark[]>>({});
	let quickComparesByProject = $state<Record<string, QuickCompareProjectSummary>>({});
	let loading = $state(true);
	let error = $state<string | null>(null);
	let filter = $state<ProjectListFilter>(initialFilter);
	let sortMode = $state<ProjectSortMode>("name");

	const projectStats = $derived(computeProjectStats(projects, benchmarksByProject));

	const filteredProjects = $derived(
		sortProjectsForList(
			projects.filter((w) => w._id === activeProjectId || projectMatchesFilter(w, filter)),
			sortMode,
		),
	);

	const filterCounts = $derived({
		active: projectStats.total,
		archived: projectStats.archived,
	});

	$effect(() => {
		filter = initialFilter;
	});

	async function load() {
		loading = true;
		error = null;
		try {
			const [ws, evals] = await Promise.all([
				listProjects(orgId, activeTeamId),
				loadBenchmarksByProject(orgId, activeTeamId),
			]);
			// Cards also count Quick Compares; wait for them so counts do not jump from 0.
			quickComparesByProject = cards
				? await fetchQuickCompareSummaries(orgId, ws.map((project) => project._id))
				: {};
			projects = ws;
			benchmarksByProject = evals;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load projects";
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		load();
	});

	onMount(() => {
		sortMode = readProjectSortMode();
		const onSort = (event: Event) => {
			const detail = (event as CustomEvent<unknown>).detail;
			if (isProjectSortMode(detail)) sortMode = detail;
		};
		window.addEventListener("ws-project-sort", onSort);
		return () => window.removeEventListener("ws-project-sort", onSort);
	});

	function setFilter(next: ProjectListFilter) {
		filter = next;
		// Only the projects list page keeps the filter in its URL; a sidebar leaves the page URL alone.
		if (embedded) return;
		const url = new URL(window.location.href);
		if (next === "active") {
			url.searchParams.delete("filter");
		} else {
			url.searchParams.set("filter", next);
		}
		window.history.replaceState({}, "", url.pathname + url.search);
	}

	function filterButtonClass(active: boolean): string {
		return `px-3 py-1.5 text-xs font-medium rounded-full transition-colors ${
			active
				? "bg-brand-600 text-white shadow-sm dark:bg-brand-500"
				: "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-gray-800 dark:text-slate-300 dark:hover:bg-gray-700"
		}`;
	}

	function filterLabel(key: ProjectListFilter, label: string): string {
		const count = filterCounts[key];
		return count > 0 ? `${label} (${count})` : label;
	}
</script>

<div class={embedded || cards ? "" : "card p-5"}>
	<div class="flex flex-wrap items-center justify-between gap-3 mb-4">
		<div class="flex flex-wrap items-center gap-2">
		{#if projectStats.archived > 0 || filter === "archived"}
		<div class="flex flex-wrap gap-2" role="tablist" aria-label="Project filters">
			<button
				type="button"
				class={filterButtonClass(filter === "active")}
				onclick={() => setFilter("active")}
			>
				{filterLabel("active", "Active")}
			</button>
			<button
				type="button"
				class={filterButtonClass(filter === "archived")}
				onclick={() => setFilter("archived")}
			>
				{filterLabel("archived", "Archived")}
			</button>
		</div>
		{/if}
		<ProjectSortControl mode={sortMode} onchange={(mode) => (sortMode = mode)} />
		</div>

		{#if !embedded && !loading && (projectStats.total > 0 || projectStats.archived > 0)}
			<p class="text-xs text-slate-500 dark:text-slate-400">
				{projectStats.total + projectStats.archived} total
				{#if projectStats.benchmarkCount > 0}
					· {formatBenchmarkCount(projectStats.benchmarkCount)}
				{/if}
			</p>
		{/if}
	</div>

	{#if error}
		<p class="text-sm text-danger mb-3">{error}</p>
		<button type="button" class="btn btn--secondary text-sm" onclick={load}>Retry</button>
	{:else if loading}
		{#if cards}
			<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
				{#each Array(3) as _, index (index)}
					<div class="h-64 rounded-xl border border-slate-200 bg-slate-50 animate-pulse dark:border-gray-700 dark:bg-gray-900"></div>
				{/each}
			</div>
		{:else}
			<div class="space-y-2">
				{#each Array(4) as _}
					<div class="h-14 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
				{/each}
			</div>
		{/if}
	{:else if filteredProjects.length === 0}
		<div class="rounded-lg border border-dashed border-slate-200 dark:border-gray-700 p-8 text-center">
			<p class="text-sm font-medium text-slate-900 dark:text-white mb-1">
				{#if filter === "archived"}
					No archived projects
				{:else}
					No projects yet
				{/if}
			</p>
			<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">
				{#if filter === "archived"}
					Archive a project from its settings page when you want to keep historical data without active use.
				{:else}
					Create a project for one application scenario, then run Quick Compares and benchmarks inside it.
				{/if}
			</p>
			{#if filter === "active"}
				<a href={FIND_ROUTES.new} class="btn btn--primary text-sm">Create project</a>
			{:else if projectStats.total > 0}
				<button type="button" class="btn btn--secondary text-sm" onclick={() => setFilter("active")}>
					View active ({projectStats.total})
				</button>
			{/if}
		</div>
	{:else if cards}
		<ul class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Projects">
			{#each filteredProjects as project (project._id)}
				<li class="flex *:flex-1">
					<ProjectCard
						{project}
						view={buildProjectCardView(project, benchmarksByProject[project._id] ?? [], quickComparesByProject[project._id] ?? null)}
					/>
				</li>
			{/each}
		</ul>
	{:else}
		<ProjectListRows
			projects={filteredProjects}
			{activeProjectId}
			{benchmarksByProject}
		/>
	{/if}
</div>
