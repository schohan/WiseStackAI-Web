<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import WorkspaceSubNav from "./WorkspaceSubNav.svelte";
	import ScenarioPicker from "./ScenarioPicker.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import { createDraftEvaluation } from "../../lib/find/evaluation-api";
	import type { EvaluationScenarioSummary } from "../../lib/find";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId: string;
		activeTeamName?: string;
		initialScenarioId?: string;
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		initialScenarioId,
	}: Props = $props();

	let workspaceName = $state("");
	let submitting = $state(false);
	let error = $state<string | null>(null);

	async function loadWorkspace() {
		try {
			const { workspace } = await fetchWorkspace(orgId, workspaceId);
			workspaceName = workspace.name;
		} catch {
			workspaceName = "Workspace";
		}
	}

	async function onScenarioSelected(
		scenario: EvaluationScenarioSummary,
		evaluationName: string,
	) {
		const name = evaluationName.trim();
		if (!name) {
			error = "Enter an evaluation title before continuing.";
			return;
		}

		submitting = true;
		error = null;
		try {
			const evaluation = await createDraftEvaluation(orgId, {
				presetId: workspaceId,
				teamId: activeTeamId,
				name,
				scenarioId: scenario.id,
				scenarioCategory: scenario.category,
				description: scenario.description,
			});
			window.location.href = FIND_ROUTES.workspaceEvaluationCandidates(
				workspaceId,
				evaluation._id,
			);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to create evaluation";
			submitting = false;
		}
	}

	$effect(() => {
		void loadWorkspace();
	});
</script>

<FindModelsWorkspaceLayout
	{orgId}
	workspaceId={workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspaceName}
>
	<WorkspaceSubNav {workspaceId} activeTab="evaluations" />

	<div class="mb-6">
		<h1 class="text-xl font-semibold text-slate-900 dark:text-white">New evaluation</h1>
		<p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
			Pick a catalog scenario for this workspace, then select models to compare.
		</p>
	</div>

	{#if error}
		<div
			class="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 mb-5"
			role="alert"
		>
			<p class="text-sm text-danger">{error}</p>
		</div>
	{/if}

	{#if submitting}
		<div
			class="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 px-6 py-16 text-center"
			aria-busy="true"
		>
			<div
				class="mx-auto mb-4 h-10 w-10 rounded-full border-2 border-primary border-t-transparent animate-spin"
				aria-hidden="true"
			></div>
			<p class="text-sm font-medium text-slate-900 dark:text-white">Creating evaluation…</p>
		</div>
	{:else}
		<ScenarioPicker
			{orgId}
			{initialScenarioId}
			nameFieldLabel="Evaluation title"
			nameFieldPlaceholder="e.g. Chat model comparison"
			continueButtonLabel="Continue to model selection"
			continueHelpText="Next you'll shortlist models, then attach a dataset and run."
			onselect={onScenarioSelected}
		/>
	{/if}
</FindModelsWorkspaceLayout>
