<script lang="ts">
	import ExampleDrawer from "../../../../components/examples/ExampleDrawer.svelte";
	import FindModelsWorkspaceLayout from "../../../../components/find/FindModelsWorkspaceLayout.svelte";
	import BenchmarkCreationWizard from "./BenchmarkCreationWizard.svelte";
	import { FIND_ROUTES } from "../../../find";
	import { fetchWorkspace } from "../../../find/workspace-api";
	import { defaultBenchmarkName } from "./benchmark-creation-steps";

	interface Team {
		_id: string;
		name: string;
	}

	interface Props {
		userId: string;
		orgId: string;
		workspaceId: string;
		activeTeamId: string;
		activeTeamName?: string;
		teams: Team[];
		canCreateDataset?: boolean;
		canRunBenchmarks?: boolean;
		initialBenchmarkId?: string;
		/** `?collectionId=`: start the shortlist from this model collection. */
		collectionId?: string;
	}

	let {
		userId,
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		teams,
		canCreateDataset = false,
		canRunBenchmarks = false,
		initialBenchmarkId,
		collectionId,
	}: Props = $props();

	let examplesOpen = $state(false);

	let workspaceName = $state("");
	let workspaceScenarioId = $state<string>();
	let benchmarkName = $state("");

	// The generated "<workspace> benchmark <date>" name is a default, not a title the person chose.
	const pageTitle = $derived(
		benchmarkName.trim() && benchmarkName.trim() !== defaultBenchmarkName(workspaceName)
			? benchmarkName.trim()
			: "New benchmark",
	);

	async function loadWorkspace() {
		try {
			const { workspace } = await fetchWorkspace(orgId, workspaceId);
			workspaceName = workspace.name;
			workspaceScenarioId = workspace.scenarioId;
		} catch {
			workspaceName = "Workspace";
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
	breadcrumbLabel={pageTitle}
>
	<a
		href={FIND_ROUTES.workspaceBenchmarks(workspaceId)}
		class="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white mb-4"
	>
		<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
		</svg>
		Back to all benchmarks
	</a>

	<div class="mb-2 flex flex-wrap items-start justify-between gap-3">
		<div>
			<h1 class="text-xl font-semibold text-slate-900 dark:text-white">{pageTitle}</h1>
			<p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
				Shortlist models, attach a dataset, then choose how to run it.
			</p>
		</div>
		<button type="button" class="btn text-sm shrink-0" onclick={() => (examplesOpen = true)}>
			Examples
		</button>
	</div>
	<ExampleDrawer
		kind="benchmark"
		{orgId}
		{workspaceId}
		teamId={activeTeamId}
		canRun={canRunBenchmarks}
		open={examplesOpen}
		onclose={() => (examplesOpen = false)}
	/>

	<BenchmarkCreationWizard
		{userId}
		{orgId}
		{workspaceId}
		{activeTeamId}
		{teams}
		{canCreateDataset}
		{initialBenchmarkId}
		{workspaceName}
		{workspaceScenarioId}
		{collectionId}
		bind:benchmarkName
	/>
</FindModelsWorkspaceLayout>
