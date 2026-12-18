<script lang="ts">
	/**
	 * The Projects page: what needs the reader across projects first, then the projects, filtered,
	 * sorted and searchable. Counts match each project's tabs.
	 */
	import { onMount } from "svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { loadProjectSummaries, type ProjectSummary } from "../../lib/find/project-summaries";
	import NeedsYouPanel from "./NeedsYouPanel.svelte";
	import ProjectCard from "./ProjectCard.svelte";
	import SegmentedControl from "../ui/SegmentedControl.svelte";
	import type { ProjectCardView, ProjectHubFilter } from "../../lib/find/project-card";
	import { matchesSearch, SEARCH_THRESHOLD } from "../../lib/find/project-tab-views";
	import ProjectSortControl from "./ProjectSortControl.svelte";
	import {
		isArchivedProject,
		isProjectSortMode,
		readProjectSortMode,
		sortProjectsForList,
		type ProjectSortMode,
		type Project,
	} from "../../lib/find";

	interface Props {
		orgId: string;
		initialFilter?: ProjectHubFilter;
		activeTeamId: string;
	}

	let { orgId, initialFilter = "active", activeTeamId }: Props = $props();

	let projects = $state<Project[]>([]);
	let summaries = $state.raw<ProjectSummary[]>([]);
	const views = $derived(new Map<string, ProjectCardView>(summaries.map((item) => [item.project._id, item.view])));
	let loading = $state(true);
	let error = $state<string | null>(null);
	// svelte-ignore state_referenced_locally
	let filter = $state<ProjectHubFilter>(initialFilter);
	let sortMode = $state<ProjectSortMode>("name");
	let query = $state("");

	const active = $derived(projects.filter((project) => !isArchivedProject(project)));
	const archivedCount = $derived(projects.length - active.length);
	const needingAttention = $derived(active.filter((project) => (views.get(project._id)?.attention.length ?? 0) > 0));

	const filterOptions = $derived([
		{ id: "active" as const, label: `All (${active.length})` },
		...(needingAttention.length > 0 ? [{ id: "attention" as const, label: `Needs attention (${needingAttention.length})` }] : []),
		...(archivedCount > 0 || filter === "archived" ? [{ id: "archived" as const, label: `Archived (${archivedCount})` }] : []),
	]);

	const shown = $derived(
		sortProjectsForList(
			(filter === "archived" ? projects.filter(isArchivedProject) : filter === "attention" ? needingAttention : active).filter((project) =>
				matchesSearch(query, [project.name, project.description, views.get(project._id)?.ownerLabel]),
			),
			sortMode,
		),
	);

	async function load() {
		loading = true;
		error = null;
		try {
			summaries = await loadProjectSummaries(orgId, activeTeamId);
			projects = summaries.map((item) => item.project);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load projects";
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void load();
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

	function setFilter(next: ProjectHubFilter) {
		filter = next;
		const url = new URL(window.location.href);
		if (next === "active") url.searchParams.delete("filter");
		else url.searchParams.set("filter", next);
		window.history.replaceState({}, "", url.pathname + url.search);
	}
</script>

<div class="space-y-6">
	{#if !loading && !error}
		<NeedsYouPanel {summaries} />
	{/if}

	<div class="flex flex-wrap items-center justify-between gap-3">
		<div class="flex flex-wrap items-center gap-2">
			{#if filterOptions.length > 1}
				<SegmentedControl options={filterOptions} value={filter} label="Show projects" onChange={setFilter} size="sm" />
			{/if}
			<ProjectSortControl mode={sortMode} onchange={(mode) => (sortMode = mode)} />
			{#if projects.length > SEARCH_THRESHOLD || query}
				<input type="search" class="form-input w-56 text-sm" placeholder="Search projects" aria-label="Search projects" bind:value={query} />
			{/if}
		</div>
		{#if !loading && projects.length > 0}
			<p class="text-xs text-ink-subtle">{active.length} {active.length === 1 ? "project" : "projects"}</p>
		{/if}
	</div>

	{#if error}
		<div class="notice notice--danger" role="alert">
			{error}
			<button type="button" class="ml-2 font-medium underline" onclick={load}>Retry</button>
		</div>
	{:else if loading}
		<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Loading projects">
			{#each Array(3) as _, index (index)}
				<div class="h-44 animate-pulse rounded-card border border-line bg-surface-muted"></div>
			{/each}
		</div>
	{:else if shown.length === 0}
		<div class="rounded-card border border-dashed border-line p-8 text-center">
			{#if query}
				<p class="text-sm text-ink-muted">No projects match. <button type="button" class="link" onclick={() => (query = "")}>Show all</button></p>
			{:else if filter === "archived"}
				<p class="text-sm font-medium text-ink">No archived projects</p>
				<p class="mt-1 text-sm text-ink-muted">Archive a project from its settings to keep its history without active use.</p>
			{:else if filter === "attention"}
				<p class="text-sm text-ink-muted">Nothing waits on you. <button type="button" class="link" onclick={() => setFilter("active")}>Show all projects</button></p>
			{:else}
				<p class="text-sm font-medium text-ink">No projects yet</p>
				<p class="mb-4 mt-1 text-sm text-ink-muted">Create a project for one application scenario, then compare models on your prompts inside it.</p>
				<a href={FIND_ROUTES.new} class="btn btn--primary text-sm">Create project</a>
			{/if}
		</div>
	{:else}
		<ul class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Projects">
			{#each shown as project (project._id)}
				<li class="flex *:flex-1">
					<ProjectCard {project} view={views.get(project._id)!} />
				</li>
			{/each}
		</ul>
	{/if}
</div>
