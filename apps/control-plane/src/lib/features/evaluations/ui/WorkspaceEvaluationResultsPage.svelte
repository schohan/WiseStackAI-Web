<script lang="ts">
	import FindModelsWorkspaceLayout from "../../../../components/find/FindModelsWorkspaceLayout.svelte";
	import JourneyStepper from "../../../../components/find/JourneyStepper.svelte";
	import EvaluationResultsDashboard from "./EvaluationResultsDashboard.svelte";
	import { evaluationsHref } from "../../../find";
	import { fetchWorkspace } from "../../../find/workspace-api";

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
