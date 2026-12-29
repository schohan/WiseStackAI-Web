<script lang="ts">
	import CreditAction from "../../../../components/shared/CreditAction.svelte";
	import { refreshCreditBalance } from "../../billing/workflows/accounts/credit-balance-events";
	import { tick } from "svelte";
	import FindModelsProjectLayout from "../../../../components/find/FindModelsProjectLayout.svelte";
	import DriftWatchPanel from "../../../../components/find/DriftWatchPanel.svelte";
	import BenchmarkSchedulePanel from "./BenchmarkSchedulePanel.svelte";
	import DecisionWithoutBenchmarkView from "./DecisionWithoutBenchmarkView.svelte";
	import ConfirmDialog from "../../../../components/ui/ConfirmDialog.svelte";
	import { benchmarkStanding, STANDING_BADGE } from "./benchmark-standing";
	import { TONE_BADGE } from "../../../find/project-tab-views";
	import { benchmarkMetricLabel } from "./metric-labels";
	import {
		FIND_ROUTES,
		toRunViewModel,
	} from "../../../find";
	import {
		approvedModelModelLabel,
		approvedModelTierLabel,
		formatProjectHomeDate,
		formatProjectRelativeTime,
	} from "../../../find/project-home";
	import {
		cancelBenchmarkRun,
		copyBenchmark,
		createBenchmarkRun,
		deleteBenchmarkDefinition,
		discardBenchmarkDraft,
		fetchBenchmarkDefinition,
		listBenchmarkRuns,
		setBenchmarkArchived,
		updateBenchmarkDraft,
	} from "./benchmark-api";
	import { getPromptTemplate } from "../../../prompt-template-api";
	import { benchmarkRunRecordToProjectRun } from "./benchmark-mapper";
	import { fetchProject } from "../../../find/project-api";
	import type { ProjectBenchmark, ProjectBenchmarkRun } from "../../../find";
	import {
		isActiveRunStatus,
		progressPercent,
		startBenchmarkRunPolling,
	} from "./benchmark-poll";

	interface Props {
		orgId: string;
		projectId: string;
		definitionId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		canRun?: boolean;
	}

	let {
		orgId,
		projectId,
		definitionId,
		activeTeamId,
		activeTeamName,
		canRun = true,
	}: Props = $props();

	let projectName = $state<string | undefined>(undefined);
	let definition = $state<ProjectBenchmark | null>(null);
	let runs = $state<ProjectBenchmarkRun[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let actionLoading = $state(false);
	let actionError = $state<string | null>(null);
	let copying = $state(false);
	let initialHistoryLinkHandled = false;
	let datasets = $state<Record<string, DatasetDetails>>({});
	let catalogModelNames = $state<Record<string, string>>({});
	/** Name and latest version of the benchmark's chosen prompt. */
	let promptInfo = $state<{ templateId: string; name: string; latest: number } | null>(null);
	let promptInfoError = $state(false);
	let promptUpdating = $state(false);

	interface DatasetDetails {
		name: string;
		versions?: { version: number; sampleCount: number }[];
	}
	/** Non-reactive handles so polling restarts don't trigger effects. */
	let pollStops: Array<() => void> = [];

	const breadcrumbTrail = $derived([
		{ label: "Model Comparison", href: FIND_ROUTES.project(projectId) },
		{ label: definition?.name ?? "Dataset test" },
	]);
	const draftHref = $derived(FIND_ROUTES.projectDatasetTestNew(projectId, { benchmarkId: definitionId }));
	const modelIds = $derived(definition ? configuredModelIds(definition) : []);
	const metrics = $derived(definition?.defaultConfig?.metrics ?? []);
	const dataset = $derived(definition?.datasetId ? datasets[definition.datasetId] : undefined);
	const datasetExampleCount = $derived(exampleCount(definition?.datasetId, definition?.datasetVersion));

	const isDraft = $derived(definition?.status === "draft");
	/** Setup a run needs that this benchmark lacks, in setup order. */
	const missingSetup = $derived.by(() => {
		if (!definition) return [];
		const missing: string[] = [];
		if (!modelIds.length) missing.push("models");
		if (!definition.datasetId || !definition.datasetVersion) missing.push("a dataset");
		if (!metrics.length) missing.push("metrics");
		return missing;
	});

	const activeRuns = $derived(
		runs.filter((run) => isActiveRunStatus(run.status)),
	);
	const rerunBlocked = $derived(activeRuns.length > 0);
	const canStartRun = $derived(canRun && !rerunBlocked && definition?.status !== "archived"
		&& Boolean(definition?.datasetId && definition.datasetVersion && modelIds.length && metrics.length));

	/** Stable key — only changes when the set of active run ids changes, not on progress ticks. */
	const activeRunIdsKey = $derived(
		activeRuns
			.map((r) => r._id)
			.sort()
			.join(","),
	);

	const runViews = $derived(
		runs.map((run, index) =>
			toRunViewModel(projectId, definitionId, run, runs.length - index),
		),
	);

	const liveRunViews = $derived(runViews.filter(({ run }) => isActiveRunStatus(run.status)));
	const history = $derived(runViews.filter(({ run }) => !isActiveRunStatus(run.status)));

	/** Newest completed run. Run lists are ordered newest first. */
	const latestCompleted = $derived(history.find(({ run }) => run.status === "completed"));
	const completedRun = $derived(latestCompleted?.run ?? null);

	const driftSavedModel = $derived.by(() => {
		const selection = definition?.approvedModel;
		if (!definition || !selection) return undefined;
		// Accepting a model from a run writes the same selection to the run and its definition.
		const source = runViews.find(({ run }) => run.approvedModel?.modelId === selection.modelId
			&& run.approvedModel.acceptedAt === selection.acceptedAt);
		const savedOn = formatProjectHomeDate(selection.acceptedAt);
		return {
			tierLabel: approvedModelTierLabel(selection.tier),
			modelName: source?.run.modelSnapshots?.find(({ modelId }) => modelId === selection.modelId)?.displayName
				?? approvedModelModelLabel(definition) ?? lookupModelName(selection.modelId),
			savedAtLabel: savedOn || null,
			sourceRun: source ? { label: `Dataset test ${source.runNumber}`, href: source.primaryActionHref } : undefined,
		};
	});

	const standing = $derived(definition ? benchmarkStanding(definition, runs, missingSetup) : null);
	const badge = $derived(standing ? STANDING_BADGE[standing.kind] : null);
	/** The watch panel also opens a drift alert linked with `?driftAlert=`, approved or not. */
	let linkedDriftAlert = $state(false);
	const facts = $derived.by(() => {
		if (!definition) return "";
		const parts = [
			modelIds.length ? `${modelIds.length} ${modelIds.length === 1 ? "model" : "models"}` : null,
			dataset ? `${dataset.name} v${definition.datasetVersion ?? 1}` : null,
			runs.length ? `${runs.length} ${runs.length === 1 ? "run" : "runs"}` : null,
			`updated ${formatProjectRelativeTime(definition.updatedAt)}`,
		];
		return parts.filter(Boolean).join(" · ");
	});
	let confirmingDelete = $state(false);
	let moreMenu = $state<HTMLDetailsElement>();

	/** Close the ⋯ menu, then act. */
	function fromMenu(action: () => unknown) {
		if (moreMenu) moreMenu.open = false;
		void action();
	}
	const discarding = $derived(definition?.status === "draft" && runs.length === 0);

	function runNumberOf(runId: string | undefined) {
		return runViews.find(({ run }) => run._id === runId)?.runNumber;
	}

	function runResultsHref(runId: string) {
		return FIND_ROUTES.projectBenchmarkRunResults(projectId, definitionId, runId);
	}

	/** A run's headline score: the first metric of the benchmark, as a percentage when it is a share. */
	function leaderScore(scores: Record<string, number>) {
		const metric = metrics.find((id) => typeof scores[id] === "number") ?? Object.keys(scores)[0];
		if (!metric) return null;
		const value = scores[metric]!;
		return `${metricLabel(metric)} ${value <= 1 ? `${(value * 100).toFixed(1)}%` : value.toFixed(2)}`;
	}

	async function load() {
		loading = true;
		error = null;
		try {
			const [def, runList] = await Promise.all([
				fetchBenchmarkDefinition(orgId, definitionId),
				listBenchmarkRuns(orgId, definitionId),
			]);
			if (def.kind === "run" && def.definitionId) {
				window.location.href = FIND_ROUTES.projectBenchmarkRunResults(
					projectId,
					def.definitionId,
					def._id,
				);
				return;
			}
			const [datasetDetails, modelNames] = await loadSetupDetails(def, runList);
			datasets = datasetDetails;
			catalogModelNames = modelNames;
			definition = def;
			runs = runList;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load the dataset test";
		} finally {
			loading = false;
			if (!initialHistoryLinkHandled && definition && window.location.hash === "#benchmark-history-title") {
				initialHistoryLinkHandled = true;
				await tick();
				document.getElementById("benchmark-history-title")?.scrollIntoView();
			}
		}
	}

	function configuredModelIds(benchmark: ProjectBenchmark) {
		return benchmark.shortlistedModelIds?.length ? benchmark.shortlistedModelIds : benchmark.modelIds ?? [];
	}

	function exampleCount(datasetId?: string, version?: number) {
		return datasetId ? datasets[datasetId]?.versions?.find((item) => item.version === version)?.sampleCount : undefined;
	}

	function examplesLabel(count: number) {
		return `${count} dataset ${count === 1 ? "example" : "examples"}`;
	}

	const metricLabel = benchmarkMetricLabel;

	function benchmarkDescription(description?: string) {
		// Earlier example copies included these instructions in the saved description.
		const setupInstructions = "This copy keeps the example results. Change the dataset or models, then run it when you want a new result.";
		return description?.trimEnd().endsWith(setupInstructions)
			? description.trimEnd().slice(0, -setupInstructions.length).trimEnd()
			: description;
	}

	function lookupModelName(modelId: string) {
		return catalogModelNames[modelId] ?? runs.flatMap((run) => run.modelSnapshots ?? [])
			.find((snapshot) => snapshot.modelId === modelId)?.displayName;
	}

	async function loadSetupDetails(benchmark: ProjectBenchmark, runList: ProjectBenchmarkRun[]) {
		const datasetIds = new Set([benchmark.datasetId, ...runList.map((run) => run.datasetId)]);
		const ids = new Set([...configuredModelIds(benchmark), benchmark.approvedModel?.modelId]);
		return Promise.all([
			loadMetadata(datasetIds, async (id) => {
				const response = await fetch(`/api/orgs/${orgId}/datasets/${id}`);
				if (response.ok) return (await response.json() as { dataset: DatasetDetails }).dataset;
			}),
			loadMetadata(ids, async (id) => {
				const response = await fetch(`/api/models/${id}`);
				if (response.ok) return (await response.json() as { model: { displayName: string } }).model?.displayName;
			}),
		]);
	}

	async function loadMetadata<T>(ids: Set<string | undefined>, read: (id: string) => Promise<T | undefined>) {
		const entries = await Promise.all([...ids].filter((id): id is string => Boolean(id)).map(async (id) => {
			const value = await read(id).catch(() => undefined);
			return value === undefined ? [] : [[id, value] as const];
		}));
		return Object.fromEntries(entries.flat());
	}

	$effect(() => {
		const templateId = definition?.promptChoice?.templateId;
		promptInfo = null;
		promptInfoError = false;
		if (!templateId) return;
		void getPromptTemplate(orgId, templateId)
			.then((prompt) => {
				if (definition?.promptChoice?.templateId === templateId) {
					promptInfo = { templateId, name: prompt.name, latest: prompt.version };
				}
			})
			.catch(() => {
				promptInfoError = true;
			});
	});

	/** Move the benchmark to the prompt's latest version; later runs send it. */
	async function useLatestPrompt() {
		const choice = definition?.promptChoice;
		if (!canRun || !definition || !choice || !promptInfo || promptUpdating) return;
		promptUpdating = true;
		actionError = null;
		const next = { templateId: choice.templateId, version: promptInfo.latest };
		try {
			await updateBenchmarkDraft(orgId, definitionId, { promptChoice: next });
			definition = { ...definition, promptChoice: next };
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not change the prompt version";
		} finally {
			promptUpdating = false;
		}
	}

	async function handleCopy() {
		if (!canRun || actionLoading || copying) return;
		copying = true;
		actionError = null;
		try {
			const draft = await copyBenchmark(orgId, projectId, definitionId);
			window.location.href = FIND_ROUTES.projectDatasetTestNew(projectId, { benchmarkId: draft._id });
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not copy this dataset test";
			copying = false;
		}
	}

	function stopAllPolling() {
		for (const stop of pollStops) stop();
		pollStops = [];
	}

	function applyRunUpdate(
		runId: string,
		updated: Record<string, unknown> & { status: string },
	) {
		runs = runs.map((r) =>
			r._id === runId
				? {
						...r,
						status: String(updated.status),
						errorMessage:
							typeof updated.errorMessage === "string" && updated.errorMessage.trim()
								? updated.errorMessage
								: undefined,
						progress:
							updated.progress &&
							typeof (updated.progress as { completed: number }).completed === "number"
								? {
										completed: (updated.progress as { completed: number }).completed,
										total: (updated.progress as { total: number }).total,
									}
								: r.progress,
						summary:
							updated.summary && typeof updated.summary === "object"
								? (benchmarkRunRecordToProjectRun(updated).summary ?? r.summary)
								: r.summary,
						updatedAt: String(updated.updatedAt ?? r.updatedAt),
						startedAt: updated.startedAt
							? String(updated.startedAt)
							: r.startedAt,
						completedAt: updated.completedAt
							? String(updated.completedAt)
							: r.completedAt,
					}
				: r,
		);
	}

	function startPollingRunIds(runIds: string[]) {
		stopAllPolling();
		if (runIds.length === 0) return;

		for (const runId of runIds) {
			const stop = startBenchmarkRunPolling(orgId, runId, (updated) => {
				applyRunUpdate(runId, updated);
			});
			pollStops.push(stop);
		}
	}

	async function handleArchive() {
		if (!definition || !canRun) return;
		actionLoading = true;
		actionError = null;
		try {
			definition = await setBenchmarkArchived(
				orgId,
				definitionId,
				definition.status !== "archived",
			);
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not update this dataset test";
		} finally {
			actionLoading = false;
		}
	}

	async function handleDelete() {
		if (!definition || !canRun) return;
		const isDraft = discarding;
		actionLoading = true;
		actionError = null;
		try {
			if (isDraft) await discardBenchmarkDraft(orgId, definitionId);
			else await deleteBenchmarkDefinition(orgId, definitionId);
			window.location.href = FIND_ROUTES.project(projectId);
		} catch (err) {
			confirmingDelete = false;
			actionError =
				err instanceof Error
					? err.message
					: isDraft
						? "Could not discard this dataset test"
						: "Could not delete this dataset test";
			actionLoading = false;
		}
	}

	async function handleRerun() {
		if (!canStartRun || actionLoading || copying) return;
		actionLoading = true;
		actionError = null;
		try {
			await createBenchmarkRun(orgId, definitionId, {
				trigger: runs.length ? "manual_rerun" : "initial",
			});
			void refreshCreditBalance();
			await load();
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Failed to start re-run";
		} finally {
			actionLoading = false;
		}
	}

	async function handleCancelRun(runId: string) {
		if (!canRun || actionLoading) return;
		actionLoading = true;
		actionError = null;
		try {
			await cancelBenchmarkRun(orgId, runId);
			await load();
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Failed to cancel run";
		} finally {
			actionLoading = false;
		}
	}

	async function handleDriftWatchUpdated() {
		try {
			definition = await fetchBenchmarkDefinition(orgId, definitionId);
		} catch {
			// ignore refresh errors
		}
	}

	$effect(() => {
		linkedDriftAlert = new URLSearchParams(window.location.search).has("driftAlert");
	});

	$effect(() => {
		orgId;
		projectId;
		definitionId;
		void load();
		return () => stopAllPolling();
	});

	$effect(() => {
		if (loading) return;
		const key = activeRunIdsKey;
		if (!key) {
			stopAllPolling();
			return;
		}
		startPollingRunIds(key.split(","));
		return () => stopAllPolling();
	});

	function onProjectNameChange(name: string) {
		projectName = name;
	}

	$effect(() => {
		void fetchProject(orgId, projectId)
			.then(({ project }) => {
				projectName = project.name;
			})
			.catch(() => {
				projectName = undefined;
			});
	});
</script>

<FindModelsProjectLayout
	{orgId}
	{projectId}
	{activeTeamId}
	{activeTeamName}
	{projectName}
	{breadcrumbTrail}
	onProjectNameChange={onProjectNameChange}
>

	{#if loading}
		<p role="status" class="text-sm text-ink-muted">Loading dataset test…</p>
	{:else if error}
		<div class="notice notice--danger" role="alert">
			{error}
			<button type="button" class="ml-2 font-medium underline" onclick={load}>Retry</button>
		</div>
	{:else if definition && definition.kind === "decision"}
		<h1 class="page-title mb-5 wrap-anywhere">{definition.name}</h1>
		<DecisionWithoutBenchmarkView {orgId} {projectId} decision={definition} onchanged={() => void load()} />
	{:else if definition && standing && badge}
		{@const description = benchmarkDescription(definition.description)}
		<header class="mb-5 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
			<div class="min-w-0 flex-1 basis-60">
				<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
					<h1 class="page-title wrap-anywhere">{definition.name}</h1>
					<span class="badge {TONE_BADGE[badge.tone]}">{badge.label}</span>
				</div>
				<p class="mt-1 text-sm text-ink-subtle">{facts}</p>
				{#if description}
					<p class="mt-1 max-w-2xl wrap-anywhere text-sm text-ink-muted">{description}</p>
				{/if}
			</div>
			{#if canRun}
				<div class="flex flex-wrap items-start gap-2">
					{#if canStartRun && runs.length > 0 && standing.kind !== "failed"}
						<button aria-busy={actionLoading} type="button" class="btn btn--secondary" disabled={actionLoading || copying} onclick={handleRerun}>
							{actionLoading ? "Starting…" : "Run again"}
						</button>
					{/if}
					<details class="relative" bind:this={moreMenu}>
						<summary class="btn btn--secondary btn--icon list-none" aria-label="More actions">
							<svg class="size-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
								<circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" />
							</svg>
						</summary>
						<div class="menu-panel absolute right-0 mt-1 w-56">
							{#if !isDraft}
								<button aria-busy={copying} type="button" class="menu-item" disabled={actionLoading || copying} onclick={() => fromMenu(handleCopy)}>
									{copying ? "Creating draft…" : "Copy to a new test"}
								</button>
							{/if}
							<button type="button" class="menu-item" disabled={actionLoading || copying} onclick={() => fromMenu(handleArchive)}>
								{definition.status === "archived" ? "Restore" : "Archive"}
							</button>
							<button type="button" class="menu-item menu-item--danger border-t border-line" disabled={actionLoading || copying} onclick={() => fromMenu(() => (confirmingDelete = true))}>
								{discarding ? "Discard draft" : "Delete"}
							</button>
						</div>
					</details>
				</div>
			{/if}
		</header>

		{#if actionError}
			<div role="alert" class="notice notice--danger mb-4">
				{actionError}
				{#if actionError.toLowerCase().includes("credit")}
					<a href="/app/settings/billing" class="link ml-1">Add credits</a>
				{/if}
			</div>
		{/if}

		<!-- Where it stands: one state, with its one main action. -->
		{@const waitsOnReader = ["draft", "failed", "changes", "results", "ready"].includes(standing.kind)}
		<section class="panel mb-6 {waitsOnReader ? 'panel--accent' : ''}" aria-labelledby="standing-title">
			<p class="eyebrow {waitsOnReader ? 'eyebrow--accent' : ''}">Where it stands</p>
			{#if standing.kind === "archived"}
				<h2 id="standing-title" class="section-title">Archived</h2>
				<p class="mt-1 text-sm text-ink-muted">This dataset test is archived, so it isn't in the active list. Restore it to run it again.</p>
				{#if canRun}
					<button type="button" class="btn btn--secondary mt-3" disabled={actionLoading} onclick={handleArchive}>Restore</button>
				{/if}
			{:else if standing.kind === "draft"}
				<h2 id="standing-title" class="section-title">Setup isn't finished</h2>
				<p class="mt-1 text-sm text-ink-muted">
					{#if standing.missing.length}
						Add {new Intl.ListFormat("en", { type: "conjunction" }).format(standing.missing)} to run this test.
					{:else}
						Everything a run needs is set. Review the setup and start the first run.
					{/if}
				</p>
				{#if canRun}
					<a href={draftHref} class="btn btn--primary mt-3">Continue setup</a>
				{/if}
			{:else if standing.kind === "running"}
				<h2 id="standing-title" class="section-title">{standing.runs.length === 1 ? "A run is in progress" : `${standing.runs.length} runs are in progress`}</h2>
				<ul class="mt-3 space-y-3">
					{#each liveRunViews as { run, runNumber, statusClass, statusLabel, triggerLabel, dateLabel } (run._id)}
						{@const percent = progressPercent(run.progress)}
						<li class="rounded-lg border border-line bg-surface p-3 sm:p-4">
							<div class="flex flex-wrap items-start justify-between gap-3">
								<div class="min-w-0">
									<div class="flex flex-wrap items-center gap-2">
										<h3 class="text-sm font-semibold text-ink">Dataset test {runNumber}</h3>
										<span class="badge {statusClass}" role="status">{statusLabel}</span>
									</div>
									<p class="mt-1 text-xs text-ink-subtle">{triggerLabel} · {dateLabel}</p>
								</div>
								{#if canRun}
									<button type="button" class="btn btn--secondary btn--sm" aria-label={`Cancel dataset test ${runNumber}`} disabled={actionLoading} onclick={() => handleCancelRun(run._id)}>
										Cancel run
									</button>
								{/if}
							</div>
							{#if run.status === "running" && percent != null && run.progress}
								<div class="mt-3 flex flex-wrap justify-between gap-2 text-sm text-ink-muted">
									<p>{run.progress.completed} of {run.progress.total} executions processed</p>
									<p class="font-medium tabular-nums">{percent}%</p>
								</div>
								<div class="meter mt-1.5" role="progressbar" aria-label={`Dataset test ${runNumber} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
									<span class="meter-fill" style="width: {Math.max(percent, 0)}%"></span>
								</div>
							{:else}
								<p class="mt-3 text-sm text-ink-muted">{run.status === "queued" ? "Waiting to start" : "Waiting for the first progress update"}</p>
							{/if}
							{#if run.errorMessage}
								<div class="notice notice--warning mt-3 flex flex-wrap items-center justify-between gap-2">
									<p role="status" class="min-w-0 break-words">{run.errorMessage}</p>
									<button type="button" class="btn btn--secondary btn--sm" disabled={actionLoading} onclick={load}>Refresh progress</button>
								</div>
							{/if}
						</li>
					{/each}
				</ul>
			{:else if standing.kind === "failed"}
				{@const failed = runViews.find(({ run }) => run._id === standing.run._id)}
				<h2 id="standing-title" class="section-title">Dataset test {failed?.runNumber} failed</h2>
				<p class="mt-1 break-words text-sm text-ink-muted">{failed?.failureMessage}</p>
				<div class="mt-3 flex flex-wrap items-center gap-3">
					{#if canStartRun}
						<button aria-busy={actionLoading} type="button" class="btn btn--primary" disabled={actionLoading || copying} onclick={handleRerun}>
							{actionLoading ? "Starting…" : "Run again"}
						</button>
					{/if}
					{#if failed?.failureNeedsCredits}
						<span class="text-sm"><CreditAction {orgId} {projectId} /></span>
					{/if}
				</div>
			{:else if standing.kind === "awaiting" || standing.kind === "changes"}
				{@const number = runNumberOf(standing.runId)}
				<h2 id="standing-title" class="section-title">
					{standing.kind === "awaiting" ? "Waiting for approval" : "Changes requested"}:
					{lookupModelName(standing.proposal.modelId) ?? "a model"}
					<span class="font-normal text-ink-muted">· {approvedModelTierLabel(standing.proposal.tier)}</span>
				</h2>
				<p class="mt-1 text-sm text-ink-muted">
					Submitted {formatProjectHomeDate(standing.proposal.proposedAt)}{number ? ` from dataset test ${number}` : ""}.
					{standing.kind === "awaiting"
						? "Someone with approval rights reviews it on the run's results; once approved it becomes the model you watch."
						: "Read the reviewer's note, then change the model or the reason on the run's results."}
				</p>
				{#if standing.kind === "changes" && standing.proposal.reviewNote}
					<blockquote class="mt-2 border-l-2 border-line pl-3 text-sm text-ink">{standing.proposal.reviewNote}</blockquote>
				{/if}
				{#if standing.runId}
					<a href={runResultsHref(standing.runId)} class="btn {standing.kind === 'changes' ? 'btn--primary' : 'btn--secondary'} mt-3">
						{standing.kind === "changes" ? "Open results" : "Open the approval"}
					</a>
				{/if}
			{:else if standing.kind === "approved" || standing.kind === "watching"}
				<h2 id="standing-title" class="section-title">
					Approved: {driftSavedModel?.modelName ?? lookupModelName(standing.approved.modelId) ?? "a model"}
					<span class="font-normal text-ink-muted">· {driftSavedModel?.tierLabel}</span>
				</h2>
				<p class="mt-1 text-sm text-ink-muted">
					{driftSavedModel?.savedAtLabel ? `Approved ${driftSavedModel.savedAtLabel}` : "Approved"}{#if driftSavedModel?.sourceRun}{" "}from <a href={driftSavedModel.sourceRun.href} class="link">{driftSavedModel.sourceRun.label}</a>{/if}.
					{standing.kind === "watching" ? "It is watched for changes below." : "Turn on a watch below to hear when it changes."}
				</p>
			{:else if standing.kind === "results"}
				{@const number = runNumberOf(standing.run._id)}
				<h2 id="standing-title" class="section-title">Dataset test {number} is done: choose a model</h2>
				<p class="mt-1 text-sm text-ink-muted">
					{#if standing.leader}
						{lookupModelName(standing.leader.modelId) ?? "The top model"} leads{#if leaderScore(standing.leader.scores)} ({leaderScore(standing.leader.scores)}){/if}
						of {standing.run.summary?.modelResults.length} models. Review the results and choose one.
					{:else}
						Review the results and choose a model.
					{/if}
				</p>
				<a href={runResultsHref(standing.run._id)} class="btn btn--primary mt-3">Review results</a>
			{:else}
				<h2 id="standing-title" class="section-title">Not run yet</h2>
				<p class="mt-1 text-sm text-ink-muted">Run it to score each model on the dataset.</p>
				{#if canStartRun}
					<button aria-busy={actionLoading} type="button" class="btn btn--primary mt-3" disabled={actionLoading || copying} onclick={handleRerun}>
						{actionLoading ? "Starting…" : "Run test"}
					</button>
				{/if}
			{/if}
		</section>

		{#if definition.approvedModel || linkedDriftAlert}
			<section class="mb-6">
				<DriftWatchPanel
					{orgId}
					benchmarkId={definitionId}
					{projectId}
					hasSavedModel={Boolean(definition.approvedModel)}
					driftWatch={definition.driftWatch}
					savedModel={driftSavedModel}
					onupdated={handleDriftWatchUpdated}
				/>
			</section>
		{/if}

		{#if definition.status === "active"}
			<BenchmarkSchedulePanel {orgId} benchmarkId={definitionId} {canRun} />
		{/if}

		{#if runs.length}
			<section class="mb-6" aria-labelledby="benchmark-history-title">
				<h2 id="benchmark-history-title" class="section-title mb-3 scroll-mt-20">Run history</h2>
				{#if history.length === 0}
					<p class="rounded-card border border-dashed border-line p-4 text-sm text-ink-muted">Runs appear here once they finish.</p>
				{:else}
					<ul class="divide-y divide-line rounded-card border border-line bg-surface">
						{#each history as runView (runView.run._id)}
							{@const isLatestCompleted = runView.run._id === latestCompleted?.run._id}
							{@const runExampleCount = exampleCount(runView.run.datasetId, runView.run.datasetVersion)}
							<li class="px-4 py-3 sm:px-5">
								<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
									<div class="min-w-0">
										<div class="flex flex-wrap items-center gap-2">
											<h3 class="text-sm font-semibold text-ink">Dataset test {runView.runNumber}</h3>
											<span class="badge {runView.statusClass}">{isLatestCompleted ? "Latest completed" : runView.statusLabel}</span>
										</div>
										<p class="mt-1 text-xs text-ink-subtle">
											{runView.triggerLabel} · {runView.dateLabel}
											{#if runView.run.status === "completed" && runView.run.summary?.modelResults.length}
												· {runView.resultsLabel}
											{/if}
											{#if runExampleCount != null} · {examplesLabel(runExampleCount)}{/if}
											{#if runView.run.promptSnapshot}
												· Prompt v{runView.run.promptSnapshot.version}
												{#if definition.promptChoice && definition.promptChoice.templateId === runView.run.promptSnapshot.templateId && definition.promptChoice.version !== runView.run.promptSnapshot.version}
													<span class="text-amber-700 dark:text-amber-300">(the test now uses v{definition.promptChoice.version})</span>
												{/if}
											{/if}
										</p>
									</div>
									{#if runView.run.status === "completed"}
										<a href={runView.primaryActionHref} class="link text-sm" aria-label={`View results for dataset test ${runView.runNumber}`}>View results</a>
									{/if}
								</div>
								{#if runView.failureMessage && standing.kind !== "failed"}
									<details class="mt-2 text-sm">
										<summary class="cursor-pointer font-medium text-danger">Failure details</summary>
										<p class="mt-1 break-words text-ink-muted">{runView.failureMessage}</p>
										<p class="mt-1 break-words text-xs text-ink-subtle">Run ID <code class="select-all">{runView.run._id}</code></p>
									</details>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		{/if}

		<section class="panel" aria-labelledby="benchmark-setup-title">
			<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
				<h2 id="benchmark-setup-title" class="section-title">Setup</h2>
				{#if canRun && !isDraft && definition.status !== "archived"}
					<button aria-busy={copying} type="button" class="link text-sm" disabled={actionLoading || copying} onclick={handleCopy}>
						{copying ? "Creating draft…" : "Copy and edit"}
					</button>
				{/if}
			</div>
			<dl class="mt-3 grid gap-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
				<div class="min-w-0">
					<dt class="font-medium text-ink-muted">Prompt</dt>
					{#if definition.promptChoice}
						<dd class="mt-1 wrap-anywhere text-ink">
							{promptInfo?.name ?? (promptInfoError ? "Prompt unavailable" : "Prompt")}
							<span class="text-ink-muted"> · v{definition.promptChoice.version}</span>
						</dd>
						{#if promptInfo && promptInfo.latest > definition.promptChoice.version}
							<dd class="mt-0.5 text-ink-muted">
								v{promptInfo.latest} is available{#if canRun && definition.status !== "archived"} ·
									<button aria-busy={promptUpdating} type="button" class="link" disabled={promptUpdating} onclick={useLatestPrompt}>
										{promptUpdating ? "Switching…" : `Use v${promptInfo.latest}`}
									</button>{/if}
							</dd>
						{/if}
					{:else}
						<dd class="mt-1 text-ink-muted">No prompt. Dataset inputs are sent as they are.</dd>
					{/if}
				</div>
				<div class="min-w-0">
					<dt class="font-medium text-ink-muted">Models{modelIds.length ? ` (${modelIds.length})` : ""}</dt>
					<dd class="mt-1 text-ink">
						{#if modelIds.length}
							<ul class="space-y-0.5">
								{#each modelIds as id (id)}
									<li class="wrap-anywhere">{lookupModelName(id) ?? "Model name unavailable"}</li>
								{/each}
							</ul>
						{:else}
							<span class="text-amber-700 dark:text-amber-300">No models selected</span>
						{/if}
					</dd>
				</div>
				<div class="min-w-0">
					<dt class="font-medium text-ink-muted">Dataset</dt>
					<dd class="mt-1 wrap-anywhere text-ink">
						{#if definition.datasetId}
							{dataset?.name ?? "Dataset details unavailable"}
						{:else}
							<span class="text-amber-700 dark:text-amber-300">No dataset selected</span>
						{/if}
						{#if definition.datasetVersion}<span class="text-ink-muted"> · v{definition.datasetVersion}</span>{/if}
					</dd>
					{#if datasetExampleCount != null}
						<dd class="mt-0.5 text-ink-muted">{examplesLabel(datasetExampleCount)}</dd>
					{/if}
				</div>
				<div class="min-w-0">
					<dt class="font-medium text-ink-muted">Metrics</dt>
					<dd class="mt-1 wrap-anywhere text-ink">
						{#if metrics.length}
							{metrics.map(metricLabel).join(", ")}
						{:else}
							<span class="text-amber-700 dark:text-amber-300">No metrics selected</span>
						{/if}
					</dd>
					{#if (definition.defaultConfig?.runsPerSample ?? 1) > 1}
						<dd class="mt-0.5 text-ink-muted">{definition.defaultConfig?.runsPerSample} attempts per example and model</dd>
					{/if}
				</div>
			</dl>
		</section>

		<ConfirmDialog
			bind:open={confirmingDelete}
			title={discarding ? `Discard “${definition.name}”?` : `Delete “${definition.name}”?`}
			confirmLabel={discarding ? "Discard draft" : "Delete dataset test"}
			tone="danger"
			busy={actionLoading}
			onconfirm={handleDelete}
		>
			{#if discarding}
				This draft has not been run. It will be removed for good.
			{:else if liveRunViews.length}
				Runs in progress are cancelled, and the test and its runs are removed for good.
			{:else}
				The test and its {runs.length} {runs.length === 1 ? "run" : "runs"} are removed for good.
			{/if}
		</ConfirmDialog>
	{/if}
</FindModelsProjectLayout>
