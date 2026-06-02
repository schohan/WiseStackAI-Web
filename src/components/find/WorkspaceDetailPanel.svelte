<script lang="ts">
	import WorkspaceContextHeader from "./WorkspaceContextHeader.svelte";
	import WorkspaceNameEditor from "./WorkspaceNameEditor.svelte";
	import WorkspaceStatusRail from "./WorkspaceStatusRail.svelte";
	import EvaluationManager from "../evaluations/EvaluationManager.svelte";
	import DecisionHistory from "../decisions/DecisionHistory.svelte";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import {
		FIND_ROUTES,
		getWorkspaceProgress,
		getWorkspaceResumeUrl,
		progressStageClass,
		type ScenarioWorkspace,
	} from "../../lib/find";

	type PanelTab = "overview" | "evaluations" | "decisions";

	interface Team {
		_id: string;
		name: string;
	}

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		teams: Team[];
		canRunEvaluations: boolean;
		/** Tab to open first; resets when the selected workspace changes. */
		initialTab?: PanelTab;
		ontabchange?: (tab: PanelTab) => void;
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		teams,
		canRunEvaluations,
		initialTab = "overview",
		ontabchange,
	}: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let tab = $state<PanelTab>(initialTab);

	const progress = $derived(workspace ? getWorkspaceProgress(workspace) : null);
	const resumeUrl = $derived(workspace ? getWorkspaceResumeUrl(workspace) : null);

	const panelTabs: { id: PanelTab; label: string }[] = [
		{ id: "overview", label: "Overview" },
		{ id: "evaluations", label: "Evaluations" },
		{ id: "decisions", label: "Decisions" },
	];

	async function load() {
		loading = true;
		error = null;
		try {
			const { workspace: ws } = await fetchWorkspace(orgId, workspaceId);
			workspace = ws;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load workspace";
			workspace = null;
		} finally {
			loading = false;
		}
	}

	// Reload only when the selected workspace changes; tab changes are URL state only.
	$effect(() => {
		void workspaceId;
		void load();
	});

	$effect(() => {
		tab = initialTab;
	});

	function tabClass(active: boolean): string {
		return `px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${
			active
				? "border-brand-600 text-brand-700 dark:text-brand-300"
				: "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
		}`;
	}

	function selectTab(nextTab: PanelTab) {
		tab = nextTab;
		ontabchange?.(nextTab);
	}
</script>

<div class="card p-5">
	{#if loading}
		<div class="space-y-3">
			<div class="h-6 w-1/3 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
			<div class="h-20 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
		</div>
	{:else if error}
		<p class="text-sm text-danger mb-3">{error}</p>
		<button type="button" class="btn btn--secondary text-sm" onclick={load}>Retry</button>
	{:else if workspace}
		<div class="flex flex-wrap items-start justify-between gap-3 mb-4">
			<div class="min-w-0 flex-1">
				<WorkspaceNameEditor
					{orgId}
					workspaceId={workspace._id}
					name={workspace.name}
					variant="inline"
					onsaved={(name) => {
						workspace = workspace ? { ...workspace, name } : workspace;
					}}
				/>
				{#if progress}
					<span class="badge text-xs mt-1 {progressStageClass(progress.stage)}">
						{progress.label}
					</span>
				{/if}
			</div>
			<div class="flex items-center gap-2 shrink-0">
				{#if resumeUrl && progress && progress.stage !== "saved" && progress.stage !== "monitoring"}
					<a href={resumeUrl} class="btn btn--primary text-sm">Resume: {progress.label}</a>
				{/if}
				<a href={FIND_ROUTES.workspace(workspace._id)} class="btn btn--secondary text-sm">
					Open workspace
				</a>
			</div>
		</div>

		<nav
			class="mb-6 flex flex-wrap gap-1 border-b border-slate-200 dark:border-gray-700"
			aria-label="Workspace sections"
		>
			{#each panelTabs as t (t.id)}
				<button
					type="button"
					class={tabClass(tab === t.id)}
					aria-current={tab === t.id ? "page" : undefined}
					onclick={() => selectTab(t.id)}
				>
					{t.label}
				</button>
			{/each}
		</nav>

		{#if tab === "overview"}
			<WorkspaceContextHeader {workspace} compact />
			<WorkspaceStatusRail {orgId} {workspace} />
		{:else if tab === "evaluations"}
			<EvaluationManager
				{orgId}
				canRun={canRunEvaluations}
				{teams}
				{activeTeamId}
				{activeTeamName}
				workspaceFilterId={workspace._id}
				embedded
			/>
		{:else if tab === "decisions"}
			<DecisionHistory
				{orgId}
				{teams}
				{activeTeamId}
				{activeTeamName}
				workspaceFilterId={workspace._id}
				embedded
			/>
		{/if}
	{/if}
</div>
