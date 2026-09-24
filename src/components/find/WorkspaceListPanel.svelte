<script lang="ts">
	import { listWorkspaces } from "../../lib/find/workspace-api";
	import { loadEvaluationsByWorkspace } from "../../lib/find/evaluation-api";
	import {
		formatEvaluationCount,
		type WorkspaceEvaluation,
	} from "../../lib/find";
	import WorkspaceNameEditor from "./WorkspaceNameEditor.svelte";
	import {
		computeWorkspaceStats,
		isArchivedWorkspace,
		sortWorkspacesForList,
		workspaceHasDriftMonitoring,
		workspaceMatchesFilter,
		type WorkspaceListFilter,
		type ScenarioWorkspace,
	} from "../../lib/find";

	interface Props {
		orgId: string;
		initialFilter?: WorkspaceListFilter;
		activeTeamId: string;
		/** When true, rows select (callback) instead of navigating to the resume URL. */
		selectable?: boolean;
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
		selectedId = null,
		onselect,
		onloaded,
	}: Props = $props();

	let workspaces = $state<ScenarioWorkspace[]>([]);
	let evaluationsByWorkspace = $state<Record<string, WorkspaceEvaluation[]>>({});
	let loading = $state(true);
	let error = $state<string | null>(null);
	let filter = $state<WorkspaceListFilter>(initialFilter);
	let renamingWorkspaceId = $state<string | null>(null);

	const workspaceStats = $derived(computeWorkspaceStats(workspaces, evaluationsByWorkspace));

	const filteredWorkspaces = $derived(
		sortWorkspacesForList(
			workspaces.filter((w) => workspaceMatchesFilter(w, filter)),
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

	function onWorkspaceSaved(updatedWorkspace: ScenarioWorkspace) {
		workspaces = workspaces.map((workspace) =>
			workspace._id === updatedWorkspace._id ? updatedWorkspace : workspace,
		);
		renamingWorkspaceId = null;
	}

	function timeAgo(iso: string): string {
		const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
		if (seconds < 60) return "just now";
		const minutes = Math.floor(seconds / 60);
		if (minutes < 60) return `${minutes}m ago`;
		const hours = Math.floor(minutes / 60);
		if (hours < 24) return `${hours}h ago`;
		const days = Math.floor(hours / 24);
		return `${days}d ago`;
	}
</script>

{#snippet rowBody(workspace: ScenarioWorkspace, evaluationCount: number, isSelected: boolean)}
	{@const evs = evaluationsByWorkspace[workspace._id] ?? []}
	{@const driftMonitored = workspaceHasDriftMonitoring(evs)}
	<div class="min-w-0 flex items-start gap-3">
		<span
			class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300"
			aria-hidden="true"
		>
			<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24">
				<path
					stroke-linecap="round"
					stroke-linejoin="round"
					d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.091-3.091L2.25 12l2.846-.813a4.5 4.5 0 003.091-3.091L9 5.25l.813 2.846a4.5 4.5 0 003.091 3.091L15.75 12l-2.846.813a4.5 4.5 0 00-3.091 3.091z"
				/>
			</svg>
		</span>
		<div class="min-w-0">
			<span
				class="text-sm font-medium truncate block
					{isSelected
						? 'text-brand-700 dark:text-brand-300'
						: 'text-slate-900 dark:text-white group-hover:text-brand-700 dark:group-hover:text-brand-300'}"
			>
				{workspace.name}
			</span>
			<span class="text-xs text-slate-500 dark:text-slate-400 truncate block">
				{#if workspace.description}
					{workspace.description}
				{:else}
					{formatEvaluationCount(evaluationCount)}
					{#if driftMonitored}
						<span class="text-slate-400 dark:text-slate-500"> · Drift monitored</span>
					{/if}
				{/if}
			</span>
		</div>
	</div>
	<div class="flex flex-col items-end gap-1 shrink-0">
		{#if isArchivedWorkspace(workspace)}
			<span class="badge text-xs bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-300">
				Archived
			</span>
		{:else}
			<span class="badge badge--success text-xs">Active</span>
		{/if}
		<span class="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
			{timeAgo(workspace.updatedAt)}
		</span>
	</div>
{/snippet}

<div class="card p-5">
	<div class="flex flex-wrap items-center justify-between gap-3 mb-4">
		<div>
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Workspaces</h2>
			<p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
				Active projects and archived workspaces for historical reporting.
			</p>
		</div>
	</div>

	<div class="flex flex-wrap items-center justify-between gap-3 mb-4">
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
		<ul class="divide-y divide-slate-100 dark:divide-gray-800 -mx-1">
			{#each filteredWorkspaces as workspace (workspace._id)}
				{@const evs = evaluationsByWorkspace[workspace._id] ?? []}
				{@const evaluationCount = evs.length}
				<li class="group">
					{#if renamingWorkspaceId === workspace._id}
						<div class="rounded-lg px-3 py-3 bg-slate-50 dark:bg-gray-800/40">
							<WorkspaceNameEditor
								{orgId}
								workspaceId={workspace._id}
								name={workspace.name}
								description={workspace.description ?? ""}
								allowDescription
								variant="inline"
								initialEditing
								onsaved={onWorkspaceSaved}
								oncancel={() => {
									renamingWorkspaceId = null;
								}}
							/>
						</div>
					{:else}
						{@const isSelected = selectable && selectedId === workspace._id}
						<div class="flex items-center gap-1">
							{#if selectable}
								<button
									type="button"
									onclick={() => selectWorkspace(workspace._id)}
									aria-current={isSelected ? "true" : undefined}
									class="flex flex-1 items-center justify-between gap-3 rounded-lg px-3 py-3 text-left transition-colors min-w-0
										{isSelected
											? 'bg-brand-50 dark:bg-brand-950/40 ring-1 ring-brand-200 dark:ring-brand-900'
											: 'hover:bg-slate-50 dark:hover:bg-gray-800/50'}"
								>
									{@render rowBody(workspace, evaluationCount, isSelected)}
								</button>
							{:else}
								<a
									href={`/app/workspaces?workspace=${workspace._id}${filter === "archived" ? "&filter=archived" : ""}`}
									class="flex flex-1 items-center justify-between gap-3 rounded-lg px-3 py-3 hover:bg-slate-50 dark:hover:bg-gray-800/50 transition-colors min-w-0"
								>
									{@render rowBody(workspace, evaluationCount, false)}
								</a>
							{/if}
							<button
								type="button"
								class="inline-flex items-center justify-center rounded-md p-1.5 text-slate-400 opacity-0 group-hover:opacity-100 hover:text-slate-600 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-gray-800 shrink-0 transition-opacity"
								aria-label="Rename workspace"
								onclick={() => {
									renamingWorkspaceId = workspace._id;
								}}
							>
								<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z"
									/>
								</svg>
							</button>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</div>
