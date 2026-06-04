<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";
	import { listWorkspaces } from "../../lib/find/workspace-api";
	import { loadEvaluationsByWorkspace } from "../../lib/find/evaluation-api";
	import {
		formatWorkspaceCardSummary,
		getWorkspaceProgress,
		getWorkspaceResumeUrl,
		progressStageClass,
		type WorkspaceEvaluation,
	} from "../../lib/find";
	import WorkspaceNameEditor from "./WorkspaceNameEditor.svelte";
	import {
		computeWorkspaceStats,
		workspaceMatchesFilter,
		isArchivedWorkspace,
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
		initialFilter = "in_progress",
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
		workspaces.filter((w) =>
			workspaceMatchesFilter(w, filter, evaluationsByWorkspace[w._id] ?? []),
		),
	);

	const archivedCount = $derived(workspaces.filter(isArchivedWorkspace).length);

	const filterCounts = $derived({
		in_progress: workspaceStats.inProgress,
		all: workspaceStats.total,
		saved: workspaceStats.saved + workspaceStats.monitoring,
		archived: archivedCount,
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
		if (next === "in_progress") {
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
</script>

{#snippet rowBody(workspace: ScenarioWorkspace, progress: ReturnType<typeof getWorkspaceProgress>, isSelected: boolean)}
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
					{formatWorkspaceCardSummary(workspace, evaluationsByWorkspace[workspace._id] ?? [])}
				{/if}
			</span>
		</div>
	</div>
	<div class="flex items-center gap-1.5 shrink-0">
		{#if isArchivedWorkspace(workspace)}
			<span class="badge text-xs bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-300">
				Archived
			</span>
		{/if}
		<span class="badge text-xs {progressStageClass(progress.stage)}">
			{progress.label}
		</span>
	</div>
{/snippet}

<div class="card p-5">
	<div class="flex flex-wrap items-center justify-between gap-3 mb-4">
		<div class="flex flex-wrap gap-2" role="tablist" aria-label="Workspace filters">
			<button
				type="button"
				class={filterButtonClass(filter === "in_progress")}
				onclick={() => setFilter("in_progress")}
			>
				{filterLabel("in_progress", "In progress")}
			</button>
			<button type="button" class={filterButtonClass(filter === "all")} onclick={() => setFilter("all")}>
				{filterLabel("all", "All")}
			</button>
			<button type="button" class={filterButtonClass(filter === "saved")} onclick={() => setFilter("saved")}>
				{filterLabel("saved", "Saved & monitoring")}
			</button>
			{#if archivedCount > 0 || filter === "archived"}
				<button
					type="button"
					class={filterButtonClass(filter === "archived")}
					onclick={() => setFilter("archived")}
				>
					{filterLabel("archived", "Archived")}
				</button>
			{/if}
		</div>

		{#if !loading && workspaceStats.total > 0}
			<p class="text-xs text-slate-500 dark:text-slate-400">
				{workspaceStats.total} workspace{workspaceStats.total === 1 ? "" : "s"}
				{#if workspaceStats.inProgress > 0}
					· {workspaceStats.inProgress} in progress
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
				{#if filter === "in_progress"}
					Nothing in progress
				{:else if filter === "saved"}
					No saved models yet
				{:else if filter === "archived"}
					No archived workspaces
				{:else}
					No workspaces yet
				{/if}
			</p>
			<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">
				{#if filter === "in_progress"}
					{#if workspaceStats.total > 0}
						You have {workspaceStats.total} other workspace{workspaceStats.total === 1 ? "" : "s"}.
					{:else}
						Choose a use case to create your first workspace.
					{/if}
				{:else if filter === "saved"}
					Complete an evaluation and promote a winner to production.
				{:else if filter === "archived"}
					Archived workspaces are hidden from the active views. Archive one from its settings page.
				{:else}
					Create a workspace to select models, run evaluations, and save your production choice.
				{/if}
			</p>
			<div class="flex flex-wrap items-center justify-center gap-2">
				{#if filter === "in_progress" && workspaceStats.total > 0}
					<button type="button" class="btn btn--secondary text-sm" onclick={() => setFilter("all")}>
						View all ({workspaceStats.total})
					</button>
				{/if}
				<a href={FIND_ROUTES.new} class="btn btn--primary text-sm">Create workspace</a>
			</div>
		</div>
	{:else}
		<ul class="divide-y divide-slate-100 dark:divide-gray-800 -mx-1">
			{#each filteredWorkspaces as workspace (workspace._id)}
				{@const evs = evaluationsByWorkspace[workspace._id] ?? []}
				{@const progress = getWorkspaceProgress(workspace, evs)}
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
									{@render rowBody(workspace, progress, isSelected)}
								</button>
							{:else}
								<a
									href={getWorkspaceResumeUrl(workspace, evs)}
									class="flex flex-1 items-center justify-between gap-3 rounded-lg px-3 py-3 hover:bg-slate-50 dark:hover:bg-gray-800/50 transition-colors min-w-0"
								>
									{@render rowBody(workspace, progress, false)}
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
