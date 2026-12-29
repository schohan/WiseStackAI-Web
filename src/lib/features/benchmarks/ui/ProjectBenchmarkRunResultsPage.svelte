<script lang="ts">
	import CopyBenchmarkButton from "./CopyBenchmarkButton.svelte";
	import FindModelsProjectLayout from "../../../../components/find/FindModelsProjectLayout.svelte";
	import BenchmarkResultsDashboard from "./BenchmarkResultsDashboard.svelte";
	import { FIND_ROUTES } from "../../../find";
	import { fetchBenchmarkDefinition } from "./benchmark-api";
	import { fetchProject } from "../../../find/project-api";

	interface Props {
		orgId: string;
		projectId: string;
		definitionId: string;
		runId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		planningEnabled: boolean;
		canRun: boolean;
	}

	let {
		orgId,
		projectId,
		definitionId,
		runId,
		activeTeamId,
		activeTeamName,
		planningEnabled,
		canRun,
	}: Props = $props();

	let projectName = $state<string | undefined>(undefined);
	let definitionName = $state<string>("Dataset test");
	let runNumber = $state<number | null>(null);

	const breadcrumbTrail = $derived([
		{ label: "Model Comparison", href: FIND_ROUTES.project(projectId) },
		{
			label: definitionName,
			href: FIND_ROUTES.projectBenchmarkDetail(projectId, definitionId),
		},
		{ label: runNumber ? `Dataset test ${runNumber}` : "Test results" },
	]);

	function goBack() {
		window.location.href = FIND_ROUTES.projectBenchmarkDetail(projectId, definitionId);
	}

	$effect(() => {
		void fetchProject(orgId, projectId)
			.then(({ project }) => {
				projectName = project.name;
			})
			.catch(() => {
				projectName = undefined;
			});
	});

	$effect(() => {
		void fetchBenchmarkDefinition(orgId, definitionId)
			.then((def) => {
				definitionName = def.name;
			})
			.catch(() => {
				definitionName = "Dataset test";
			});
	});

	function onProjectNameChange(name: string) {
		projectName = name;
	}
</script>

<FindModelsProjectLayout
	{orgId}
	{projectId}
	{activeTeamId}
	{activeTeamName}
	{projectName}
	{breadcrumbTrail}
	hidePageHeader
	onProjectNameChange={onProjectNameChange}
>
	<BenchmarkResultsDashboard
		{orgId}
		benchmarkId={runId}
		{projectId}
		{activeTeamId}
		{planningEnabled}
		canDecide={canRun}
		embedded
		onrunnumber={(n) => (runNumber = n)}
		onback={goBack}
	>
		{#snippet headerActions()}
			{#if canRun}
				<CopyBenchmarkButton {orgId} {projectId} benchmarkId={definitionId} {runId} menuItem />
			{/if}
		{/snippet}
	</BenchmarkResultsDashboard>
</FindModelsProjectLayout>
