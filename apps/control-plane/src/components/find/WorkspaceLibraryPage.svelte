<script lang="ts">
	import WorkspaceWorkList from "./WorkspaceWorkList.svelte";
	import WorkspaceWorkNav from "./WorkspaceWorkNav.svelte";
	import { isArchivedWorkspace } from "../../lib/find/workspace-stats";
	import { startEvaluationHref } from "../../lib/find";
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import WorkspaceTabPanel from "./WorkspaceTabPanel.svelte";
	import EvaluationDefinitionList from "../../lib/features/evaluations/ui/EvaluationDefinitionList.svelte";
	import { listWorkspaceEvaluations } from "../../lib/features/evaluations/ui/evaluation-api";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import type { ScenarioWorkspace, WorkspaceEvaluation } from "../../lib/find";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		showMatcher: boolean;
		canRunEvaluations: boolean;
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		showMatcher,
		canRunEvaluations,
	}: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let evaluations = $state<WorkspaceEvaluation[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	const views = [
		{ id: "active", label: "Open" },
		{ id: "attention", label: "Needs attention" },
		{ id: "archived", label: "Archived" },
	] as const;
	type View = typeof views[number]["id"];
	const requestedView = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("view") : null;
	let view = $state<View>(requestedView === "archived" || requestedView === "attention" ? requestedView : "active");
	let loadSeq = 0;
	const archivedView = $derived(view === "archived");
	const visibleEvaluations = $derived(view === "attention" ? evaluations.filter((evaluation) => {
		const latestStatus = evaluation.runs?.[0]?.status;
		return evaluation.status === "draft" || latestStatus === "failed" ||
			(!evaluation.championSelection && latestStatus === "completed");
	}) : evaluations);
	const canCreate = $derived(
		!loading && !error && workspace && !isArchivedWorkspace(workspace) &&
		canRunEvaluations && !archivedView,
	);

	async function load(archived: boolean, quiet = false) {
		const seq = ++loadSeq;
		if (!quiet) loading = true;
		error = null;
		try {
			const [{ workspace: ws }, evals] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				listWorkspaceEvaluations(orgId, workspaceId, { archived }),
			]);
			if (seq !== loadSeq) return;
			workspace = ws;
			evaluations = evals;
		} catch (err) {
			if (seq !== loadSeq) return;
			error = err instanceof Error ? err.message : "Failed to load workspace";
		} finally {
			if (seq === loadSeq) loading = false;
		}
	}

	function setView(next: View) {
		view = next;
		const url = new URL(window.location.href);
		if (next !== "active") url.searchParams.set("view", next);
		else url.searchParams.delete("view");
		window.history.replaceState({}, "", url);
	}

	$effect(() => {
		orgId;
		workspaceId;
		void load(archivedView);
	});

	function onWorkspaceNameChange(name: string) {
		if (workspace) workspace = { ...workspace, name };
	}
</script>

{#snippet createAction()}
	{#if canCreate}
		<a href={startEvaluationHref(workspaceId)} class="btn btn--primary text-sm">New evaluation</a>
	{/if}
{/snippet}

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspace?.name}
	workspaceDescription={workspace?.description}
	chrome="overview"
	onWorkspaceNameChange={onWorkspaceNameChange}
>
	<WorkspaceWorkNav {workspaceId} current="evaluations" showEvaluations={true} {showMatcher} actions={createAction} />
	<WorkspaceTabPanel>
		<WorkspaceWorkList
			title="Evaluations"

			{loading}
			{error}
			onRetry={() => load(view === "archived")}
			empty={visibleEvaluations.length === 0}
			emptyTitle={archivedView ? "No archived evaluations" : view === "attention" ? "Nothing needs attention" : "No evaluations yet"}
			emptyDescription={view === "active" ? "Compare models on a labeled dataset." : undefined}
		>
			{#snippet filters()}
				<div class="flex flex-wrap gap-2" role="group" aria-label="Evaluations list">
					{#each views as option (option.id)}
						<button type="button" class="rounded-full px-3 py-1.5 text-xs font-medium {view === option.id ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 text-slate-700 dark:bg-gray-800 dark:text-slate-200'}"
							aria-pressed={view === option.id} onclick={() => setView(option.id)}>{option.label}</button>
					{/each}
				</div>
			{/snippet}
			{#snippet emptyAction()}
				{#if canCreate}<a href={startEvaluationHref(workspaceId)} class="btn btn--secondary text-sm">New evaluation</a>{/if}
			{/snippet}
			<EvaluationDefinitionList
				{orgId}
				{workspaceId}
				evaluations={visibleEvaluations}
				canRun={canRunEvaluations}
				view={archivedView ? "archived" : "active"}
				onChanged={() => load(view === "archived", true)}
			/>
		</WorkspaceWorkList>
	</WorkspaceTabPanel>
</FindModelsWorkspaceLayout>
