<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import JourneyStepper from "./JourneyStepper.svelte";
	import WorkspaceFlowFrame from "./WorkspaceFlowFrame.svelte";
	import WorkspaceContextHeader from "./WorkspaceContextHeader.svelte";
	import WorkspaceStatusRail from "./WorkspaceStatusRail.svelte";
	import EvaluationWizard from "../evaluations/EvaluationWizard.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import type { ScenarioWorkspace } from "../../lib/find";
	import { fetchWorkspace } from "../../lib/find/workspace-api";

	interface Team {
		_id: string;
		name: string;
	}

	interface Props {
		orgId: string;
		workspaceId: string;
		teams: Team[];
		canCreateDataset?: boolean;
		activeTeamId?: string;
		activeTeamName?: string;
	}

	let { orgId, workspaceId, teams, canCreateDataset = false, activeTeamId, activeTeamName }: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let wizardReady = $state(false);
	let returnToEvaluations = $state(false);

	function syncWizardQueryParams(ws: ScenarioWorkspace) {
		if (typeof window === "undefined") return;
		const params = new URLSearchParams(window.location.search);
		let changed = false;
		if (!params.has("presetId")) {
			params.set("presetId", workspaceId);
			changed = true;
		}
		if (ws.scenarioId && !params.has("scenarioId")) {
			params.set("scenarioId", ws.scenarioId);
			changed = true;
		}
		if (ws.shortlistedModelIds?.length && !params.has("modelIds")) {
			params.set("modelIds", ws.shortlistedModelIds.join(","));
			changed = true;
		}
		if (changed) {
			const qs = params.toString();
			history.replaceState(null, "", `${window.location.pathname}?${qs}`);
		}
		wizardReady = true;
	}

	async function load() {
		loading = true;
		error = null;
		wizardReady = false;
		try {
			const { workspace: ws } = await fetchWorkspace(orgId, workspaceId);
			workspace = ws;
			syncWizardQueryParams(ws);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load workspace";
		} finally {
			loading = false;
		}
	}

	function goToCandidates() {
		if (returnToEvaluations) {
			window.location.href = FIND_ROUTES.hubWorkspace(workspaceId, undefined, "evaluations");
			return;
		}
		window.location.href = FIND_ROUTES.candidates(workspaceId);
	}

	function goToEvaluations() {
		if (workspace?.lastEvaluationId) {
			window.location.href = FIND_ROUTES.evaluationResults(
				workspace.lastEvaluationId,
				workspaceId,
			);
			return;
		}
		window.location.href = FIND_ROUTES.hubWorkspace(workspaceId, undefined, "evaluations");
	}

	$effect(() => {
		if (typeof window !== "undefined") {
			returnToEvaluations = new URLSearchParams(window.location.search).get("returnTo") === "evaluations";
		}
		load();
	});

	function onWorkspaceNameChange(name: string) {
		if (workspace) workspace = { ...workspace, name };
	}
</script>

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspace?.name}
	onWorkspaceNameChange={onWorkspaceNameChange}
>
	<WorkspaceFlowFrame
		{orgId}
		activeTeamId={activeTeamId ?? ""}
		selectedWorkspaceId={workspaceId}
		initialFilter="all"
	>
		<div>
			<JourneyStepper
				currentStep="evaluate"
				{workspaceId}
				lastEvaluationId={workspace?.lastEvaluationId}
			/>

			{#if error}
				<div class="card p-4 mb-4 border-danger/30 bg-danger/5">
					<p class="text-sm text-danger">{error}</p>
					<button type="button" class="btn btn--secondary text-sm mt-3" onclick={load}>Retry</button>
				</div>
			{:else if loading}
				<div class="card p-8 text-center">
					<p class="text-sm text-slate-600 dark:text-slate-400">Loading evaluation…</p>
				</div>
			{:else if workspace}
				<WorkspaceContextHeader
					{workspace}
					compact
					subtitle="Configure dataset and run an evaluation on your shortlisted models."
				/>
				<WorkspaceStatusRail {orgId} {workspace} />
				{#if wizardReady}
					<EvaluationWizard
						{orgId}
						{teams}
						{canCreateDataset}
						initialModelIds={workspace.shortlistedModelIds ?? []}
						initialTeamId={workspace.teamId}
						initialDatasetId={workspace.canonicalDataset?.datasetId}
						initialDatasetVersion={workspace.canonicalDataset?.datasetVersion ?? 0}
						oncomplete={goToEvaluations}
						oncancel={goToCandidates}
						cancelLabel={returnToEvaluations ? "Back to evaluations" : undefined}
					/>
				{/if}
			{/if}
		</div>
	</WorkspaceFlowFrame>
</FindModelsWorkspaceLayout>
