<script lang="ts">
	import FindModelsShell from "./FindModelsShell.svelte";
	import WorkspaceListPanel from "./WorkspaceListPanel.svelte";
	import WorkspaceDetailPanel from "./WorkspaceDetailPanel.svelte";
	import { FIND_ROUTES, type ScenarioWorkspace, type WorkspaceListFilter } from "../../lib/find";

	interface Team {
		_id: string;
		name: string;
	}

	interface Props {
		orgId: string;
		activeTeamId: string;
		activeTeamName?: string;
		initialFilter?: WorkspaceListFilter;
		initialWorkspaceId?: string | null;
		canRunEvaluations: boolean;
		teams: Team[];
	}

	let {
		orgId,
		activeTeamId,
		activeTeamName,
		initialFilter = "in_progress",
		initialWorkspaceId = null,
		canRunEvaluations,
		teams,
	}: Props = $props();

	let selectedId = $state<string | null>(initialWorkspaceId);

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
		window.history.replaceState({}, "", url.pathname + url.search);
	}

	function selectWorkspace(id: string) {
		selectedId = id;
		syncSelectionToUrl(id);
	}

	function onWorkspacesLoaded(workspaces: ScenarioWorkspace[]) {
		// Keep selection valid; auto-select the first workspace on wide screens.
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
	<div class="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start">
		<div class="lg:sticky lg:top-20">
			<WorkspaceListPanel
				{orgId}
				{activeTeamId}
				initialFilter={initialFilter}
				selectable
				selectedId={selectedId}
				onselect={selectWorkspace}
				onloaded={onWorkspacesLoaded}
			/>
		</div>

		{#if selectedId}
			{#key selectedId}
				<WorkspaceDetailPanel
					{orgId}
					workspaceId={selectedId}
					{activeTeamId}
					{activeTeamName}
					{teams}
					{canRunEvaluations}
				/>
			{/key}
		{:else}
			<div
				class="card flex min-h-64 flex-col items-center justify-center p-8 text-center"
			>
				<p class="text-sm font-medium text-slate-900 dark:text-white mb-1">
					Select a workspace
				</p>
				<p class="text-sm text-slate-600 dark:text-slate-400 mb-4 max-w-sm">
					Choose a workspace on the left to view its evaluations, runs, results, and
					decision history — or create a new one to get started.
				</p>
				<a href={FIND_ROUTES.new} class="btn btn--primary text-sm">Create workspace</a>
			</div>
		{/if}
	</div>
</FindModelsShell>
