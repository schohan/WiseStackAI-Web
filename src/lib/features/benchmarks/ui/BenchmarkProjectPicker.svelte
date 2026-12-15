<script lang="ts">
	import {
		FIND_ROUTES,
		formatBenchmarkCount,
		resumeBenchmarkCandidatesHref,
		startBenchmarkHref,
	} from "../../../find";
	import { listProjects } from "../../../find/project-api";
	import { loadBenchmarksByProject } from "./benchmark-api";
	import type { Project, ProjectBenchmark } from "../../../find";

	interface Props {
		orgId: string;
		/** When set, pre-select or highlight this project in the list. */
		suggestedProjectId?: string;
		activeTeamId?: string;
		onclose?: () => void;
	}

	let { orgId, suggestedProjectId, activeTeamId, onclose }: Props = $props();

	let projects = $state<Project[]>([]);
	let benchmarksByProject = $state<Record<string, ProjectBenchmark[]>>({});
	let loading = $state(true);
	let error = $state<string | null>(null);

	function benchmarksFor(projectId: string): ProjectBenchmark[] {
		return benchmarksByProject[projectId] ?? [];
	}

	function latestBenchmark(projectId: string): ProjectBenchmark | null {
		const evs = benchmarksFor(projectId);
		if (evs.length === 0) return null;
		return [...evs].sort(
			(a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
		)[0]!;
	}

	function hasModelSelection(projectId: string): boolean {
		return benchmarksFor(projectId).some(
			(e) => (e.shortlistedModelIds?.length ?? 0) > 0,
		);
	}

	const readyToEvaluate = $derived(projects.filter((w) => hasModelSelection(w._id)));
	const needsModelSelection = $derived(projects.filter((w) => !hasModelSelection(w._id)));

	function continueHref(projectId: string): string {
		const latest = latestBenchmark(projectId);
		if (!latest) return startBenchmarkHref(projectId);
		if (latest.status === "draft") {
			return resumeBenchmarkCandidatesHref(projectId, latest._id);
		}
		if ((latest.shortlistedModelIds?.length ?? 0) > 0) {
			return FIND_ROUTES.projectBenchmarkNew(projectId, {
				benchmarkId: latest._id,
				scenarioId: latest.scenarioId ?? "",
				modelIds: (latest.shortlistedModelIds ?? []).join(","),
			});
		}
		return startBenchmarkHref(projectId);
	}

	async function load() {
		if (!activeTeamId) {
			projects = [];
			benchmarksByProject = {};
			loading = false;
			return;
		}
		loading = true;
		error = null;
		try {
			const [ws, evals] = await Promise.all([
				listProjects(orgId, activeTeamId),
				loadBenchmarksByProject(orgId, activeTeamId),
			]);
			projects = ws;
			benchmarksByProject = evals;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load projects";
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
	aria-label="Choose project for benchmark"
>
	<div class="flex items-start justify-between gap-3 mb-4">
		<div class="min-w-0">
			<h2 class="text-base font-semibold text-slate-900 dark:text-white">Choose a project</h2>
			<p class="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
				Start a new benchmark inside a project, or continue one that already has models selected.
			</p>
		</div>
		{#if onclose}
			<button
				type="button"
				class="btn btn--ghost btn--sm shrink-0"
				aria-label="Close project picker"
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
	{:else if projects.length === 0}
		<div class="rounded-lg border border-dashed border-slate-200 dark:border-gray-700 p-6 text-center">
			<p class="text-sm text-slate-600 dark:text-slate-400 mb-3">
				Create a project first, then add a benchmark with a catalog scenario.
			</p>
			<a href={FIND_ROUTES.new} class="btn btn--primary text-sm">Create project</a>
		</div>
	{:else}
		{#if readyToEvaluate.length > 0}
			<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">
				Ready to run or continue
			</p>
			<ul class="space-y-2 mb-4">
				{#each readyToEvaluate as project (project._id)}
					{@const latest = latestBenchmark(project._id)}
					{@const benchmarkCount = benchmarksFor(project._id).length}
					<li>
						<a
							href={continueHref(project._id)}
							class="flex items-center justify-between gap-3 rounded-lg border px-4 py-3 transition-colors
								{project._id === suggestedProjectId
								? 'border-primary bg-primary/5 dark:bg-primary/10'
								: 'border-slate-200 dark:border-gray-700 hover:bg-slate-50 dark:hover:bg-gray-800/50'}"
						>
							<div class="min-w-0">
								<span class="text-sm font-medium text-slate-900 dark:text-white block truncate">
									{project.name}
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
					{#each needsModelSelection as project (project._id)}
						<li>
							<a
								href={startBenchmarkHref(project._id)}
								class="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-gray-700 px-4 py-3 hover:bg-slate-50 dark:hover:bg-gray-800/50"
							>
								<span class="text-sm text-slate-700 dark:text-slate-300 truncate">{project.name}</span>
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
				New project
			</a>
			<a href={FIND_ROUTES.hub} class="btn btn--ghost text-sm">View all projects</a>
		</div>
	{/if}
</div>
