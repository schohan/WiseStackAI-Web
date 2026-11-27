<script lang="ts">
	import { championModelLabel } from "../../../find/workspace-home";
	import { selectReadyDatasetVersion, type DatasetDisplay } from "../../../../components/datasets/dataset-display";
	import WorkspaceWorkCard from "../../../../components/find/WorkspaceWorkCard.svelte";
	import WorkspaceWorkOutcome from "../../../../components/find/WorkspaceWorkOutcome.svelte";
	import {
		FIND_ROUTES,
		sortWorkspaceEvaluationViewModels,
		toWorkspaceEvaluationViewModel,
	} from "../../../find";
	import {
		deleteEvaluationDefinition,
		discardEvaluationDraft,
		setEvaluationArchived,
	} from "./evaluation-api";
	import type { WorkspaceEvaluation } from "../../../find";

	interface Props {
		orgId: string;
		workspaceId: string;
		evaluations: WorkspaceEvaluation[];
		canRun?: boolean;
		view?: "active" | "archived";
		onChanged?: () => void;
	}

	let {
		orgId,
		workspaceId,
		evaluations,
		canRun = true,
		view = "active",
		onChanged,
	}: Props = $props();

	let modelNames = $state<Record<string, string>>({});
	let draftDatasets = $state<Record<string, DatasetDisplay>>({});

	$effect(() => {
		let cancelled = false;
		const ids = [...new Set(evaluations.flatMap(({ championSelection }) => championSelection ? [championSelection.modelId] : []))];
		const datasetIds = [...new Set(evaluations.flatMap(({ status, datasetId }) => status === "draft" && datasetId ? [datasetId] : []))];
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

	function draftAction(evaluation: WorkspaceEvaluation) {
		if (!(evaluation.shortlistedModelIds?.length || evaluation.modelIds?.length)) return "Choose models";
		if (!evaluation.datasetId && evaluation.sourceMatch?.unavailableModels?.length) return "Review models";
		const dataset = evaluation.datasetId ? draftDatasets[evaluation.datasetId] : undefined;
		return dataset && selectReadyDatasetVersion(dataset, evaluation.datasetVersion ?? 1) ? "Review run setup" : "Choose dataset";
	}
	let openMenuId = $state<string | null>(null);
	let actingId = $state<string | null>(null);
	let actionError = $state<string | null>(null);

	const views = $derived(
		sortWorkspaceEvaluationViewModels(
			evaluations.map((evaluation) =>
				toWorkspaceEvaluationViewModel(workspaceId, evaluation),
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

	async function archiveEvaluation(evaluation: WorkspaceEvaluation) {
		if (!canRun || actingId) return;
		actingId = evaluation._id;
		actionError = null;
		openMenuId = null;
		try {
			await setEvaluationArchived(orgId, evaluation._id, view !== "archived");
			onChanged?.();
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not update this evaluation";
		} finally {
			actingId = null;
		}
	}

	async function removeEvaluation(evaluation: WorkspaceEvaluation) {
		if (!canRun || actingId) return;
		const isDraft = evaluation.status === "draft" && !evaluation.runs?.length;
		const activeRun = (evaluation.runs ?? []).some(
			(run) => run.status === "queued" || run.status === "running",
		);
		const message = isDraft
			? `Discard “${evaluation.name}”? This draft has not been run and will be permanently removed.`
			: activeRun
				? `Delete “${evaluation.name}”? In-progress runs will be cancelled, and the evaluation will be permanently removed.`
				: `Delete “${evaluation.name}”? This permanently removes the evaluation and its runs.`;
		if (!confirm(message)) return;
		actingId = evaluation._id;
		actionError = null;
		openMenuId = null;
		try {
			if (isDraft) await discardEvaluationDraft(orgId, evaluation._id);
			else await deleteEvaluationDefinition(orgId, evaluation._id);
			onChanged?.();
		} catch (err) {
			actionError =
				err instanceof Error
					? err.message
					: isDraft
						? "Could not discard this evaluation"
						: "Could not delete this evaluation";
		} finally {
			actingId = null;
		}
	}

</script>

<svelte:window onclick={closeMenuFromWindow} onkeydown={closeMenuOnEscape} />

{#if actionError}
	<div role="alert" class="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
		{actionError}
	</div>
{/if}

<ul class="space-y-3">
	{#each views as view (view.evaluation._id)}
		{@const menuOpen = openMenuId === view.evaluation._id}
		{@const runCount = view.runCount}
		{@const hasResult = view.primaryActionLabel === "View results"}
		{@const detailHref = FIND_ROUTES.workspaceEvaluationDetail(workspaceId, view.evaluation._id)}
		{@const baselineId = view.evaluation.championSelection?.modelId}
		{@const baselineName = baselineId ? championModelLabel(view.evaluation) ?? modelNames[baselineId] : undefined}
		<li>
			<WorkspaceWorkCard
				title={view.evaluation.name}
				href={detailHref}
				actionHref={view.primaryActionHref}
				actionLabel={view.primaryActionLabel === "Continue setup" ? draftAction(view.evaluation) : hasResult ? "View latest results" : view.primaryActionLabel === "Open" ? "View evaluation" : view.primaryActionLabel}
				statusLabel={view.statusLabel}
				statusClass={view.statusClass}
				updatedAt={view.updatedAt}
				metadata={[view.modelsLabel, view.datasetLabel]}
				{menuOpen}
				menu={evaluationMenu}
				children={view.activeRunCount || view.attentionLabel || hasResult ? evaluationOutcome : undefined}
				runs={runCount ? runList : undefined}
			/>
			{#snippet evaluationMenu()}
				<div class="relative shrink-0" data-eval-menu>
					<button
						type="button"
						class="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-gray-800 dark:hover:text-slate-200"
						aria-label="Actions for {view.evaluation.name}"
						aria-haspopup="menu"
						aria-expanded={menuOpen}
						aria-controls={menuOpen ? `eval-menu-${view.evaluation._id}` : undefined}
						onclick={() => toggleMenu(view.evaluation._id)}
					>
						<svg class="h-5 w-5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
							<path
								d="M10 3a1.5 1.5 0 110 3 1.5 1.5 0 010-3zM10 8.5a1.5 1.5 0 110 3 1.5 1.5 0 010-3zM11.5 15.5a1.5 1.5 0 10-3 0 1.5 1.5 0 003 0z"
							/>
						</svg>
					</button>
					{#if menuOpen}
						<div
							id="eval-menu-{view.evaluation._id}"
							role="menu"
							class="absolute right-0 z-20 mt-1 w-40 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-800"
						>
							<a
								role="menuitem"
								href={FIND_ROUTES.workspaceEvaluationDetail(workspaceId, view.evaluation._id)}
								class="block px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-gray-700/60"
								onclick={() => (openMenuId = null)}
							>
								Manage
							</a>
							{#if view.secondaryActionLabel && view.secondaryActionHref && canRun && view.evaluation.status !== "archived"}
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
									disabled={actingId === view.evaluation._id}
									onclick={() => archiveEvaluation(view.evaluation)}
								>
									{view.evaluation.status === "archived" ? "Restore" : "Archive"}
								</button>
								<button
									type="button"
									role="menuitem"
									class="block w-full border-t border-slate-100 px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-gray-700 dark:text-red-400 dark:hover:bg-red-950/40"
									disabled={actingId === view.evaluation._id}
									onclick={() => removeEvaluation(view.evaluation)}
								>
									{view.evaluation.status === "draft" ? "Discard" : "Delete"}
								</button>
							{/if}
						</div>
					{/if}
				</div>
			{/snippet}
			{#snippet evaluationOutcome()}
				{#if view.activeRunCount}
					<WorkspaceWorkOutcome label="Run progress" text={`${view.activeRunCount} active ${view.activeRunCount === 1 ? "run" : "runs"}`} />
				{:else if view.attentionLabel}
					<WorkspaceWorkOutcome label="Needs attention" text={view.attentionLabel} />
				{:else if hasResult}
					<WorkspaceWorkOutcome
						label="Results"
						text={view.resultsLabel}
						detail={baselineName ? `Monitoring baseline: ${baselineName}` : undefined}
					/>
				{/if}
			{/snippet}
			{#snippet runList()}
				<a class="block border-t border-(--card-border) px-4 py-2.5 text-sm font-medium text-brand-700 hover:underline sm:px-5 dark:text-brand-300"
					href={`${detailHref}#evaluation-history-title`}>Run history <span class="text-slate-600 dark:text-slate-400">({runCount})</span></a>
			{/snippet}
		</li>
	{/each}
</ul>
