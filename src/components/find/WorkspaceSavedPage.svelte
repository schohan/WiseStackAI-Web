<script lang="ts">
	import JourneyStepper from "./JourneyStepper.svelte";
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import WorkspaceContextHeader from "./WorkspaceContextHeader.svelte";
	import WorkspaceStatusRail from "./WorkspaceStatusRail.svelte";
	import DriftWatchPanel from "./DriftWatchPanel.svelte";
	import { FIND_ROUTES, decisionsHref, evaluationsHref } from "../../lib/find";
	import type { ScenarioWorkspace } from "../../lib/find";
	import { fetchWorkspace } from "../../lib/find/workspace-api";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
	}

	let { orgId, workspaceId, activeTeamId, activeTeamName }: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);

	const hasSavedModel = $derived(Boolean(workspace?.validatedSelection));

	async function load() {
		loading = true;
		error = null;
		try {
			const { workspace: ws } = await fetchWorkspace(orgId, workspaceId);
			workspace = ws;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load workspace";
		} finally {
			loading = false;
		}
	}

	function onDriftUpdated(watch: ScenarioWorkspace["driftWatch"]) {
		if (workspace) workspace = { ...workspace, driftWatch: watch };
	}

	function onWorkspaceNameChange(name: string) {
		if (workspace) workspace = { ...workspace, name };
	}

	$effect(() => {
		load();
	});
</script>

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspace?.name}
	onWorkspaceNameChange={onWorkspaceNameChange}
>
	<JourneyStepper
		currentStep="saved"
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
			<p class="text-sm text-slate-600 dark:text-slate-400">Loading workspace…</p>
		</div>
	{:else if workspace}
		<!-- <WorkspaceContextHeader
			{workspace}
			compact
			subtitle="Your production model choice and optional drift monitoring for this scenario."
		/> -->
		<WorkspaceStatusRail {orgId} {workspace} />

		{#if hasSavedModel && workspace.validatedSelection}
			<div class="card p-5 mb-4">
				<h2 class="text-base font-semibold text-slate-900 dark:text-white mb-3">Saved production model</h2>
				<dl class="grid gap-3 sm:grid-cols-2 text-sm">
					<div>
						<dt class="text-slate-500 dark:text-slate-400">Tier</dt>
						<dd class="font-medium text-slate-900 dark:text-white capitalize">
							{workspace.validatedSelection.tier}
						</dd>
					</div>
					<div>
						<dt class="text-slate-500 dark:text-slate-400">Model ID</dt>
						<dd class="font-mono text-xs text-slate-900 dark:text-white break-all">
							{workspace.validatedSelection.modelId}
						</dd>
					</div>
					<div>
						<dt class="text-slate-500 dark:text-slate-400">Accepted</dt>
						<dd class="font-medium text-slate-900 dark:text-white">
							{new Date(workspace.validatedSelection.acceptedAt).toLocaleString()}
						</dd>
					</div>
					<div>
						<dt class="text-slate-500 dark:text-slate-400">Evaluation</dt>
						<dd>
							<a
								href={FIND_ROUTES.evaluationResults(
									workspace.validatedSelection.evaluationId,
									workspaceId,
								)}
								class="text-primary hover:underline font-medium"
							>
								View evaluation results
							</a>
						</dd>
					</div>
				</dl>
				<div class="flex flex-wrap gap-2 mt-4">
					<a href={decisionsHref(workspaceId)} class="btn btn--secondary text-sm">Decision history</a>
					<a href={evaluationsHref(workspaceId)} class="btn btn--ghost text-sm">All evaluations</a>
				</div>
			</div>

			<DriftWatchPanel
				{orgId}
				{workspaceId}
				hasSavedModel={true}
				driftWatch={workspace.driftWatch}
				onupdated={onDriftUpdated}
			/>
		{:else}
			<div class="card p-6 text-center">
				<h2 class="text-base font-medium text-slate-900 dark:text-white mb-2">No saved model yet</h2>
				<p class="text-sm text-slate-600 dark:text-slate-400 mb-4 max-w-md mx-auto">
					Run an evaluation and pick a tier on the results page to save your production choice for this
					workspace.
				</p>
				<div class="flex flex-wrap justify-center gap-2">
					{#if workspace.lastEvaluationId}
						<a
							href={FIND_ROUTES.evaluationResults(workspace.lastEvaluationId, workspaceId)}
							class="btn btn--primary text-sm"
						>
							View latest results
						</a>
					{:else if workspace.shortlistedModelIds?.length}
						<a href={FIND_ROUTES.evaluate(workspaceId)} class="btn btn--primary text-sm">
							Evaluate candidates
						</a>
					{:else}
						<a href={FIND_ROUTES.candidates(workspaceId)} class="btn btn--primary text-sm">
							Select models
						</a>
					{/if}
				</div>
			</div>
		{/if}
	{/if}
</FindModelsWorkspaceLayout>
