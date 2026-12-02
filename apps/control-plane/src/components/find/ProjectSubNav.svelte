<script lang="ts">
	import { onMount, tick } from "svelte";
	import { FIND_ROUTES, projectSectionFromPath } from "../../lib/find";
	import { listProjects } from "../../lib/find/project-api";
	import {
		isArchivedProject,
		isProjectSortMode,
		readProjectSortMode,
		sortProjectsForList,
		type Project,
		type ProjectSortMode,
	} from "../../lib/find/project-stats";
	import ProjectAccordionList from "./ProjectAccordionList.svelte";
	import ProjectSortControl from "./ProjectSortControl.svelte";

	interface Props {
		projectId: string;
		orgId: string;
		activeTeamId?: string;
		projectName?: string;
	}

	let { projectId, orgId, activeTeamId, projectName }: Props = $props();

	let projects = $state<Project[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let sortMode = $state<ProjectSortMode>("name");
	let pathname = $state("");
	let drawerOpen = $state(false);
	let openButton: HTMLButtonElement;
	let closeButton: HTMLButtonElement;
	const drawerId = $props.id();

	async function openDrawer() {
		drawerOpen = true;
		await tick();
		closeButton?.focus();
	}

	function closeDrawer() {
		drawerOpen = false;
		openButton?.focus();
	}

	const activeSection = $derived(projectSectionFromPath(pathname));

	const listed = $derived.by(() => {
		const rows = projects.filter(
			(project) => !isArchivedProject(project) || project._id === projectId,
		);
		if (projectId && !rows.some((project) => project._id === projectId)) {
			rows.push({
				_id: projectId,
				name: projectName?.trim() || "Project",
				teamId: activeTeamId ?? null,
				visibility: "team",
				createdBy: "",
				createdAt: "",
				updatedAt: "1970-01-01T00:00:00.000Z",
			});
		}
		return sortProjectsForList(rows, sortMode);
	});

	async function load() {
		if (!activeTeamId) {
			projects = [];
			loading = false;
			return;
		}
		loading = true;
		error = null;
		try {
			projects = await listProjects(orgId, activeTeamId);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load projects";
			projects = [];
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		if (typeof window === "undefined") return;
		pathname = window.location.pathname;
		void load();
		const syncPath = () => {
			pathname = window.location.pathname;
		};
		window.addEventListener("popstate", syncPath);
		return () => window.removeEventListener("popstate", syncPath);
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
</script>

<svelte:window onkeydown={(event) => {
	if (event.key === "Escape" && drawerOpen && closeButton?.getClientRects().length) closeDrawer();
}} />

<div class="border-b border-slate-200 bg-white px-2 dark:border-gray-800 dark:bg-gray-900 lg:hidden">
	<button
		bind:this={openButton}
		type="button"
		class="btn btn--ghost"
		aria-controls={drawerId}
		aria-expanded={drawerOpen}
		onclick={openDrawer}
	>
		<svg class="size-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3.75 6.75h6l1.5 2.25h9v9h-16.5z" />
		</svg>
		Browse projects
	</button>
</div>
{#if drawerOpen}
	<button type="button" class="fixed inset-0 z-40 bg-black/40 lg:hidden" tabindex="-1" aria-label="Close project navigation" onclick={closeDrawer}></button>
{/if}
<aside
	id={drawerId}
	class="fixed inset-y-0 left-0 z-50 w-72 max-w-[calc(100vw-2rem)] shrink-0 flex-col overflow-hidden border-r border-slate-200 bg-white dark:border-gray-800 dark:bg-gray-900 lg:sticky lg:top-14 lg:z-10 lg:flex lg:h-[calc(100vh-3.5rem)] lg:w-64 lg:self-start {drawerOpen ? 'flex' : 'hidden'}"
	aria-label="Projects"
>
	<div class="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-3 dark:border-gray-800">
		<h2 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
			Projects
		</h2>
		<div class="flex items-center gap-2">
			<a href={FIND_ROUTES.new} class="text-xs font-medium text-primary hover:underline">New</a>
			<button bind:this={closeButton} type="button" class="btn btn--ghost min-h-8 px-2 lg:hidden" onclick={closeDrawer}>Close</button>
		</div>
	</div>
	<div class="border-b border-slate-200 px-3 py-2 dark:border-gray-800">
		<ProjectSortControl mode={sortMode} onchange={(mode) => (sortMode = mode)} />
	</div>
	<div class="min-h-0 flex-1 overflow-y-auto px-2 py-2">
		{#if error}
			<p class="px-2 py-2 text-sm text-danger">{error}</p>
			<button type="button" class="btn btn--secondary mx-2 text-sm" onclick={load}>Retry</button>
		{:else if loading}
			<div class="space-y-2 px-1">
				{#each Array(4) as _, index (index)}
					<div class="h-9 rounded bg-slate-100 animate-pulse dark:bg-gray-800"></div>
				{/each}
			</div>
		{:else if listed.length === 0}
			<p class="px-2 py-3 text-sm text-slate-500 dark:text-slate-400">
				{projectName ? "No other projects yet." : "No projects yet."}
			</p>
		{:else}
			<ProjectAccordionList
				{orgId}
				projects={listed}
				activeProjectId={projectId}
				{activeSection}
				activePath={pathname}
				variant="compact"
			/>
		{/if}
	</div>
	<div class="border-t border-slate-200 px-3 py-2 dark:border-gray-800">
		<a
			href={FIND_ROUTES.hub}
			class="flex min-h-11 items-center rounded-md px-2 text-sm text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-gray-800 dark:hover:text-white"
		>
			All projects
		</a>
	</div>
</aside>
