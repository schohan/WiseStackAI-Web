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
		initialEvaluationId?: string;
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		teams,
		canCreateDataset = false,
		initialEvaluationId,
	}: Props = $props();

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
	<WorkspaceSubNav {orgId} {workspaceId} activeTab="evaluations" />

	<a
		href={FIND_ROUTES.workspaceEvaluations(workspaceId)}
		class="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white mb-4"
	>
		<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
		</svg>
		Back to all evaluations
	</a>

	<div class="mb-2">
		<h1 class="text-xl font-semibold text-slate-900 dark:text-white">{pageTitle}</h1>
		<p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
			Follow each step: define your evaluation, shortlist models, attach a dataset, choose
			metrics, run, save your production model, then track drift runs.
		</p>
	</div>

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
