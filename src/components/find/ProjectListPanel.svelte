<script lang="ts">
	import { onMount } from "svelte";
	import { listProjects } from "../../lib/find/project-api";
	import { loadBenchmarksByProject } from "../../lib/features/benchmarks/ui/benchmark-api";
	import {
		FIND_ROUTES,
		formatBenchmarkCount,
		type ProjectBenchmark,
	} from "../../lib/find";
	import ProjectAccordionList from "./ProjectAccordionList.svelte";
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
		/** When true, expanding a project previews it in the detail panel. The title still opens the project. */
		selectable?: boolean;
		embedded?: boolean;
		/** Currently selected project id (controlled, only used when `selectable`). */
		selectedId?: string | null;
		/** Called with a project id when a row is selected. */
		onselect?: (projectId: string) => void;
		/** Called with the loaded, filtered projects after each load/filter change. */
		onloaded?: (projects: Project[]) => void;
	}

	let {
		orgId,
		initialFilter = "active",
		activeTeamId,
		selectable = false,
		embedded = false,
		selectedId = null,
		onselect,
		onloaded,
	}: Props = $props();

	let projects = $state<Project[]>([]);
	let benchmarksByProject = $state<Record<string, ProjectBenchmark[]>>({});
	let loading = $state(true);
	let error = $state<string | null>(null);
	let filter = $state<ProjectListFilter>(initialFilter);
	let sortMode = $state<ProjectSortMode>("name");

	const projectStats = $derived(computeProjectStats(projects, benchmarksByProject));

	const filteredProjects = $derived(
		sortProjectsForList(
			projects.filter((w) => projectMatchesFilter(w, filter)),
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

	$effect(() => {
		if (!loading) onloaded?.(filteredProjects);
	});

	function selectProject(projectId: string) {
		onselect?.(projectId);
	}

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
		const url = new URL(window.location.href);
		url.searchParams.delete("tab");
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

<div class={embedded ? "" : "card p-5"}>
	{#if !embedded}
		<div class="flex flex-wrap items-center justify-between gap-3 mb-4">
			<div>
				<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Projects</h2>
				<p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
					Active projects and archived projects for historical reporting.
				</p>
			</div>
		</div>
	{/if}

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
		<div class="space-y-2">
			{#each Array(4) as _}
				<div class="h-14 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
			{/each}
		</div>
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
	{:else}
		<ProjectAccordionList
			{orgId}
			projects={filteredProjects}
			previewId={selectable ? selectedId : null}
			onPreview={selectable ? selectProject : undefined}
			variant="rich"
			{benchmarksByProject}
		/>
	{/if}
</div>
