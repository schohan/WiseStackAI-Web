<script lang="ts">
	import ExampleDrawer from "../../../../components/examples/ExampleDrawer.svelte";
	import FindModelsProjectLayout from "../../../../components/find/FindModelsProjectLayout.svelte";
	import BenchmarkCreationWizard from "./BenchmarkCreationWizard.svelte";
	import { FIND_ROUTES } from "../../../find";
	import { fetchProject } from "../../../find/project-api";
	import type { ProjectCompliance } from "../../../find/types";
	import { defaultBenchmarkName } from "./benchmark-creation-steps";

	interface Team {
		_id: string;
		name: string;
	}

	interface Props {
		userId: string;
		orgId: string;
		projectId: string;
		activeTeamId: string;
		activeTeamName?: string;
		teams: Team[];
		canCreateDataset?: boolean;
		canRunBenchmarks?: boolean;
		initialBenchmarkId?: string;
		/** `?collectionId=`: start the shortlist from this model collection. */
		collectionId?: string;
		/** `?scenarioId=`: a new benchmark starts with this scenario chosen. */
		initialScenarioId?: string;
		/** The judge this project's latest benchmark used. */
		lastJudgeModelId?: string | null;
	}

	let {
		userId,
		orgId,
		projectId,
		activeTeamId,
		activeTeamName,
		teams,
		canCreateDataset = false,
		canRunBenchmarks = false,
		initialBenchmarkId,
		collectionId,
		initialScenarioId,
		lastJudgeModelId = null,
	}: Props = $props();

	let examplesOpen = $state(false);

	let projectName = $state("");
	let projectCompliance = $state<ProjectCompliance | null>(null);
	let projectDefaultPrompt = $state<{ templateId: string; version: number } | null>(null);
	let benchmarkName = $state("");

	// The generated "<project> benchmark <date>" name is a default, not a title the person chose.
	const pageTitle = $derived(
		benchmarkName.trim() && benchmarkName.trim() !== defaultBenchmarkName(projectName)
			? benchmarkName.trim()
			: "New benchmark",
	);

	async function loadProject() {
		try {
			const { project } = await fetchProject(orgId, projectId);
			projectName = project.name;
			projectCompliance = project.compliance ?? null;
			projectDefaultPrompt = project.pinnedPrompt
				? { templateId: project.pinnedPrompt.templateId, version: project.pinnedPrompt.version }
				: null;
		} catch {
			projectName = "Project";
		}
	}

	$effect(() => {
		void loadProject();
	});
</script>

<FindModelsProjectLayout
	{orgId}
	projectId={projectId}
	{activeTeamId}
	{activeTeamName}
	projectName={projectName}
	breadcrumbLabel={pageTitle}
>
	<a
		href={FIND_ROUTES.projectBenchmarks(projectId)}
		class="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white mb-4"
	>
		<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
		</svg>
		Back to all benchmarks
	</a>

	<div class="mb-2 flex flex-wrap items-start justify-between gap-3">
		<div>
			<h1 class="page-title">{pageTitle}</h1>
			<p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
				Pick a scenario, shortlist models, attach a dataset, then choose how to run it.
			</p>
		</div>
		<button type="button" class="btn text-sm shrink-0" onclick={() => (examplesOpen = true)}>
			Examples
		</button>
	</div>
	<ExampleDrawer
		kind="benchmark"
		{orgId}
		{projectId}
		teamId={activeTeamId}
		canRun={canRunBenchmarks}
		open={examplesOpen}
		onclose={() => (examplesOpen = false)}
	/>

	<BenchmarkCreationWizard
		{userId}
		{orgId}
		{projectId}
		{activeTeamId}
		{teams}
		{canCreateDataset}
		{initialBenchmarkId}
		{projectName}
		{initialScenarioId}
		{lastJudgeModelId}
		{projectCompliance}
		{projectDefaultPrompt}
		{collectionId}
		bind:benchmarkName
	/>
</FindModelsProjectLayout>
