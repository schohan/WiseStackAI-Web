<script lang="ts">
	import CopyEvaluationButton from "./CopyEvaluationButton.svelte";
	import FindModelsWorkspaceLayout from "../../../../components/find/FindModelsWorkspaceLayout.svelte";
	import EvaluationResultsDashboard from "./EvaluationResultsDashboard.svelte";
	import { evaluationsHref, FIND_ROUTES } from "../../../find";
	import { fetchEvaluationDefinition } from "./evaluation-api";
	import { fetchWorkspace } from "../../../find/workspace-api";

	interface Props {
		orgId: string;
		workspaceId: string;
		definitionId: string;
		runId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		planningEnabled: boolean;
		canRun: boolean;
	}

	let {
		orgId,
		workspaceId,
		definitionId,
		runId,
		activeTeamId,
		activeTeamName,
		planningEnabled,
		canRun,
	}: Props = $props();

	let workspaceName = $state<string | undefined>(undefined);
	let definitionName = $state<string>("Evaluation");

	const breadcrumbTrail = $derived([
		{ label: "Evaluations", href: evaluationsHref(workspaceId) },
		{
			label: definitionName,
			href: FIND_ROUTES.workspaceEvaluationDetail(workspaceId, definitionId),
		},
		{ label: "Run results" },
	]);

	function goBack() {
		window.location.href = FIND_ROUTES.workspaceEvaluationDetail(workspaceId, definitionId);
	}

	$effect(() => {
		void fetchWorkspace(orgId, workspaceId)
			.then(({ workspace }) => {
				workspaceName = workspace.name;
			})
			.catch(() => {
				workspaceName = undefined;
			});
	});

	$effect(() => {
		void fetchEvaluationDefinition(orgId, definitionId)
			.then((def) => {
				definitionName = def.name;
			})
			.catch(() => {
				definitionName = "Evaluation";
			});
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
	{breadcrumbTrail}
	hidePageHeader
	onWorkspaceNameChange={onWorkspaceNameChange}
>
	<EvaluationResultsDashboard
		{orgId}
		evaluationId={runId}
		{workspaceId}
		{activeTeamId}
		{planningEnabled}
		embedded
		onback={goBack}
	>
		{#snippet headerActions()}
			{#if canRun}
				<CopyEvaluationButton {orgId} {workspaceId} evaluationId={definitionId} {runId} />
			{/if}
		{/snippet}
	</EvaluationResultsDashboard>
</FindModelsWorkspaceLayout>
