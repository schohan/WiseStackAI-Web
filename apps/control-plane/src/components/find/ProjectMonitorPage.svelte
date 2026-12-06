<script lang="ts">
	import FindModelsProjectLayout from "./FindModelsProjectLayout.svelte";
	import ProjectStageBar from "./ProjectStageBar.svelte";
	import ProjectTabPanel from "./ProjectTabPanel.svelte";
	import StageLockedNotice from "./StageLockedNotice.svelte";
	import DriftWatchPanel from "./DriftWatchPanel.svelte";
	import { FIND_ROUTES, type Project, type ProjectBenchmark } from "../../lib/find";
	import { fetchProject } from "../../lib/find/project-api";
	import { isCurrentApproval } from "../../lib/find/approval-scope";
	import { buildProjectStages } from "../../lib/find/project-stages";
	import {
		approvedModelModelLabel,
		approvedModelTierLabel,
		formatProjectHomeDate,
	} from "../../lib/find/project-home";
	import { listProjectBenchmarks } from "../../lib/features/benchmarks/ui/benchmark-api";
	import { listProjectQuickCompares, type QuickCompareRecord } from "../../lib/quick-compare-api";

	interface Props {
		orgId: string;
		projectId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		showQuickCompare: boolean;
		showBenchmarks: boolean;
	}

	let { orgId, projectId, activeTeamId, activeTeamName, showQuickCompare, showBenchmarks }: Props = $props();

	let project = $state<Project | null>(null);
	let benchmarks = $state<ProjectBenchmark[]>([]);
	let quickCompares = $state<QuickCompareRecord[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	const stage = $derived(
		buildProjectStages(projectId, { quickCompare: showQuickCompare, benchmarks: showBenchmarks }, benchmarks, quickCompares)
			.find((item) => item.id === "monitor"),
	);
	// Only current approvals: a replaced one's watch has moved to the approval that replaced it.
	const approved = $derived(benchmarks.filter((benchmark) => !benchmark.archivedAt && isCurrentApproval(benchmark.approvedModel)));

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ project: ws }, b, q] = await Promise.all([
				fetchProject(orgId, projectId),
				showBenchmarks ? listProjectBenchmarks(orgId, projectId) : Promise.resolve([]),
				showQuickCompare ? listProjectQuickCompares(orgId, projectId) : Promise.resolve([]),
			]);
			project = ws;
			benchmarks = b;
			quickCompares = q;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load monitoring";
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		orgId;
		projectId;
		void load();
	});

	function savedModel(benchmark: ProjectBenchmark) {
		const selection = benchmark.approvedModel;
		return {
			tierLabel: approvedModelTierLabel(selection?.tier),
			modelName: approvedModelModelLabel(benchmark) ?? selection?.modelId ?? null,
			savedAtLabel: selection ? formatProjectHomeDate(selection.acceptedAt) || null : null,
			sourceRun: selection?.withoutBenchmark
				? {
						label: "Quick Compare (no benchmark)",
						href: FIND_ROUTES.projectQuickCompareDetail(projectId, selection.withoutBenchmark.quickCompareId),
					}
				: { label: benchmark.name, href: FIND_ROUTES.projectBenchmarkResults(projectId, benchmark._id) },
		};
	}

	function updateWatch(benchmarkId: string, watch: ProjectBenchmark["driftWatch"]) {
		benchmarks = benchmarks.map((benchmark) =>
			benchmark._id === benchmarkId ? { ...benchmark, driftWatch: watch } : benchmark,
		);
	}
</script>

<FindModelsProjectLayout
	{orgId}
	{projectId}
	{activeTeamId}
	{activeTeamName}
	projectName={project?.name}
	projectDescription={project?.description}
	chrome="overview"
>
	<ProjectStageBar {orgId} {projectId} current="monitor" {showQuickCompare} {showBenchmarks} {benchmarks} {quickCompares} hasPinnedPrompt={project ? Boolean(project.pinnedPrompt) : undefined} />
	<ProjectTabPanel>
		<div class="space-y-6">
			<div>
				<h2 class="text-base font-semibold text-slate-900 dark:text-white">Monitor</h2>
				<p class="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-300">
					Drift watch re-checks the approved model and alerts you when a model change or a cheaper alternative needs a
					fresh benchmark.
				</p>
			</div>

			{#if loading}
				<p role="status" class="text-sm text-slate-500">Loading monitoring…</p>
			{:else if error}
				<div role="alert" class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
					{error}
					<button type="button" class="ml-2 font-medium underline" onclick={load}>Retry</button>
				</div>
			{:else if stage && stage.state !== "open"}
				<StageLockedNotice {stage} />
			{:else}
				{#each approved as benchmark (benchmark._id)}
					<section class="card p-4" aria-label="Drift watch for {benchmark.name}">
						<DriftWatchPanel
							{orgId}
							benchmarkId={benchmark._id}
							{projectId}
							hasSavedModel={true}
							driftWatch={benchmark.driftWatch}
							savedModel={savedModel(benchmark)}
							onupdated={(watch) => updateWatch(benchmark._id, watch)}
						/>
						{#if benchmark.kind === "decision"}
							<p class="mt-3 text-sm text-slate-600 dark:text-slate-300">
								This model was approved without a benchmark, so drift watch can warn about price, deprecation and terms
								changes but can't re-run quality checks. Run a benchmark to add them.
							</p>
						{/if}
					</section>
				{/each}
			{/if}
		</div>
	</ProjectTabPanel>
</FindModelsProjectLayout>
