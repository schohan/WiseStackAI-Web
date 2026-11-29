<script lang="ts">
	import FilterPanel from "../shared/FilterPanel.svelte";
	import FindModelsShell from "./FindModelsShell.svelte";
	import WorkspaceListPanel from "./WorkspaceListPanel.svelte";
	import WorkspaceDetailPanel from "./WorkspaceDetailPanel.svelte";
	import { type ScenarioWorkspace, type WorkspaceListFilter } from "../../lib/find";

	interface Props {
		orgId: string;
		activeTeamId: string;
		activeTeamName?: string;
		initialFilter?: WorkspaceListFilter;
		initialWorkspaceId?: string | null;
	}

	let {
		orgId,
		activeTeamId,
		activeTeamName,
		initialFilter = "active",
		initialWorkspaceId = null,
	}: Props = $props();

	let selectedId = $state<string | null>(initialWorkspaceId);
	let sidebarOpen = $state(!initialWorkspaceId);

	function readWorkspaceFromUrl(): string | null {
		if (typeof window === "undefined") return null;
		return new URLSearchParams(window.location.search).get("workspace");
	}

	function syncSelectionToUrl(id: string | null) {
		if (typeof window === "undefined") return;
		const url = new URL(window.location.href);
		if (id) {
			url.searchParams.set("workspace", id);
		} else {
			url.searchParams.delete("workspace");
		}
		url.searchParams.delete("tab");
		window.history.replaceState({}, "", url.pathname + url.search);
	}

	function selectWorkspace(id: string) {
		selectedId = id;
		syncSelectionToUrl(id);
		if (!window.matchMedia("(min-width: 64rem)").matches) sidebarOpen = false;
	}

	function onWorkspacesLoaded(workspaces: ScenarioWorkspace[]) {
		const stillExists = selectedId && workspaces.some((w) => w._id === selectedId);
		if (!stillExists) {
			const next = workspaces[0]?._id ?? null;
			selectedId = next;
			syncSelectionToUrl(next);
		}
	}

	$effect(() => {
		if (typeof window === "undefined") return;
		const onPop = () => {
			selectedId = readWorkspaceFromUrl();
		};
		window.addEventListener("popstate", onPop);
		return () => window.removeEventListener("popstate", onPop);
	});
</script>

<FindModelsShell {orgId} mode="hub" {activeTeamId} {activeTeamName}>
	<div class="flex items-start gap-2 sm:gap-4 lg:gap-6">
		<FilterPanel label="Workspaces" landmarkLabel="Workspace list" expandedWidth="lg:w-[22rem]" bind:open={sidebarOpen}>
			<WorkspaceListPanel
				{orgId}
				{activeTeamId}
				initialFilter={initialFilter}
				selectable
				embedded
				selectedId={selectedId}
				onselect={selectWorkspace}
				onloaded={onWorkspacesLoaded}
			/>
		</FilterPanel>

		{#if selectedId}
			<div class="min-w-0 flex-1">
				{#key selectedId}
					<WorkspaceDetailPanel {orgId} workspaceId={selectedId} />
				{/key}
			</div>
		{:else}
			<div
				class="card flex min-h-64 min-w-0 flex-1 flex-col items-center justify-center p-8 text-center"
			>
				<p class="text-sm font-medium text-slate-900 dark:text-white mb-1">
					Select a workspace
				</p>
				<p class="text-sm text-slate-600 dark:text-slate-400 max-w-sm">
					Choose a workspace on the left to see recent Quick Compares and benchmarks.
				</p>
			</div>
		{/if}
	</div>
</FindModelsShell>
