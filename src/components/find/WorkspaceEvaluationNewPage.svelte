<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import WorkspaceSubNav from "./WorkspaceSubNav.svelte";
	import EvaluationCreationWizard from "./EvaluationCreationWizard.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { fetchWorkspace } from "../../lib/find/workspace-api";

	interface Team {
		_id: string;
		name: string;
	}

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId: string;
		activeTeamName?: string;
		teams: Team[];
		canCreateDataset?: boolean;
		initialScenarioId?: string;
		initialEvaluationId?: string;
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		teams,
		canCreateDataset = false,
		initialScenarioId,
		initialEvaluationId,
	}: Props = $props();

	let workspaceName = $state("");
	let resumeEvaluationId = $state<string | undefined>(initialEvaluationId);

	async function loadWorkspace() {
		try {
			const { workspace } = await fetchWorkspace(orgId, workspaceId);
			workspaceName = workspace.name;
		} catch {
			workspaceName = "Workspace";
		}
	}

	$effect(() => {
		void loadWorkspace();
	});

	$effect(() => {
		if (typeof window === "undefined") return;
		const params = new URLSearchParams(window.location.search);
		resumeEvaluationId = params.get("evaluationId") ?? initialEvaluationId;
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

	<div class="mb-2 flex flex-wrap items-center justify-between gap-3">
		<div>
			<h1 class="text-xl font-semibold text-slate-900 dark:text-white">New evaluation</h1>
			<p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
				Follow each step: define your evaluation, pick a scenario, shortlist models, attach a
				dataset, run, save your production model, then track drift runs.
			</p>
		</div>
		<a
			href={FIND_ROUTES.workspaceEvaluations(workspaceId)}
			class="btn btn--ghost btn--sm text-xs shrink-0"
		>
			All evaluations
		</a>
	</div>

	<EvaluationCreationWizard
		{orgId}
		{workspaceId}
		{activeTeamId}
		{teams}
		{canCreateDataset}
		{initialScenarioId}
		initialEvaluationId={resumeEvaluationId}
	/>
</FindModelsWorkspaceLayout>
