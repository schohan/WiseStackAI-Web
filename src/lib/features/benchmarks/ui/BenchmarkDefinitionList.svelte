<script lang="ts">
	import { approvedModelModelLabel } from "../../../find/project-home";
	import { selectReadyDatasetVersion, type DatasetDisplay } from "../../../../components/datasets/dataset-display";
	import ProjectWorkRow from "../../../../components/find/ProjectWorkRow.svelte";
	import ProjectWorkRows from "../../../../components/find/ProjectWorkRows.svelte";
	import {
		FIND_ROUTES,
		sortProjectBenchmarkViewModels,
		toProjectBenchmarkViewModel,
	} from "../../../find";
	import {
		deleteBenchmarkDefinition,
		discardBenchmarkDraft,
		setBenchmarkArchived,
	} from "./benchmark-api";
	import type { ProjectBenchmark } from "../../../find";

	interface Props {
		orgId: string;
		projectId: string;
		benchmarks: ProjectBenchmark[];
		canRun?: boolean;
		view?: "active" | "archived";
		onChanged?: () => void;
	}

	let {
		orgId,
		projectId,
		benchmarks,
		canRun = true,
		view = "active",
		onChanged,
	}: Props = $props();

	let modelNames = $state<Record<string, string>>({});
	let draftDatasets = $state<Record<string, DatasetDisplay>>({});

	$effect(() => {
		let cancelled = false;
		const ids = [...new Set(benchmarks.flatMap(({ approvedModel }) => approvedModel ? [approvedModel.modelId] : []))];
		const datasetIds = [...new Set(benchmarks.flatMap(({ status, datasetId }) => status === "draft" && datasetId ? [datasetId] : []))];
		void Promise.all(ids.map(async (id) => {
			try {
				const res = await fetch(`/api/models/${id}`);
				if (res.ok) return [id, (await res.json() as {model: {displayName: string}}).model.displayName] as const;
			} catch { /* A recorded model name can still be shown. */ }
			return null;
		})).then((entries) => {
			if (!cancelled) modelNames = Object.fromEntries(entries.filter((entry) => entry != null));
		});
		void Promise.all(datasetIds.map(async (id) => {
			try {
				const res = await fetch(`/api/orgs/${orgId}/datasets/${id}`);
				if (res.ok) return [id, (await res.json() as {dataset: DatasetDisplay}).dataset] as const;
			} catch { /* The wizard also checks whether the saved version is ready. */ }
			return null;
		})).then((entries) => {
			if (!cancelled) draftDatasets = Object.fromEntries(entries.filter((entry) => entry != null));
		});
		return () => { cancelled = true; };
	});

	function draftAction(benchmark: ProjectBenchmark) {
		if (!(benchmark.shortlistedModelIds?.length || benchmark.modelIds?.length)) return "Choose models";
		if (!benchmark.datasetId && benchmark.sourceMatch?.unavailableModels?.length) return "Review models";
		const dataset = benchmark.datasetId ? draftDatasets[benchmark.datasetId] : undefined;
		return dataset && selectReadyDatasetVersion(dataset, benchmark.datasetVersion ?? 1) ? "Review run setup" : "Choose dataset";
	}
	let openMenuId = $state<string | null>(null);
	let actingId = $state<string | null>(null);
	let actionError = $state<string | null>(null);

	const views = $derived(
		sortProjectBenchmarkViewModels(
			benchmarks.map((benchmark) =>
				toProjectBenchmarkViewModel(projectId, benchmark),
			),
		),
	);

	function toggleMenu(id: string) {
		openMenuId = openMenuId === id ? null : id;
	}

	function closeMenuFromWindow(event: MouseEvent) {
		const target = event.target;
		if (target instanceof Element && target.closest("[data-eval-menu]")) return;
		openMenuId = null;
	}

	function closeMenuOnEscape(event: KeyboardEvent) {
		if (event.key === "Escape") openMenuId = null;
	}

	async function archiveBenchmark(benchmark: ProjectBenchmark) {
		if (!canRun || actingId) return;
		actingId = benchmark._id;
		actionError = null;
		openMenuId = null;
		try {
			await setBenchmarkArchived(orgId, benchmark._id, view !== "archived");
			onChanged?.();
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not update this benchmark";
		} finally {
			actingId = null;
		}
	}

	async function removeBenchmark(benchmark: ProjectBenchmark) {
		if (!canRun || actingId) return;
		const isDraft = benchmark.status === "draft" && !benchmark.runs?.length;
		const activeRun = (benchmark.runs ?? []).some(
			(run) => run.status === "queued" || run.status === "running",
		);
		const message = isDraft
			? `Discard “${benchmark.name}”? This draft has not been run and will be permanently removed.`
			: activeRun
				? `Delete “${benchmark.name}”? In-progress runs will be cancelled, and the benchmark will be permanently removed.`
				: `Delete “${benchmark.name}”? This permanently removes the benchmark and its runs.`;
		if (!confirm(message)) return;
		actingId = benchmark._id;
		actionError = null;
		openMenuId = null;
		try {
			if (isDraft) await discardBenchmarkDraft(orgId, benchmark._id);
			else await deleteBenchmarkDefinition(orgId, benchmark._id);
			onChanged?.();
		} catch (err) {
			actionError =
				err instanceof Error
					? err.message
					: isDraft
						? "Could not discard this benchmark"
						: "Could not delete this benchmark";
		} finally {
			actingId = null;
		}
	}

</script>

<svelte:window onclick={closeMenuFromWindow} onkeydown={closeMenuOnEscape} />

{#if actionError}
	<div role="alert" class="notice notice--danger mb-3 px-3 py-2 text-sm">
		{actionError}
	</div>
{/if}

<ProjectWorkRows label="Benchmark" outcomeHeading="Results">
	{#each views as view (view.benchmark._id)}
		{@const menuOpen = openMenuId === view.benchmark._id}
		{@const runCount = view.runCount}
		{@const hasResult = view.primaryActionLabel === "View results"}
		{@const detailHref = FIND_ROUTES.projectBenchmarkDetail(projectId, view.benchmark._id)}
		{@const baselineId = view.benchmark.approvedModel?.modelId}
		{@const baselineName = baselineId ? approvedModelModelLabel(view.benchmark) ?? modelNames[baselineId] : undefined}
		{@const isDraft = view.benchmark.status === "draft"}
		{@const attention = isDraft ? null : view.attentionLabel}
		<ProjectWorkRow
			title={view.benchmark.name}
			href={detailHref}
			subtitle={[view.modelsLabel, view.datasetLabel, runCount ? `${runCount} ${runCount === 1 ? "run" : "runs"}` : null].filter(Boolean).join(" · ")}
			status={view.statusLabel === "Active" || view.activeRunCount ? null : { label: view.statusLabel, class: view.statusClass }}
			outcome={hasResult ? view.resultsLabel : null}
			outcomeDetail={baselineName ? `Approved: ${baselineName}` : null}
			next={view.activeRunCount
				? { label: `${view.activeRunCount} ${view.activeRunCount === 1 ? "run" : "runs"} in progress`, tone: "info", href: view.primaryActionHref }
				: isDraft
					? { label: draftAction(view.benchmark), tone: "warning", href: view.primaryActionHref }
					: attention
						? { label: attention, tone: "warning", href: view.primaryActionHref }
						: view.benchmark.approvedModel
							? { label: "Approved", tone: "success" }
							: hasResult
								? { label: "View results", tone: "neutral", href: view.primaryActionHref }
								: null}
			updatedAt={view.updatedAt}
			{menuOpen}
			menu={benchmarkMenu}
		/>
			{#snippet benchmarkMenu()}
				<div class="relative shrink-0" data-eval-menu>
					<button
						type="button"
						class="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-gray-800 dark:hover:text-slate-200"
						aria-label="Actions for {view.benchmark.name}"
						aria-haspopup="menu"
						aria-expanded={menuOpen}
						aria-controls={menuOpen ? `eval-menu-${view.benchmark._id}` : undefined}
						onclick={() => toggleMenu(view.benchmark._id)}
					>
						<svg class="h-5 w-5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
							<path
								d="M10 3a1.5 1.5 0 110 3 1.5 1.5 0 010-3zM10 8.5a1.5 1.5 0 110 3 1.5 1.5 0 010-3zM11.5 15.5a1.5 1.5 0 10-3 0 1.5 1.5 0 003 0z"
							/>
						</svg>
					</button>
					{#if menuOpen}
						<div
							id="eval-menu-{view.benchmark._id}"
							role="menu"
							class="absolute right-0 z-20 mt-1 w-48 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-800"
						>
							<a
								role="menuitem"
								href={FIND_ROUTES.projectBenchmarkDetail(projectId, view.benchmark._id)}
								class="block px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-gray-700/60"
								onclick={() => (openMenuId = null)}
							>
								Manage
							</a>
							{#if hasResult}
								<a role="menuitem" href={view.primaryActionHref} class="block px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-gray-700/60" onclick={() => (openMenuId = null)}>
									View latest results
								</a>
							{/if}
							{#if runCount}
								<a role="menuitem" href={`${detailHref}#benchmark-history-title`} class="block px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-gray-700/60" onclick={() => (openMenuId = null)}>
									Run history ({runCount})
								</a>
							{/if}
							{#if view.secondaryActionLabel && view.secondaryActionHref && canRun && view.benchmark.status !== "archived"}
								<a
									role="menuitem"
									href={view.secondaryActionHref}
									class="block px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-gray-700/60"
									onclick={() => (openMenuId = null)}
								>
									{view.secondaryActionLabel}
								</a>
							{/if}
							{#if canRun}
								<button
									type="button"
									role="menuitem"
									class="block w-full px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:text-slate-200 dark:hover:bg-gray-700/60"
									disabled={actingId === view.benchmark._id}
									onclick={() => archiveBenchmark(view.benchmark)}
								>
									{view.benchmark.status === "archived" ? "Restore" : "Archive"}
								</button>
								<button
									type="button"
									role="menuitem"
									class="block w-full border-t border-slate-100 px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-gray-700 dark:text-red-400 dark:hover:bg-red-950/40"
									disabled={actingId === view.benchmark._id}
									onclick={() => removeBenchmark(view.benchmark)}
								>
									{view.benchmark.status === "draft" ? "Discard" : "Delete"}
								</button>
							{/if}
						</div>
					{/if}
				</div>
			{/snippet}
	{/each}
</ProjectWorkRows>
