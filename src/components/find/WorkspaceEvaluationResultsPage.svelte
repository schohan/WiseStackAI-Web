<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import JourneyStepper from "./JourneyStepper.svelte";
	import EvaluationResultsDashboard from "../evaluations/EvaluationResultsDashboard.svelte";
	import { evaluationsHref } from "../../lib/find";
	import { fetchWorkspace } from "../../lib/find/workspace-api";

	interface Props {
		orgId: string;
		workspaceId: string;
		evaluationId: string;
		activeTeamId?: string;
		activeTeamName?: string;
	}

	let { orgId, workspaceId, evaluationId, activeTeamId, activeTeamName }: Props = $props();

	let workspaceName = $state<string | undefined>(undefined);

	async function loadWorkspaceName() {
		try {
			const { workspace } = await fetchWorkspace(orgId, workspaceId);
			workspaceName = workspace.name;
		} catch {
			workspaceName = undefined;
		}
	}

	function goBack() {
		window.location.href = evaluationsHref(workspaceId);
	}

	$effect(() => {
		void loadWorkspaceName();
	});

	function onWorkspaceNameChange(name: string) {
		workspaceName = name;
	}
</script>

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	{workspaceName}
	onWorkspaceNameChange={onWorkspaceNameChange}
>
	<JourneyStepper currentStep="results" {workspaceId} lastEvaluationId={evaluationId} />
	<EvaluationResultsDashboard
		{orgId}
		{evaluationId}
		{workspaceId}
		{activeTeamId}
		onback={goBack}
	/>
</FindModelsWorkspaceLayout>
