<script lang="ts">
	import CopyBenchmarkButton from "./CopyBenchmarkButton.svelte";
	import FindModelsProjectLayout from "../../../../components/find/FindModelsProjectLayout.svelte";
	import BenchmarkResultsDashboard from "./BenchmarkResultsDashboard.svelte";
	import { benchmarksHref, FIND_ROUTES } from "../../../find";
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
	let definitionName = $state<string>("Benchmark");

	const breadcrumbTrail = $derived([
		{ label: "Benchmarks", href: benchmarksHref(projectId) },
		{
			label: definitionName,
			href: FIND_ROUTES.projectBenchmarkDetail(projectId, definitionId),
		},
		{ label: "Run results" },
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
				definitionName = "Benchmark";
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
		embedded
		onback={goBack}
	>
		{#snippet headerActions()}
			{#if canRun}
				<CopyBenchmarkButton {orgId} {projectId} benchmarkId={definitionId} {runId} />
			{/if}
		{/snippet}
	</BenchmarkResultsDashboard>
</FindModelsProjectLayout>
