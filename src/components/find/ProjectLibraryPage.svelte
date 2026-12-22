<script lang="ts">
	import ProjectApprovalsSummary from "./ProjectApprovalsSummary.svelte";
	import DecisionHistory from "../decisions/DecisionHistory.svelte";
	import { benchmarkNeedsAttention } from "../../lib/find/project-tab-views";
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
	import type { ProjectHeading } from "../../lib/find/project-page-guard";
	import type { ProjectTabCounts } from "../../lib/find/project-tab-views";

	interface Props {
		orgId: string;
		projectId: string;
		initialCounts: ProjectTabCounts;
		heading: ProjectHeading;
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
		initialCounts,
		heading,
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
	const needsAttention = benchmarkNeedsAttention;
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
	projectName={project?.name ?? heading.name}
	projectDescription={project ? project.description : heading.description}
	breadcrumbLabel="Benchmarks"
	chrome="overview"
	onProjectNameChange={onProjectNameChange}
>
	<ProjectTabs {projectId} {initialCounts} current="benchmark" showBenchmarks={true} {showQuickCompare} counts={attentionCount === null ? undefined : { benchmarks: attentionCount }} />
	<ProjectTabPanel>
		<div class="mb-4 flex flex-wrap items-start justify-between gap-3">
			<div>
				<h2 class="section-title">Benchmarks</h2>
				<p class="text-sm text-ink-muted">Compare models on a labeled dataset, then approve one.</p>
			</div>
			{@render createAction()}
		</div>
		<!-- Decision panel first in reading order on narrow screens; beside the list from 1280px. -->
		<div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
		<aside class="xl:sticky xl:top-20 xl:col-start-2 xl:row-start-1 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto xl:pb-2" aria-label="Approvals">
			<ProjectApprovalsSummary {orgId} {projectId} {canExportBrief} />
		</aside>
		<div class="min-w-0 xl:col-start-1 xl:row-start-1">
		<ProjectWorkList
			title="Benchmark list"
			{loading}
			{error}
			onRetry={() => load(view === "archived")}
			empty={visibleBenchmarks.length === 0}
			emptyTitle={archivedView ? "No archived benchmarks" : view === "attention" ? "Nothing needs attention" : "No benchmarks yet"}
			emptyDescription={view === "active" ? "Compare models on a labeled dataset." : undefined}
		>
			{#snippet filters()}
				<div class="segmented" role="group" aria-label="Benchmarks list">
					{#each views as option (option.id)}
						<button type="button" class="segmented-item"
							aria-pressed={view === option.id} onclick={() => setView(option.id)}>{option.label}{#if option.id === "attention" && attentionCount}<span class="tab-count">{attentionCount}</span>{/if}</button>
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
		<details class="card mt-6 p-4">
			<summary class="cursor-pointer text-sm font-semibold text-ink">Decision history</summary>
			<div class="mt-3">
				<DecisionHistory {orgId} {teams} {activeTeamId} {activeTeamName} projectFilterId={projectId} embedded {canExportBrief} />
			</div>
		</details>
		</div>
		</div>
	</ProjectTabPanel>
</FindModelsProjectLayout>
