<script lang="ts">
	import {
		FIND_ROUTES,
		formatBenchmarkCount,
		resumeBenchmarkCandidatesHref,
		startBenchmarkHref,
	} from "../../../find";
	import { listWorkspaces } from "../../../find/workspace-api";
	import { loadBenchmarksByWorkspace } from "./benchmark-api";
	import type { ScenarioWorkspace, WorkspaceBenchmark } from "../../../find";

	interface Props {
		orgId: string;
		/** When set, pre-select or highlight this workspace in the list. */
		suggestedWorkspaceId?: string;
		activeTeamId?: string;
		onclose?: () => void;
	}

	let { orgId, suggestedWorkspaceId, activeTeamId, onclose }: Props = $props();

	let workspaces = $state<ScenarioWorkspace[]>([]);
	let benchmarksByWorkspace = $state<Record<string, WorkspaceBenchmark[]>>({});
	let loading = $state(true);
	let error = $state<string | null>(null);

	function benchmarksFor(workspaceId: string): WorkspaceBenchmark[] {
		return benchmarksByWorkspace[workspaceId] ?? [];
	}

	function latestBenchmark(workspaceId: string): WorkspaceBenchmark | null {
		const evs = benchmarksFor(workspaceId);
		if (evs.length === 0) return null;
		return [...evs].sort(
			(a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
		)[0]!;
	}

	function hasModelSelection(workspaceId: string): boolean {
		return benchmarksFor(workspaceId).some(
			(e) => (e.shortlistedModelIds?.length ?? 0) > 0,
		);
	}

	const readyToEvaluate = $derived(workspaces.filter((w) => hasModelSelection(w._id)));
	const needsModelSelection = $derived(workspaces.filter((w) => !hasModelSelection(w._id)));

	function continueHref(workspaceId: string): string {
		const latest = latestBenchmark(workspaceId);
		if (!latest) return startBenchmarkHref(workspaceId);
		if (latest.status === "draft") {
			return resumeBenchmarkCandidatesHref(workspaceId, latest._id);
		}
		if ((latest.shortlistedModelIds?.length ?? 0) > 0) {
			return FIND_ROUTES.workspaceBenchmarkNew(workspaceId, {
				benchmarkId: latest._id,
				scenarioId: latest.scenarioId ?? "",
				modelIds: (latest.shortlistedModelIds ?? []).join(","),
			});
		}
		return startBenchmarkHref(workspaceId);
	}

	async function load() {
		if (!activeTeamId) {
			workspaces = [];
			benchmarksByWorkspace = {};
			loading = false;
			return;
		}
		loading = true;
		error = null;
		try {
			const [ws, evals] = await Promise.all([
				listWorkspaces(orgId, activeTeamId),
				loadBenchmarksByWorkspace(orgId, activeTeamId),
			]);
			workspaces = ws;
			benchmarksByWorkspace = evals;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load workspaces";
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		load();
	});
</script>

<div
	class="card p-5 border-primary/20 bg-primary/[0.02] dark:bg-primary/5"
	role="region"
	aria-label="Choose workspace for benchmark"
>
	<div class="flex items-start justify-between gap-3 mb-4">
		<div class="min-w-0">
			<h2 class="text-base font-semibold text-slate-900 dark:text-white">Choose a workspace</h2>
			<p class="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
				Start a new benchmark inside a workspace, or continue one that already has models selected.
			</p>
		</div>
		{#if onclose}
			<button
				type="button"
				class="btn btn--ghost btn--sm shrink-0"
				aria-label="Close workspace picker"
				onclick={onclose}
			>
				Close
			</button>
		{/if}
	</div>

	{#if error}
		<p class="text-sm text-danger mb-3">{error}</p>
		<button type="button" class="btn btn--secondary text-sm" onclick={load}>Retry</button>
	{:else if loading}
		<div class="space-y-2">
			{#each Array(3) as _}
				<div class="h-12 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
			{/each}
		</div>
	{:else if workspaces.length === 0}
		<div class="rounded-lg border border-dashed border-slate-200 dark:border-gray-700 p-6 text-center">
			<p class="text-sm text-slate-600 dark:text-slate-400 mb-3">
				Create a workspace first, then add a benchmark with a catalog scenario.
			</p>
			<a href={FIND_ROUTES.new} class="btn btn--primary text-sm">Create workspace</a>
		</div>
	{:else}
		{#if readyToEvaluate.length > 0}
			<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">
				Ready to run or continue
			</p>
			<ul class="space-y-2 mb-4">
				{#each readyToEvaluate as workspace (workspace._id)}
					{@const latest = latestBenchmark(workspace._id)}
					{@const benchmarkCount = benchmarksFor(workspace._id).length}
					<li>
						<a
							href={continueHref(workspace._id)}
							class="flex items-center justify-between gap-3 rounded-lg border px-4 py-3 transition-colors
								{workspace._id === suggestedWorkspaceId
								? 'border-primary bg-primary/5 dark:bg-primary/10'
								: 'border-slate-200 dark:border-gray-700 hover:bg-slate-50 dark:hover:bg-gray-800/50'}"
						>
							<div class="min-w-0">
								<span class="text-sm font-medium text-slate-900 dark:text-white block truncate">
									{workspace.name}
								</span>
								<span class="text-xs text-slate-500 dark:text-slate-400">
									{latest?.shortlistedModelIds?.length ?? 0} model{(latest?.shortlistedModelIds
										?.length ?? 0) === 1
										? ""
										: "s"} selected
									{#if latest?.canonicalDataset}
										· dataset linked
									{/if}
								</span>
							</div>
							<span class="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
								{formatBenchmarkCount(benchmarkCount)}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		{/if}

		{#if needsModelSelection.length > 0}
			<details class="group">
				<summary
					class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide cursor-pointer list-none flex items-center gap-1"
				>
					<span class="group-open:rotate-90 transition-transform" aria-hidden="true">▸</span>
					No models selected yet ({needsModelSelection.length})
				</summary>
				<ul class="space-y-2 mt-2">
					{#each needsModelSelection as workspace (workspace._id)}
						<li>
							<a
								href={startBenchmarkHref(workspace._id)}
								class="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-gray-700 px-4 py-3 hover:bg-slate-50 dark:hover:bg-gray-800/50"
							>
								<span class="text-sm text-slate-700 dark:text-slate-300 truncate">{workspace.name}</span>
								<span class="text-xs text-slate-500 shrink-0">New benchmark</span>
							</a>
						</li>
					{/each}
				</ul>
			</details>
		{/if}

		{#if readyToEvaluate.length === 0 && needsModelSelection.length > 0}
			<p class="text-sm text-slate-600 dark:text-slate-400 mt-3">
				Add a benchmark and select models before running on a golden dataset.
			</p>
		{/if}

		<div class="mt-4 pt-4 border-t border-slate-200 dark:border-gray-700 flex flex-wrap gap-2">
			<a href={FIND_ROUTES.new} class="btn btn--secondary text-sm">
				New workspace
			</a>
			<a href={FIND_ROUTES.hub} class="btn btn--ghost text-sm">View all workspaces</a>
		</div>
	{/if}
</div>
