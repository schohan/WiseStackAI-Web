<script lang="ts">
	import ProjectActivityRow from "./ProjectActivityRow.svelte";
	import { fetchProject } from "../../lib/find/project-api";
	import { listProjectBenchmarks, fetchBenchmarksAccess, type BenchmarksAccess } from "../../lib/features/benchmarks/ui/benchmark-api";
	import {
		FIND_ROUTES,
		isArchivedProject,
		startBenchmarkHref,
		type Project,
		type ProjectBenchmark,
	} from "../../lib/find";
	import {
		fetchQuickCompareAccess,
		listProjectQuickCompares,
		type QuickCompareAccess,
		type QuickCompareRecord,
	} from "../../lib/quick-compare-api";
	import { projectOpenHref } from "../../lib/find/project-nav";
	import {
		buildProjectHomeActivity,
		formatProjectRelativeTime,
		groupProjectWorkByScenario,
		listProjectWorkItems,
	} from "../../lib/find/project-home";

	interface Props {
		orgId: string;
		projectId: string;
	}

	let { orgId, projectId }: Props = $props();

	let project = $state<Project | null>(null);
	let benchmarks = $state<ProjectBenchmark[]>([]);
	let matches = $state<QuickCompareRecord[]>([]);
	let quickCompareAccess = $state<QuickCompareAccess>({
		enabled: false,
		canRead: false,
		canRun: false,
	});
	let benchmarkAccess = $state<BenchmarksAccess>({
		enabled: false,
		canRead: false,
		canRun: false,
	});
	let loading = $state(true);
	let error = $state<string | null>(null);

	const showQuickCompare = $derived(quickCompareAccess.enabled && quickCompareAccess.canRead);
	const showBenchmarks = $derived(benchmarkAccess.enabled && benchmarkAccess.canRead);
	const canStartMatch = $derived(quickCompareAccess.enabled && quickCompareAccess.canRun);
	const canRunBenchmarks = $derived(benchmarkAccess.enabled && benchmarkAccess.canRun);
	const sectionAccess = $derived({
		quickCompare: showQuickCompare,
		benchmarks: showBenchmarks,
	});
	const openHref = $derived(projectOpenHref(projectId, sectionAccess));
	const activity = $derived(
		buildProjectHomeActivity(projectId, benchmarks, showQuickCompare ? matches : []),
	);
	const approvals = $derived(
		groupProjectWorkByScenario(listProjectWorkItems(projectId, benchmarks, []), benchmarks).filter((group) => group.approved),
	);
	const archived = $derived(project ? isArchivedProject(project) : false);
	const continueItem = $derived(activity.inProgress[0] ?? null);
	const recentItems = $derived(
		[...activity.inProgress, ...activity.recent].filter((item) => item.id !== continueItem?.id),
	);
	const updatedLabel = $derived(
		project ? formatProjectRelativeTime(project.updatedAt) : "",
	);

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ project: ws }, evals, access, benchmarksAccess] = await Promise.all([
				fetchProject(orgId, projectId),
				listProjectBenchmarks(orgId, projectId),
				fetchQuickCompareAccess(orgId),
				fetchBenchmarksAccess(orgId).catch(() => ({
					enabled: false,
					canRead: false,
					canRun: false,
				})),
			]);
			project = ws;
			benchmarks = evals;
			quickCompareAccess = access;
			benchmarkAccess = benchmarksAccess;
			matches =
				access.enabled && access.canRead
					? await listProjectQuickCompares(orgId, projectId).catch(() => [])
					: [];
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load project";
			project = null;
			benchmarks = [];
			matches = [];
			benchmarkAccess = { enabled: false, canRead: false, canRun: false };
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void projectId;
		void load();
	});
</script>

<div class="card overflow-hidden">
	{#if loading}
		<div class="space-y-3 p-5">
			<div class="h-4 w-24 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
			<div class="h-6 w-1/3 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
			<div class="h-4 w-2/3 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
			<div class="mt-4 h-24 bg-slate-100 dark:bg-gray-800 rounded-xl animate-pulse"></div>
		</div>
	{:else if error}
		<div class="p-5">
			<p class="text-sm text-danger mb-3">{error}</p>
			<button type="button" class="btn btn--secondary text-sm" onclick={load}>Retry</button>
		</div>
	{:else if project}
		<div class="p-5 sm:p-6">
			<div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
				<div class="min-w-0 flex-1 basis-56">
					<h2 class="text-xl font-semibold text-slate-900 dark:text-white">
						<a href={openHref} class="hover:text-brand-700 hover:underline dark:hover:text-brand-300">
							{project.name}
						</a>
					</h2>
					{#if project.description || updatedLabel}
						<p class="mt-1 text-sm text-slate-600 dark:text-slate-400 line-clamp-2">
							{[project.description, updatedLabel && `Updated ${updatedLabel}`].filter(Boolean).join(" · ")}
						</p>
					{/if}
				</div>

				{#if !archived && (canStartMatch || canRunBenchmarks)}
					<div class="flex flex-wrap gap-2" role="group" aria-label="Start work">
						{#if canStartMatch}
							<a
								href={FIND_ROUTES.projectQuickCompareNew(projectId)}
								class="btn {canRunBenchmarks ? 'btn--secondary' : 'btn--primary'} btn--sm whitespace-nowrap"
								title="Compare responses to one prompt"
							>
								<svg class="size-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
									<path stroke-linecap="round" stroke-linejoin="round" d="M7 4v16M7 4 4 7m3-3 3 3m7 13V4m0 16-3-3m3 3 3-3" />
								</svg>
								New Quick Compare
							</a>
						{/if}
						{#if canRunBenchmarks}
							<a
								href={startBenchmarkHref(projectId)}
								class="btn btn--primary btn--sm whitespace-nowrap"
								title="Test models on a labeled dataset"
							>
								<svg class="size-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
									<path stroke-linecap="round" stroke-linejoin="round" d="M12 5v14M5 12h14" />
								</svg>
								New benchmark
							</a>
						{/if}
					</div>
				{/if}
			</div>

			{#if archived}
				<div class="mt-4 rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50/80 dark:bg-gray-900/40 px-4 py-3">
					<p class="text-sm text-slate-700 dark:text-slate-300">
						This project is archived. Historical benchmarks and reports remain available for reference.
					</p>
				</div>
			{/if}

			{#if !continueItem && recentItems.length === 0 && approvals.length === 0 && !archived && (canStartMatch || canRunBenchmarks)}
				<div class="mt-6 rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center dark:border-gray-700">
					<p class="text-sm font-medium text-slate-900 dark:text-white">Start evaluating models for this project</p>
					<p class="mx-auto mt-1 max-w-md text-sm text-slate-600 dark:text-slate-400">
						{#if canStartMatch && canRunBenchmarks}
							Try a Quick Compare to get a feel for models, then benchmark your shortlist on a labeled dataset.
						{:else if canStartMatch}
							Run a Quick Compare to see how models answer the same prompt.
						{:else}
							Benchmark models on a labeled dataset to see which one fits.
						{/if}
					</p>
				</div>
			{/if}

			{#if approvals.length > 0}
				<section class="mt-5" aria-label="Approved models">
					<h3 class="mb-2 text-sm font-semibold">Approved models</h3>
					<ul class="space-y-1 text-sm">
						{#each approvals as group (group.scenarioId ?? "")}
							<li class="flex flex-wrap justify-between gap-x-3">
								<span class="text-slate-600 dark:text-slate-400">{group.label}</span>
								<a class="font-medium hover:underline" href={FIND_ROUTES.projectBenchmarkDetail(projectId, group.approved!.benchmarkId)}>
									{group.approved!.modelName} · {group.approved!.tierLabel}
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if continueItem}
				<section class="mt-5" aria-label="Continue">
					<h3 class="mb-2 text-sm font-semibold">Continue</h3>
					<ul class="overflow-hidden rounded-lg border border-(--card-border)">
						<ProjectActivityRow item={continueItem} showScenario />
					</ul>
				</section>
			{/if}

			{#if recentItems.length > 0}
				<section class="mt-6" aria-label="Recent activity">
					<div class="flex items-baseline justify-between gap-3">
						<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Recent</h3>
						{#if showQuickCompare || showBenchmarks}
							<a class="link text-sm" href={openHref}>View all</a>
						{/if}
					</div>
					<ul class="mt-2 divide-y divide-(--card-border) overflow-hidden rounded-lg border border-(--card-border)">
						{#each recentItems as item (item.id)}
							<ProjectActivityRow {item} showScenario />
						{/each}
					</ul>
				</section>
			{/if}

		</div>
	{/if}
</div>
