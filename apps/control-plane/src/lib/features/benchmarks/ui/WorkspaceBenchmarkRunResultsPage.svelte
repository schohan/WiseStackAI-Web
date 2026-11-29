<script lang="ts">
	import CopyBenchmarkButton from "./CopyBenchmarkButton.svelte";
	import FindModelsWorkspaceLayout from "../../../../components/find/FindModelsWorkspaceLayout.svelte";
	import BenchmarkResultsDashboard from "./BenchmarkResultsDashboard.svelte";
	import { benchmarksHref, FIND_ROUTES } from "../../../find";
	import { fetchBenchmarkDefinition } from "./benchmark-api";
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
	let definitionName = $state<string>("Benchmark");

	const breadcrumbTrail = $derived([
		{ label: "Benchmarks", href: benchmarksHref(workspaceId) },
		{
			label: definitionName,
			href: FIND_ROUTES.workspaceBenchmarkDetail(workspaceId, definitionId),
		},
		{ label: "Run results" },
	]);

	function goBack() {
		window.location.href = FIND_ROUTES.workspaceBenchmarkDetail(workspaceId, definitionId);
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
		void fetchBenchmarkDefinition(orgId, definitionId)
			.then((def) => {
				definitionName = def.name;
			})
			.catch(() => {
				definitionName = "Benchmark";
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
	<BenchmarkResultsDashboard
		{orgId}
		benchmarkId={runId}
		{workspaceId}
		{activeTeamId}
		{planningEnabled}
		embedded
		onback={goBack}
	>
		{#snippet headerActions()}
			{#if canRun}
				<CopyBenchmarkButton {orgId} {workspaceId} benchmarkId={definitionId} {runId} />
			{/if}
		{/snippet}
	</BenchmarkResultsDashboard>
</FindModelsWorkspaceLayout>
