<script lang="ts">
	import ExampleDrawer from "../../../../components/examples/ExampleDrawer.svelte";
	import FindModelsWorkspaceLayout from "../../../../components/find/FindModelsWorkspaceLayout.svelte";
	import EvaluationCreationWizard from "./EvaluationCreationWizard.svelte";
	import { FIND_ROUTES } from "../../../find";
	import { fetchWorkspace } from "../../../find/workspace-api";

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
		canRunEvaluations?: boolean;
		initialEvaluationId?: string;
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		teams,
		canCreateDataset = false,
		canRunEvaluations = false,
		initialEvaluationId,
	}: Props = $props();

	let examplesOpen = $state(false);

	let workspaceName = $state("");
	let resumeEvaluationId = $state<string | undefined>(initialEvaluationId);
	let evaluationName = $state("");

	const pageTitle = $derived(evaluationName.trim() || "New evaluation");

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
	breadcrumbLabel={pageTitle}
>
	<a
		href={FIND_ROUTES.workspaceEvaluations(workspaceId)}
		class="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white mb-4"
	>
		<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
		</svg>
		Back to all evaluations
	</a>

	<div class="mb-2 flex flex-wrap items-start justify-between gap-3">
		<div>
			<h1 class="text-xl font-semibold text-slate-900 dark:text-white">{pageTitle}</h1>
			<p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
				Name the evaluation, shortlist models, and attach a dataset. Select an unlocked step to jump
				straight to it.
			</p>
		</div>
		<button type="button" class="btn text-sm shrink-0" onclick={() => (examplesOpen = true)}>
			Examples
		</button>
	</div>
	<ExampleDrawer
		kind="evaluation"
		{orgId}
		{workspaceId}
		teamId={activeTeamId}
		canRun={canRunEvaluations}
		open={examplesOpen}
		onclose={() => (examplesOpen = false)}
	/>

	<EvaluationCreationWizard
		{orgId}
		{workspaceId}
		{activeTeamId}
		{teams}
		{canCreateDataset}
		initialEvaluationId={resumeEvaluationId}
		bind:evaluationName
	/>
</FindModelsWorkspaceLayout>
