<script lang="ts">
	import WorkspaceActivityRow from "./WorkspaceActivityRow.svelte";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import { listWorkspaceBenchmarks, fetchBenchmarksAccess, type BenchmarksAccess } from "../../lib/features/benchmarks/ui/benchmark-api";
	import {
		FIND_ROUTES,
		isArchivedWorkspace,
		startBenchmarkHref,
		type ScenarioWorkspace,
		type WorkspaceBenchmark,
	} from "../../lib/find";
	import {
		fetchQuickCompareAccess,
		listWorkspaceQuickCompares,
		type QuickCompareAccess,
		type QuickCompareRecord,
	} from "../../lib/quick-compare-api";
	import { workspaceOpenHref } from "../../lib/find/workspace-nav";
	import {
		buildWorkspaceHomeActivity,
		formatWorkspaceRelativeTime,
	} from "../../lib/find/workspace-home";

	interface Props {
		orgId: string;
		workspaceId: string;
	}

	let { orgId, workspaceId }: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let benchmarks = $state<WorkspaceBenchmark[]>([]);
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
	const openHref = $derived(workspaceOpenHref(workspaceId, sectionAccess));
	const activity = $derived(
		buildWorkspaceHomeActivity(workspaceId, benchmarks, showQuickCompare ? matches : []),
	);
	const archived = $derived(workspace ? isArchivedWorkspace(workspace) : false);
	const continueItem = $derived(activity.inProgress[0] ?? null);
	const recentItems = $derived(
		[...activity.inProgress, ...activity.recent].filter((item) => item.id !== continueItem?.id),
	);
	const updatedLabel = $derived(
		workspace ? formatWorkspaceRelativeTime(workspace.updatedAt) : "",
	);

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ workspace: ws }, evals, access, benchmarksAccess] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				listWorkspaceBenchmarks(orgId, workspaceId),
				fetchQuickCompareAccess(orgId),
				fetchBenchmarksAccess(orgId).catch(() => ({
					enabled: false,
					canRead: false,
					canRun: false,
				})),
			]);
			workspace = ws;
			benchmarks = evals;
			quickCompareAccess = access;
			benchmarkAccess = benchmarksAccess;
			matches =
				access.enabled && access.canRead
					? await listWorkspaceQuickCompares(orgId, workspaceId).catch(() => [])
					: [];
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load workspace";
			workspace = null;
			benchmarks = [];
			matches = [];
			benchmarkAccess = { enabled: false, canRead: false, canRun: false };
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void workspaceId;
		void load();
	});
</script>

{#snippet sectionCard(href: string, title: string, body: string)}
	<a
		{href}
		class="group flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 no-underline hover:border-brand-300 dark:border-gray-700 dark:bg-gray-900/40 dark:hover:border-brand-700"
	>
		<span class="min-w-0">
			<span class="block text-sm font-semibold text-slate-900 group-hover:text-brand-700 dark:text-white dark:group-hover:text-brand-300">
				{title}
			</span>
			<span class="mt-1 block text-sm text-slate-600 dark:text-slate-300">{body}</span>
		</span>
		<svg class="mt-0.5 h-4 w-4 shrink-0 text-slate-400 group-hover:text-brand-600" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
			<path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
		</svg>
	</a>
{/snippet}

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
	{:else if workspace}
		<div class="p-5 sm:p-6">
			<div class="min-w-0">
				{#if updatedLabel}
					<p class="text-xs text-slate-500 dark:text-slate-400">Updated {updatedLabel}</p>
				{/if}
				<h2 class="mt-1 text-xl font-semibold text-slate-900 dark:text-white">
					<a href={openHref} class="hover:text-brand-700 hover:underline dark:hover:text-brand-300">
						{workspace.name}
					</a>
				</h2>
				{#if workspace.description}
					<p class="mt-2 text-sm text-slate-600 dark:text-slate-400 line-clamp-2">
						{workspace.description}
					</p>
				{:else}
					<p class="mt-2 text-sm text-slate-500 dark:text-slate-400">
						Run a Quick Compare across models, or benchmark them on a labeled dataset.
					</p>
				{/if}
			</div>

			{#if archived}
				<div class="mt-4 rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50/80 dark:bg-gray-900/40 px-4 py-3">
					<p class="text-sm text-slate-700 dark:text-slate-300">
						This workspace is archived. Historical benchmarks and reports remain available for reference.
					</p>
				</div>
			{/if}

			{#if !archived && (canStartMatch || canRunBenchmarks)}
				<section class="mt-4 grid gap-2 sm:grid-cols-2" aria-label="Start work">
					{#if canStartMatch}
						{@render sectionCard(FIND_ROUTES.workspaceQuickCompareNew(workspaceId), "New Quick Compare", "Compare responses to one prompt.")}
					{/if}
					{#if canRunBenchmarks}
						{@render sectionCard(startBenchmarkHref(workspaceId), "New benchmark", "Test models on a labeled dataset.")}
					{/if}
				</section>
			{/if}

			{#if continueItem}
				<section class="mt-5" aria-label="Continue">
					<h3 class="mb-2 text-sm font-semibold">Continue</h3>
					<ul class="overflow-hidden rounded-lg border border-(--card-border)">
						<WorkspaceActivityRow item={continueItem} />
					</ul>
				</section>
			{/if}

			{#if recentItems.length > 0}
				<section class="mt-6" aria-label="Recent activity">
					<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Recent</h3>
					<ul class="mt-2 divide-y divide-(--card-border) overflow-hidden rounded-lg border border-(--card-border)">
						{#each recentItems as item (item.id)}
							<WorkspaceActivityRow {item} />
						{/each}
					</ul>
				</section>
			{/if}

			{#if showQuickCompare || showBenchmarks}
				<div class="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-sm font-medium text-brand-700 dark:text-brand-300">
					{#if showBenchmarks}<a class="hover:underline" href={FIND_ROUTES.workspaceBenchmarks(workspaceId)}>All benchmarks</a>{/if}
					{#if showQuickCompare}<a class="hover:underline" href={FIND_ROUTES.workspaceQuickCompare(workspaceId)}>All Quick Compares</a>{/if}
				</div>
			{/if}

		</div>
	{/if}
</div>
