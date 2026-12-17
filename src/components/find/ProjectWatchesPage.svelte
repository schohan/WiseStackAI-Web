<script lang="ts">
	import FindModelsProjectLayout from "./FindModelsProjectLayout.svelte";
	import ProjectTabs from "./ProjectTabs.svelte";
	import ProjectTabPanel from "./ProjectTabPanel.svelte";
	import DriftWatchPanel from "./DriftWatchPanel.svelte";
	import ChoiceWatchPanel from "../drift/ChoiceWatchPanel.svelte";
	import {
		listProjectPromptWatches,
		PromptWatchUnavailableError,
		type PromptWatchAccess,
		type PromptWatchView,
	} from "../../lib/prompt-watch-api";
	import { FIND_ROUTES, type Project, type ProjectBenchmark } from "../../lib/find";
	import { NO_ACCESS_REASON } from "../../lib/find/project-tabs";
	import { fetchProject } from "../../lib/find/project-api";
	import { isCurrentApproval } from "../../lib/find/approval-scope";
	import {
		approvedModelModelLabel,
		approvedModelTierLabel,
		formatProjectHomeDate,
	} from "../../lib/find/project-home";
	import { listProjectBenchmarks } from "../../lib/features/benchmarks/ui/benchmark-api";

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
	let choiceWatches = $state<PromptWatchView[]>([]);
	let choiceAccess = $state<PromptWatchAccess | null>(null);
	/** Why model choice watches can't be listed: drift monitoring off, or no permission. */
	let choiceUnavailable = $state<PromptWatchUnavailableError | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);

	// Only current approvals: a replaced one's watch has moved to the approval that replaced it.
	const approved = $derived(benchmarks.filter((benchmark) => !benchmark.archivedAt && isCurrentApproval(benchmark.approvedModel)));

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ project: ws }, b, choices] = await Promise.all([
				fetchProject(orgId, projectId),
				showBenchmarks ? listProjectBenchmarks(orgId, projectId) : Promise.resolve([]),
				showQuickCompare
					? listProjectPromptWatches(orgId, projectId).catch((err: unknown) => {
							if (err instanceof PromptWatchUnavailableError) return err;
							throw err;
						})
					: Promise.resolve(null),
			]);
			project = ws;
			benchmarks = b;
			choiceUnavailable = choices instanceof PromptWatchUnavailableError ? choices : null;
			choiceWatches = choices && !(choices instanceof PromptWatchUnavailableError) ? choices.watches : [];
			choiceAccess = choices && !(choices instanceof PromptWatchUnavailableError) ? choices.access : null;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load watches";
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
						label: "Comparison (no benchmark)",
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
	<ProjectTabs {projectId} current="watches" {showQuickCompare} {showBenchmarks} />
	<ProjectTabPanel>
		<div class="space-y-6">
			<div>
				<h2 class="text-base font-semibold text-slate-900 dark:text-white">Watches</h2>
				<p class="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-300">
					A watch re-checks a model on your organization's drift schedule. A model choice watch re-asks its prompt and
					alerts you when the answer changes, or when a new model matches it. An approved model's watch alerts on price, availability or quality changes,
					or a cheaper alternative.
				</p>
			</div>

			{#if loading}
				<p role="status" class="text-sm text-slate-500">Loading watches…</p>
			{:else if error}
				<div role="alert" class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
					{error}
					<button type="button" class="ml-2 font-medium underline" onclick={load}>Retry</button>
				</div>
			{:else if !showBenchmarks && !showQuickCompare}
				<p class="text-sm text-slate-600 dark:text-slate-300">Watches aren't turned on for you. {NO_ACCESS_REASON}</p>
			{:else if choiceUnavailable?.code === "FEATURE_DISABLED" && approved.length === 0}
				<p class="text-sm text-slate-600 dark:text-slate-300">
					Drift monitoring is off for your organization. An admin can turn it on to watch model choices and approved models.
				</p>
			{:else if choiceWatches.length === 0 && approved.length === 0}
				<div class="rounded-xl border border-dashed border-slate-300 p-6 text-center dark:border-gray-700">
					<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Nothing is watched yet</h3>
					<p class="mx-auto mt-1 max-w-md text-sm text-slate-600 dark:text-slate-300">
						Open a comparison, choose a model, then turn on a watch under Model choice.
					</p>
					<a class="btn btn--secondary btn--sm mt-4" href={FIND_ROUTES.projectQuickCompare(projectId)}>Open Comparisons</a>
				</div>
			{:else}
				{#if choiceWatches.length > 0 && choiceAccess}
					<section class="space-y-3" aria-labelledby="choice-watches-title">
						<h3 id="choice-watches-title" class="text-sm font-semibold text-slate-900 dark:text-white">Model choices</h3>
						{#each choiceWatches as watch (watch.id)}
							<ChoiceWatchPanel
								{orgId}
								quickCompareId={watch.quickCompareId}
								initial={{ watch, access: choiceAccess }}
								comparisonHref={FIND_ROUTES.projectQuickCompareDetail(projectId, watch.quickCompareId)}
							/>
						{/each}
					</section>
				{/if}
				{#if approved.length > 0}
					<section class="space-y-3" aria-labelledby="approved-watches-title">
						<h3 id="approved-watches-title" class="text-sm font-semibold text-slate-900 dark:text-white">Approved models</h3>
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
					</section>
				{/if}
			{/if}
		</div>
	</ProjectTabPanel>
</FindModelsProjectLayout>
