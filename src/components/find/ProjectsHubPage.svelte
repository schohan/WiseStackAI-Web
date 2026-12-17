<script lang="ts">
	import { onMount } from "svelte";
	import FilterPanel from "../shared/FilterPanel.svelte";
	import FindModelsShell from "./FindModelsShell.svelte";
	import ProjectListPanel from "./ProjectListPanel.svelte";
	import ProjectDetailPanel from "./ProjectDetailPanel.svelte";
	import { type Project, type ProjectListFilter } from "../../lib/find";

	interface Props {
		orgId: string;
		activeTeamId: string;
		activeTeamName?: string;
		initialFilter?: ProjectListFilter;
		initialProjectId?: string | null;
	}

	let {
		orgId,
		activeTeamId,
		activeTeamName,
		initialFilter = "active",
		initialProjectId = null,
	}: Props = $props();

	let selectedId = $state<string | null>(initialProjectId);
	let sidebarOpen = $state(!initialProjectId);

	onMount(() => {
		// Desktop has room for the list beside the project; small screens keep it as an overlay.
		if (window.matchMedia("(min-width: 64rem)").matches) sidebarOpen = true;
	});

	function readProjectFromUrl(): string | null {
		if (typeof window === "undefined") return null;
		return new URLSearchParams(window.location.search).get("project");
	}

	function syncSelectionToUrl(id: string | null) {
		if (typeof window === "undefined") return;
		const url = new URL(window.location.href);
		if (id) {
			url.searchParams.set("project", id);
		} else {
			url.searchParams.delete("project");
		}
		url.searchParams.delete("tab");
		window.history.replaceState({}, "", url.pathname + url.search);
	}

	function selectProject(id: string) {
		selectedId = id;
		syncSelectionToUrl(id);
		if (!window.matchMedia("(min-width: 64rem)").matches) sidebarOpen = false;
	}

	function onProjectsLoaded(projects: Project[]) {
		const stillExists = selectedId && projects.some((w) => w._id === selectedId);
		if (!stillExists) {
			const next = projects[0]?._id ?? null;
			selectedId = next;
			syncSelectionToUrl(next);
		}
	}

	$effect(() => {
		if (typeof window === "undefined") return;
		const onPop = () => {
			selectedId = readProjectFromUrl();
		};
		window.addEventListener("popstate", onPop);
		return () => window.removeEventListener("popstate", onPop);
	});
</script>

<FindModelsShell {orgId} mode="hub" {activeTeamId} {activeTeamName}>
	<div class="flex items-start gap-2 sm:gap-4 lg:gap-6">
		<FilterPanel label="Projects" landmarkLabel="Project list" expandedWidth="lg:w-[22rem]" bind:open={sidebarOpen}>
			<ProjectListPanel
				{orgId}
				{activeTeamId}
				initialFilter={initialFilter}
				selectable
				embedded
				selectedId={selectedId}
				onselect={selectProject}
				onloaded={onProjectsLoaded}
			/>
		</FilterPanel>

		{#if selectedId}
			<div class="min-w-0 flex-1">
				{#key selectedId}
					<ProjectDetailPanel {orgId} projectId={selectedId} />
				{/key}
			</div>
		{:else}
			<div
				class="card flex min-h-64 min-w-0 flex-1 flex-col items-center justify-center p-8 text-center"
			>
				<p class="text-sm font-medium text-slate-900 dark:text-white mb-1">
					Select a project
				</p>
				<p class="text-sm text-slate-600 dark:text-slate-400 max-w-sm">
					Choose a project on the left to see recent Quick Compares and benchmarks.
				</p>
			</div>
		{/if}
	</div>
</FindModelsShell>
