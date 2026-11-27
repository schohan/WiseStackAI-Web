<script lang="ts">
	import { onMount } from "svelte";
	import { listWorkspaces } from "../../lib/find/workspace-api";
	import { loadEvaluationsByWorkspace } from "../../lib/features/evaluations/ui/evaluation-api";
	import {
		formatEvaluationCount,
		type WorkspaceEvaluation,
	} from "../../lib/find";
	import WorkspaceAccordionList from "./WorkspaceAccordionList.svelte";
	import WorkspaceSortControl from "./WorkspaceSortControl.svelte";
	import {
		computeWorkspaceStats,
		readWorkspaceSortMode,
		sortWorkspacesForList,
		workspaceMatchesFilter,
		type WorkspaceListFilter,
		type WorkspaceSortMode,
		type ScenarioWorkspace,
	} from "../../lib/find";

	interface Props {
		orgId: string;
		initialFilter?: WorkspaceListFilter;
		activeTeamId: string;
		/** When true, expanding a workspace previews it in the detail panel. The title still opens the workspace. */
		selectable?: boolean;
		embedded?: boolean;
		/** Currently selected workspace id (controlled, only used when `selectable`). */
		selectedId?: string | null;
		/** Called with a workspace id when a row is selected. */
		onselect?: (workspaceId: string) => void;
		/** Called with the loaded, filtered workspaces after each load/filter change. */
		onloaded?: (workspaces: ScenarioWorkspace[]) => void;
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

	let workspaces = $state<ScenarioWorkspace[]>([]);
	let evaluationsByWorkspace = $state<Record<string, WorkspaceEvaluation[]>>({});
	let loading = $state(true);
	let error = $state<string | null>(null);
	let filter = $state<WorkspaceListFilter>(initialFilter);
	let sortMode = $state<WorkspaceSortMode>("name");

	const workspaceStats = $derived(computeWorkspaceStats(workspaces, evaluationsByWorkspace));

	const filteredWorkspaces = $derived(
		sortWorkspacesForList(
			workspaces.filter((w) => workspaceMatchesFilter(w, filter)),
			sortMode,
		),
	);

	const filterCounts = $derived({
		active: workspaceStats.total,
		archived: workspaceStats.archived,
	});

	$effect(() => {
		filter = initialFilter;
	});

	async function load() {
		loading = true;
		error = null;
		try {
			const [ws, evals] = await Promise.all([
				listWorkspaces(orgId, activeTeamId),
				loadEvaluationsByWorkspace(orgId, activeTeamId),
			]);
			workspaces = ws;
			evaluationsByWorkspace = evals;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load workspaces";
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		load();
	});

	$effect(() => {
		if (!loading) onloaded?.(filteredWorkspaces);
	});

	function selectWorkspace(workspaceId: string) {
		onselect?.(workspaceId);
	}

	onMount(() => {
		sortMode = readWorkspaceSortMode();
		const onSort = (event: Event) => {
			const detail = (event as CustomEvent<WorkspaceSortMode>).detail;
			if (detail === "name" || detail === "recent") sortMode = detail;
		};
		window.addEventListener("ws-workspace-sort", onSort);
		return () => window.removeEventListener("ws-workspace-sort", onSort);
	});

	function setFilter(next: WorkspaceListFilter) {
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

	function filterLabel(key: WorkspaceListFilter, label: string): string {
		const count = filterCounts[key];
		return count > 0 ? `${label} (${count})` : label;
	}
</script>

<div class={embedded ? "" : "card p-5"}>
	{#if !embedded}
		<div class="flex flex-wrap items-center justify-between gap-3 mb-4">
			<div>
				<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Workspaces</h2>
				<p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
					Active projects and archived workspaces for historical reporting.
				</p>
			</div>
		</div>
	{/if}

	<div class="flex flex-wrap items-center justify-between gap-3 mb-4">
		<div class="flex flex-wrap items-center gap-2">
		<div class="flex flex-wrap gap-2" role="tablist" aria-label="Workspace filters">
			<button
				type="button"
				class={filterButtonClass(filter === "active")}
				onclick={() => setFilter("active")}
			>
				{filterLabel("active", "Active")}
			</button>
			{#if workspaceStats.archived > 0 || filter === "archived"}
				<button
					type="button"
					class={filterButtonClass(filter === "archived")}
					onclick={() => setFilter("archived")}
				>
					{filterLabel("archived", "Archived")}
				</button>
			{/if}
		</div>
		<WorkspaceSortControl mode={sortMode} onchange={(mode) => (sortMode = mode)} />
		</div>

		{#if !loading && (workspaceStats.total > 0 || workspaceStats.archived > 0)}
			<p class="text-xs text-slate-500 dark:text-slate-400">
				{workspaceStats.total + workspaceStats.archived} total
				{#if workspaceStats.evaluationCount > 0}
					· {formatEvaluationCount(workspaceStats.evaluationCount)}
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
	{:else if filteredWorkspaces.length === 0}
		<div class="rounded-lg border border-dashed border-slate-200 dark:border-gray-700 p-8 text-center">
			<p class="text-sm font-medium text-slate-900 dark:text-white mb-1">
				{#if filter === "archived"}
					No archived workspaces
				{:else}
					No workspaces yet
				{/if}
			</p>
			<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">
				{#if filter === "archived"}
					Archive a workspace from its settings page when you want to keep historical data without active use.
				{:else}
					Create a workspace for one application scenario, then match models and run evaluations inside it.
				{/if}
			</p>
			{#if filter === "archived" && workspaceStats.total > 0}
				<button type="button" class="btn btn--secondary text-sm" onclick={() => setFilter("active")}>
					View active ({workspaceStats.total})
				</button>
			{/if}
		</div>
	{:else}
		<WorkspaceAccordionList
			{orgId}
			workspaces={filteredWorkspaces}
			previewId={selectable ? selectedId : null}
			onPreview={selectable ? selectWorkspace : undefined}
			variant="rich"
			{evaluationsByWorkspace}
		/>
	{/if}
</div>
