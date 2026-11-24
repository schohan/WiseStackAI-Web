<script lang="ts">
	import WorkspaceWorkList from "./WorkspaceWorkList.svelte";
	import WorkspaceWorkNav from "./WorkspaceWorkNav.svelte";
	import { isArchivedWorkspace } from "../../lib/find/workspace-stats";
	import { startEvaluationHref } from "../../lib/find";
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import WorkspaceTabPanel from "./WorkspaceTabPanel.svelte";
	import EvaluationDefinitionList from "./EvaluationDefinitionList.svelte";
	import { listWorkspaceEvaluations } from "../../lib/find/evaluation-api";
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
	let view = $state<"active" | "archived">(
		typeof window !== "undefined" &&
			new URLSearchParams(window.location.search).get("view") === "archived"
			? "archived"
			: "active",
	);
	let loadSeq = 0;
	const canCreate = $derived(
		!loading && !error && workspace && !isArchivedWorkspace(workspace) &&
		canRunEvaluations && view === "active",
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

	function setView(next: "active" | "archived") {
		view = next;
		const url = new URL(window.location.href);
		if (next === "archived") url.searchParams.set("view", "archived");
		else url.searchParams.delete("view");
		window.history.replaceState({}, "", url);
	}

	$effect(() => {
		orgId;
		workspaceId;
		const archived = view === "archived";
		void load(archived);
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
			{view}
			onViewChange={setView}
			{loading}
			{error}
			onRetry={() => load(view === "archived")}
			empty={evaluations.length === 0}
			emptyTitle={view === "archived" ? "No archived evaluations" : "No evaluations yet"}
			emptyDescription={view === "active" ? "Compare models on a labeled dataset." : undefined}
		>
			{#snippet emptyAction()}
				{#if canCreate}<a href={startEvaluationHref(workspaceId)} class="btn btn--secondary text-sm">New evaluation</a>{/if}
			{/snippet}
			<EvaluationDefinitionList
				{orgId}
				{workspaceId}
				{evaluations}
				canRun={canRunEvaluations}
				{view}
				onChanged={() => load(view === "archived", true)}
			/>
		</WorkspaceWorkList>
	</WorkspaceTabPanel>
</FindModelsWorkspaceLayout>
