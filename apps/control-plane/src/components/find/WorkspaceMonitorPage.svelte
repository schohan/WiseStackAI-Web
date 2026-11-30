<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import WorkspaceStageBar from "./WorkspaceStageBar.svelte";
	import WorkspaceTabPanel from "./WorkspaceTabPanel.svelte";
	import StageLockedNotice from "./StageLockedNotice.svelte";
	import DriftWatchPanel from "./DriftWatchPanel.svelte";
	import { FIND_ROUTES, type ScenarioWorkspace, type WorkspaceBenchmark } from "../../lib/find";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import { buildWorkspaceStages } from "../../lib/find/workspace-stages";
	import {
		approvedModelModelLabel,
		approvedModelTierLabel,
		formatWorkspaceHomeDate,
	} from "../../lib/find/workspace-home";
	import { listWorkspaceBenchmarks } from "../../lib/features/benchmarks/ui/benchmark-api";
	import { listWorkspaceQuickCompares, type QuickCompareRecord } from "../../lib/quick-compare-api";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		showQuickCompare: boolean;
		showBenchmarks: boolean;
	}

	let { orgId, workspaceId, activeTeamId, activeTeamName, showQuickCompare, showBenchmarks }: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let benchmarks = $state<WorkspaceBenchmark[]>([]);
	let quickCompares = $state<QuickCompareRecord[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	const stage = $derived(
		buildWorkspaceStages(workspaceId, { quickCompare: showQuickCompare, benchmarks: showBenchmarks }, benchmarks, quickCompares)
			.find((item) => item.id === "monitor"),
	);
	const approved = $derived(benchmarks.filter((benchmark) => !benchmark.archivedAt && benchmark.approvedModel));

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ workspace: ws }, b, q] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				showBenchmarks ? listWorkspaceBenchmarks(orgId, workspaceId) : Promise.resolve([]),
				showQuickCompare ? listWorkspaceQuickCompares(orgId, workspaceId) : Promise.resolve([]),
			]);
			workspace = ws;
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
		workspaceId;
		void load();
	});

	function savedModel(benchmark: WorkspaceBenchmark) {
		const selection = benchmark.approvedModel;
		return {
			tierLabel: approvedModelTierLabel(selection?.tier),
			modelName: approvedModelModelLabel(benchmark) ?? selection?.modelId ?? null,
			savedAtLabel: selection ? formatWorkspaceHomeDate(selection.acceptedAt) || null : null,
			sourceRun: selection?.withoutBenchmark
				? {
						label: "Quick Compare (no benchmark)",
						href: FIND_ROUTES.workspaceQuickCompareDetail(workspaceId, selection.withoutBenchmark.quickCompareId),
					}
				: { label: benchmark.name, href: FIND_ROUTES.workspaceBenchmarkResults(workspaceId, benchmark._id) },
		};
	}

	function updateWatch(benchmarkId: string, watch: WorkspaceBenchmark["driftWatch"]) {
		benchmarks = benchmarks.map((benchmark) =>
			benchmark._id === benchmarkId ? { ...benchmark, driftWatch: watch } : benchmark,
		);
	}
</script>

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspace?.name}
	workspaceDescription={workspace?.description}
	chrome="overview"
>
	<WorkspaceStageBar {orgId} {workspaceId} current="monitor" {showQuickCompare} {showBenchmarks} {benchmarks} {quickCompares} hasPinnedPrompt={workspace ? Boolean(workspace.pinnedPrompt) : undefined} />
	<WorkspaceTabPanel>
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
							{workspaceId}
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
	</WorkspaceTabPanel>
</FindModelsWorkspaceLayout>
