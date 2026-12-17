<script lang="ts">
	import ProjectApprovalsSummary from "./ProjectApprovalsSummary.svelte";
	import ProjectWorkList from "./ProjectWorkList.svelte";
	import ProjectTabs from "./ProjectTabs.svelte";
	import { isArchivedProject } from "../../lib/find/project-stats";
	import { startBenchmarkHref } from "../../lib/find";
	import FindModelsProjectLayout from "./FindModelsProjectLayout.svelte";
	import ProjectTabPanel from "./ProjectTabPanel.svelte";
	import BenchmarkDefinitionList from "../../lib/features/benchmarks/ui/BenchmarkDefinitionList.svelte";
	import { listProjectBenchmarks } from "../../lib/features/benchmarks/ui/benchmark-api";
	import { fetchProject } from "../../lib/find/project-api";
	import type { Project, ProjectBenchmark } from "../../lib/find";

	interface Props {
		orgId: string;
		projectId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		showQuickCompare: boolean;
		canRunBenchmarks: boolean;
		/** For the approvals summary's decision history. */
		teams?: Array<{ _id: string; name: string }>;
		/** Shows "Download brief" (needs benchmark.export). */
		canExportBrief?: boolean;
	}

	let {
		orgId,
		projectId,
		activeTeamId,
		activeTeamName,
		showQuickCompare,
		canRunBenchmarks,
		teams = [],
		canExportBrief = false,
	}: Props = $props();

	let project = $state<Project | null>(null);
	let benchmarks = $state<ProjectBenchmark[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	const views = [
		{ id: "active", label: "Open" },
		{ id: "attention", label: "Needs attention" },
		{ id: "archived", label: "Archived" },
	] as const;
	type View = typeof views[number]["id"];
	const requestedView = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("view") : null;
	let view = $state<View>(requestedView === "archived" || requestedView === "attention" ? requestedView : "active");
	let loadSeq = 0;
	const archivedView = $derived(view === "archived");
	function needsAttention(benchmark: ProjectBenchmark) {
		const latestStatus = benchmark.runs?.[0]?.status;
		return benchmark.status === "draft" || latestStatus === "failed" ||
			(!benchmark.approvedModel && latestStatus === "completed");
	}
	const visibleBenchmarks = $derived(view === "attention" ? benchmarks.filter(needsAttention) : benchmarks);
	/** The open and attention views load the same benchmarks; the archived view does not. */
	const attentionCount = $derived(archivedView || loading ? null : benchmarks.filter(needsAttention).length);
	const canCreate = $derived(
		!loading && !error && project && !isArchivedProject(project) &&
		canRunBenchmarks && !archivedView,
	);

	async function load(archived: boolean, quiet = false) {
		const seq = ++loadSeq;
		if (!quiet) loading = true;
		error = null;
		try {
			const [{ project: ws }, evals] = await Promise.all([
				fetchProject(orgId, projectId),
				listProjectBenchmarks(orgId, projectId, { archived }),
			]);
			if (seq !== loadSeq) return;
			project = ws;
			benchmarks = evals.filter((benchmark) => benchmark.kind !== "decision");
		} catch (err) {
			if (seq !== loadSeq) return;
			error = err instanceof Error ? err.message : "Failed to load project";
		} finally {
			if (seq === loadSeq) loading = false;
		}
	}

	function setView(next: View) {
		view = next;
		const url = new URL(window.location.href);
		if (next !== "active") url.searchParams.set("view", next);
		else url.searchParams.delete("view");
		window.history.replaceState({}, "", url);
	}

	$effect(() => {
		orgId;
		projectId;
		void load(archivedView);
	});

	function onProjectNameChange(name: string) {
		if (project) project = { ...project, name };
	}
</script>

{#snippet createAction()}
	{#if canCreate}
		<a href={startBenchmarkHref(projectId)} class="btn btn--primary text-sm">New benchmark</a>
	{/if}
{/snippet}

<FindModelsProjectLayout
	{orgId}
	{projectId}
	{activeTeamId}
	{activeTeamName}
	projectName={project?.name}
	projectDescription={project?.description}
	chrome="overview"
	onProjectNameChange={onProjectNameChange}
>
	<ProjectTabs {projectId} current="benchmark" showBenchmarks={true} {showQuickCompare} actions={createAction} />
	<ProjectTabPanel>
		<section class="mb-6" aria-labelledby="approvals-title">
			<h2 id="approvals-title" class="text-base font-semibold text-slate-900 dark:text-white">Approvals</h2>
			<p class="mb-3 mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-300">
				The model approved for each scenario, and what waits for a decision. Approve a model from a benchmark's results,
				or from a comparison's model choice without a benchmark.
			</p>
			<ProjectApprovalsSummary {orgId} {projectId} {activeTeamId} {activeTeamName} {teams} {canExportBrief} />
		</section>
		<ProjectWorkList
			title="Benchmarks"

			{loading}
			{error}
			onRetry={() => load(view === "archived")}
			empty={visibleBenchmarks.length === 0}
			emptyTitle={archivedView ? "No archived benchmarks" : view === "attention" ? "Nothing needs attention" : "No benchmarks yet"}
			emptyDescription={view === "active" ? "Compare models on a labeled dataset." : undefined}
		>
			{#snippet filters()}
				<div class="flex flex-wrap gap-2" role="group" aria-label="Benchmarks list">
					{#each views as option (option.id)}
						<button type="button" class="rounded-full px-3 py-1.5 text-xs font-medium {view === option.id ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 text-slate-700 dark:bg-gray-800 dark:text-slate-200'}"
							aria-pressed={view === option.id} onclick={() => setView(option.id)}>{option.label}{#if option.id === "attention" && attentionCount}<span class="ml-1 tabular-nums">({attentionCount})</span>{/if}</button>
					{/each}
				</div>
			{/snippet}
			{#snippet emptyAction()}
				{#if canCreate}<a href={startBenchmarkHref(projectId)} class="btn btn--secondary text-sm">New benchmark</a>{/if}
			{/snippet}
			<BenchmarkDefinitionList
				{orgId}
				{projectId}
				benchmarks={visibleBenchmarks}
				canRun={canRunBenchmarks}
				view={archivedView ? "archived" : "active"}
				onChanged={() => load(view === "archived", true)}
			/>
		</ProjectWorkList>
	</ProjectTabPanel>
</FindModelsProjectLayout>
