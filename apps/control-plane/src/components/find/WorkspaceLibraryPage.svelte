<script lang="ts">
	import WorkspaceWorkList from "./WorkspaceWorkList.svelte";
	import WorkspaceStageBar from "./WorkspaceStageBar.svelte";
	import { isArchivedWorkspace } from "../../lib/find/workspace-stats";
	import { startBenchmarkHref } from "../../lib/find";
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import WorkspaceTabPanel from "./WorkspaceTabPanel.svelte";
	import BenchmarkDefinitionList from "../../lib/features/benchmarks/ui/BenchmarkDefinitionList.svelte";
	import { listWorkspaceBenchmarks } from "../../lib/features/benchmarks/ui/benchmark-api";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import type { ScenarioWorkspace, WorkspaceBenchmark } from "../../lib/find";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		showQuickCompare: boolean;
		canRunBenchmarks: boolean;
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		showQuickCompare,
		canRunBenchmarks,
	}: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let benchmarks = $state<WorkspaceBenchmark[]>([]);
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
	const visibleBenchmarks = $derived(view === "attention" ? benchmarks.filter((benchmark) => {
		const latestStatus = benchmark.runs?.[0]?.status;
		return benchmark.status === "draft" || latestStatus === "failed" ||
			(!benchmark.approvedModel && latestStatus === "completed");
	}) : benchmarks);
	const canCreate = $derived(
		!loading && !error && workspace && !isArchivedWorkspace(workspace) &&
		canRunBenchmarks && !archivedView,
	);

	async function load(archived: boolean, quiet = false) {
		const seq = ++loadSeq;
		if (!quiet) loading = true;
		error = null;
		try {
			const [{ workspace: ws }, evals] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				listWorkspaceBenchmarks(orgId, workspaceId, { archived }),
			]);
			if (seq !== loadSeq) return;
			workspace = ws;
			benchmarks = evals.filter((benchmark) => benchmark.kind !== "decision");
		} catch (err) {
			if (seq !== loadSeq) return;
			error = err instanceof Error ? err.message : "Failed to load workspace";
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
		workspaceId;
		void load(archivedView);
	});

	function onWorkspaceNameChange(name: string) {
		if (workspace) workspace = { ...workspace, name };
	}
</script>

{#snippet createAction()}
	{#if canCreate}
		<a href={startBenchmarkHref(workspaceId)} class="btn btn--primary text-sm">New benchmark</a>
	{/if}
{/snippet}

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspace?.name}
	workspaceDescription={workspace?.description}
	chrome="overview"
	onWorkspaceNameChange={onWorkspaceNameChange}
>
	<WorkspaceStageBar {orgId} {workspaceId} current="benchmark" showBenchmarks={true} {showQuickCompare} hasPinnedPrompt={workspace ? Boolean(workspace.pinnedPrompt) : undefined} actions={createAction} />
	<WorkspaceTabPanel>
		<WorkspaceWorkList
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
							aria-pressed={view === option.id} onclick={() => setView(option.id)}>{option.label}</button>
					{/each}
				</div>
			{/snippet}
			{#snippet emptyAction()}
				{#if canCreate}<a href={startBenchmarkHref(workspaceId)} class="btn btn--secondary text-sm">New benchmark</a>{/if}
			{/snippet}
			<BenchmarkDefinitionList
				{orgId}
				{workspaceId}
				benchmarks={visibleBenchmarks}
				canRun={canRunBenchmarks}
				view={archivedView ? "archived" : "active"}
				onChanged={() => load(view === "archived", true)}
			/>
		</WorkspaceWorkList>
	</WorkspaceTabPanel>
</FindModelsWorkspaceLayout>
