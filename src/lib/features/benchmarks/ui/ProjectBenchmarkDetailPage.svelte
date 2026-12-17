<script lang="ts">
	import { tick } from "svelte";
	import FindModelsProjectLayout from "../../../../components/find/FindModelsProjectLayout.svelte";
	import DriftWatchPanel from "../../../../components/find/DriftWatchPanel.svelte";
	import DecisionWithoutBenchmarkView from "./DecisionWithoutBenchmarkView.svelte";
	import { BENCHMARK_METRIC_DEFINITIONS } from "../workflows/runs/benchmark.schema";
	import {
		FIND_ROUTES,
		benchmarksHref,
		toRunViewModel,
	} from "../../../find";
	import {
		approvedModelModelLabel,
		approvedModelTierLabel,
		formatProjectHomeDate,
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
		{ label: "Benchmarks", href: benchmarksHref(projectId) },
		{ label: definition?.name ?? "Benchmark" },
	]);
	const draftHref = $derived(FIND_ROUTES.projectBenchmarkNew(projectId, { benchmarkId: definitionId }));
	const modelIds = $derived(definition ? configuredModelIds(definition) : []);
	const metrics = $derived(definition?.defaultConfig?.metrics ?? []);
	const dataset = $derived(definition?.datasetId ? datasets[definition.datasetId] : undefined);
	const datasetExampleCount = $derived(exampleCount(definition?.datasetId, definition?.datasetVersion));
	const metricLabels = new Map<string, string>(BENCHMARK_METRIC_DEFINITIONS.map(({ id, label }) => [id, label]));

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
			sourceRun: source ? { label: `Run #${source.runNumber}`, href: source.primaryActionHref } : undefined,
		};
	});

	const driftEmptyMessage = $derived.by(() => {
		if (!definition || definition.approvedModel || completedRun) return undefined;
		if (definition.status === "draft") {
			return "Finish setup and run this benchmark. Once a model from its results is approved, you can watch it for changes.";
		}
		return "Run this benchmark first. Once a model from its results is approved, you can watch it for changes.";
	});

	const driftNextAction = $derived.by(() => {
		if (!definition || definition.status === "archived" || definition.approvedModel) return undefined;
		if (completedRun) {
			return {
				label: "Review results and approve a model",
				href: FIND_ROUTES.projectBenchmarkRunResults(
					projectId,
					definitionId,
					completedRun._id,
				),
			};
		}
		// A draft's "Continue setup" is the page's primary action, in the header.
		if (definition.status === "draft") return undefined;
		if (
			canRun &&
			!rerunBlocked &&
			(definition.defaultConfig?.metrics.length ?? 0) > 0
		) {
			return {
				label: actionLoading ? "Starting…" : "Re-run",
				disabled: actionLoading,
				onclick: () => {
					void handleRerun();
				},
			};
		}
		return undefined;
	});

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
			error = err instanceof Error ? err.message : "Failed to load benchmark";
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

	function metricLabel(id: string) {
		if (id === "accuracy") return "Accuracy";
		if (id === "formatCompliance") return "Format compliance";
		return metricLabels.get(id) ?? id.replaceAll("_", " ");
	}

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
			window.location.href = FIND_ROUTES.projectBenchmarkNew(projectId, { benchmarkId: draft._id });
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not copy this benchmark";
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
			actionError = err instanceof Error ? err.message : "Could not update this benchmark";
		} finally {
			actionLoading = false;
		}
	}

	async function handleDelete() {
		if (!definition || !canRun) return;
		const isDraft = definition.status === "draft" && runs.length === 0;
		const activeRun = runs.some((run) => run.status === "queued" || run.status === "running");
		const message = isDraft
			? `Discard “${definition.name}”? This draft has not been run and will be permanently removed.`
			: activeRun
				? `Delete “${definition.name}”? In-progress runs will be cancelled, and the benchmark will be permanently removed.`
				: `Delete “${definition.name}”? This permanently removes the benchmark and its runs.`;
		if (!confirm(message)) return;
		actionLoading = true;
		actionError = null;
		try {
			if (isDraft) await discardBenchmarkDraft(orgId, definitionId);
			else await deleteBenchmarkDefinition(orgId, definitionId);
			window.location.href = benchmarksHref(projectId);
		} catch (err) {
			actionError =
				err instanceof Error
					? err.message
					: isDraft
						? "Could not discard this benchmark"
						: "Could not delete this benchmark";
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
		<p role="status" class="text-sm text-slate-500">Loading benchmark…</p>
	{:else if error}
		<div class="card p-4 text-sm text-red-600 dark:text-red-400">
			<p role="alert">{error}</p>
			<button type="button" class="btn btn--secondary mt-3 text-sm" onclick={load}>Retry</button>
		</div>
	{:else if definition && definition.kind === "decision"}
		<h1 class="mb-5 wrap-anywhere text-2xl font-semibold">{definition.name}</h1>
		<DecisionWithoutBenchmarkView {orgId} {projectId} decision={definition} onchanged={() => void load()} />
	{:else if definition}
		{@const description = benchmarkDescription(definition.description)}
		<header class="mb-5 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
			<div class="min-w-0 flex-1 basis-60">
				<h1 class="wrap-anywhere text-2xl font-semibold">
					{definition.name}
					{#if isDraft}<span class="badge badge--warning ml-1 align-middle text-xs">Draft</span>{/if}
				</h1>
				{#if description}
					<p class="mt-1 max-w-2xl wrap-anywhere text-sm text-slate-600 dark:text-slate-400">{description}</p>
				{/if}
			</div>
			{#if latestCompleted || canRun}
				<div class="flex flex-wrap items-start gap-2">
					{#if isDraft && canRun}
						<a href={draftHref} class="btn btn--primary">Continue setup</a>
					{/if}
					{#if latestCompleted}
						<a href={latestCompleted.primaryActionHref} class="btn {isDraft ? 'btn--secondary' : 'btn--primary'}">View latest results</a>
					{/if}
					{#if canStartRun}
						<button aria-busy={actionLoading} type="button" class="btn {isDraft || latestCompleted ? 'btn--secondary' : 'btn--primary'}" disabled={actionLoading || copying} onclick={handleRerun}>
							{actionLoading ? "Starting…" : runs.length ? "Run again" : "Run benchmark"}
						</button>
					{/if}
					{#if canRun}
						<details class="relative">
							<summary class="btn btn--secondary btn--icon list-none" aria-label="More actions">
								<svg class="size-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
									<circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" />
								</svg>
							</summary>
							<div class="absolute right-0 z-20 mt-1 grid w-52 gap-1 rounded-lg border border-slate-200 bg-white p-2 shadow-lg dark:border-gray-700 dark:bg-gray-900">
								<button aria-busy={copying} type="button" class="btn btn--ghost justify-start px-2 text-left whitespace-nowrap" disabled={actionLoading || copying} onclick={handleCopy}>
									{copying ? "Creating draft…" : "Copy to new benchmark"}
								</button>
								<button type="button" class="btn btn--ghost justify-start px-2 text-left" disabled={actionLoading || copying} onclick={handleArchive}>
									{definition.status === "archived" ? "Restore" : "Archive"}
								</button>
								<button type="button" class="btn btn--ghost justify-start px-2 text-left text-danger" disabled={actionLoading || copying} onclick={handleDelete}>
									{definition.status === "draft" && runs.length === 0 ? "Discard" : "Delete"}
								</button>
							</div>
						</details>
					{/if}
				</div>
			{/if}
		</header>

		{#if definition.status === "archived"}
			<div class="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 dark:border-gray-700 dark:bg-gray-900/40 dark:text-slate-300">
				This benchmark is archived and hidden from the active list. Restore it to run it again.
			</div>
		{/if}

		{#if actionError}
			<div role="alert" class="mb-4 rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
				{actionError}
				{#if actionError.toLowerCase().includes("credit")}
					<a href="/app/settings/billing" class="ml-1 font-medium text-primary hover:underline">
						Add credits
					</a>
				{/if}
			</div>
		{/if}

		{#if liveRunViews.length > 0}
			<section class="mb-6 rounded-xl border border-blue-200 bg-blue-50/50 p-4 dark:border-blue-900/50 dark:bg-blue-950/20 sm:p-5" aria-labelledby="benchmark-progress-title">
				<h2 id="benchmark-progress-title" class="mb-3 text-base font-semibold">
					{liveRunViews.length === 1 ? "Current run" : "Current runs"}
				</h2>
				<ul class="space-y-3">
					{#each liveRunViews as { run, runNumber, statusClass, statusLabel, triggerLabel, dateLabel } (run._id)}
						{@const percent = progressPercent(run.progress)}
						<li class="rounded-lg border border-slate-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-900 sm:p-4">
							<div class="flex flex-wrap items-start justify-between gap-3">
								<div class="min-w-0">
									<div class="flex flex-wrap items-center gap-2">
										<h3 class="text-sm font-semibold">Run #{runNumber}</h3>
										<span class="badge {statusClass} text-xs" role="status">{statusLabel}</span>
									</div>
									<p class="mt-1 text-xs text-slate-600 dark:text-slate-300">{triggerLabel} · {dateLabel}</p>
								</div>
								{#if canRun}
									<button
										type="button"
										class="btn btn--secondary btn--sm"
										aria-label={`Cancel run #${runNumber}`}
										disabled={actionLoading}
										onclick={() => handleCancelRun(run._id)}
									>
										Cancel run
									</button>
								{/if}
							</div>

							{#if run.status === "running" && percent != null && run.progress}
								<div class="mt-3 flex flex-wrap justify-between gap-2 text-sm text-slate-600 dark:text-slate-300">
									<p>{run.progress.completed} of {run.progress.total} executions processed</p>
									<p class="font-medium tabular-nums">{percent}%</p>
								</div>
								<progress
									class="mt-1.5 block h-2 w-full accent-brand-600"
									value={Math.max(percent, 0)}
									max="100"
									aria-label={`Run #${runNumber} progress`}
								></progress>
							{:else}
								<p class="mt-3 text-sm text-slate-600 dark:text-slate-300">
									{run.status === "queued" ? "Waiting to start" : "Waiting for the first progress update"}
								</p>
							{/if}
							{#if run.errorMessage}
								<div class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
									<p role="status" class="min-w-0 break-words">{run.errorMessage}</p>
									<button type="button" class="btn btn--secondary btn--sm" disabled={actionLoading} onclick={load}>Refresh progress</button>
								</div>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		<section class="card mb-6" aria-labelledby="benchmark-setup-title">
			<div class="card-header flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
				<h2 id="benchmark-setup-title" class="text-base font-semibold">Benchmark setup</h2>
				{#if missingSetup.length && definition.status !== "archived"}
					<p class="text-sm text-amber-700 dark:text-amber-300">Add {new Intl.ListFormat("en", { type: "conjunction" }).format(missingSetup)} to run this benchmark.</p>
				{/if}
			</div>
			<dl class="card-body grid gap-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
				<div class="min-w-0">
					<dt class="font-medium text-slate-600 dark:text-slate-400">Prompt</dt>
					{#if definition.promptChoice}
						<dd class="mt-1 wrap-anywhere">
							{promptInfo?.name ?? (promptInfoError ? "Prompt unavailable" : "Prompt")}
							<span class="text-slate-600 dark:text-slate-400"> · v{definition.promptChoice.version}</span>
						</dd>
						{#if promptInfo && promptInfo.latest > definition.promptChoice.version}
							<dd class="mt-0.5 text-slate-600 dark:text-slate-400">
								v{promptInfo.latest} is available{#if canRun && definition.status !== "archived"} ·
									<button aria-busy={promptUpdating} type="button" class="font-medium text-brand-700 hover:underline disabled:opacity-50 dark:text-brand-300" disabled={promptUpdating} onclick={useLatestPrompt}>
										{promptUpdating ? "Switching…" : `Use v${promptInfo.latest}`}
									</button>{/if}
							</dd>
						{/if}
					{:else}
						<dd class="mt-1 text-slate-600 dark:text-slate-400">No prompt. Dataset inputs are sent as they are.</dd>
					{/if}
				</div>
				<div class="min-w-0">
					<dt class="font-medium text-slate-600 dark:text-slate-400">Models{modelIds.length ? ` (${modelIds.length})` : ""}</dt>
					<dd class="mt-1">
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
					<dt class="font-medium text-slate-600 dark:text-slate-400">Dataset</dt>
					<dd class="mt-1 wrap-anywhere">
						{#if definition.datasetId}
							{dataset?.name ?? "Dataset details unavailable"}
						{:else}
							<span class="text-amber-700 dark:text-amber-300">No dataset selected</span>
						{/if}
						{#if definition.datasetVersion}<span class="text-slate-600 dark:text-slate-400"> · v{definition.datasetVersion}</span>{/if}
					</dd>
					{#if datasetExampleCount != null}
						<dd class="mt-0.5 text-slate-600 dark:text-slate-400">{examplesLabel(datasetExampleCount)}</dd>
					{/if}
				</div>
				<div class="min-w-0">
					<dt class="font-medium text-slate-600 dark:text-slate-400">Metrics</dt>
					<dd class="mt-1 wrap-anywhere">
						{#if metrics.length}
							{metrics.map(metricLabel).join(", ")}
						{:else}
							<span class="text-amber-700 dark:text-amber-300">No metrics selected</span>
						{/if}
					</dd>
					{#if (definition.defaultConfig?.runsPerSample ?? 1) > 1}
						<dd class="mt-0.5 text-slate-600 dark:text-slate-400">{definition.defaultConfig?.runsPerSample} attempts per example and model</dd>
					{/if}
				</div>
			</dl>
			{#if canRun && !isDraft}
				<div class="flex flex-wrap items-center gap-x-3 border-t border-(--card-border) px-4 py-2 sm:px-5">
					<button aria-busy={copying} type="button" class="btn btn--ghost -ml-2 px-2" disabled={actionLoading || copying} onclick={handleCopy}>
						{copying ? "Creating draft…" : "Copy and edit"}
					</button>
					<p class="text-sm text-slate-600 dark:text-slate-400">Create a draft with these settings.</p>
				</div>
			{/if}
		</section>

		{#if !isDraft || runs.length}
			<section class="mb-6" aria-labelledby="benchmark-history-title">
				<h2 id="benchmark-history-title" class="scroll-mt-20 mb-3 text-base font-semibold">Run history</h2>
				{#if history.length === 0}
					<p class="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-600 dark:border-gray-700 dark:text-slate-300">
						{liveRunViews.length ? "Runs appear here once they finish." : "No runs yet."}
					</p>
				{:else}
					<ul class="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-gray-700 dark:border-gray-700 dark:bg-gray-900">
						{#each history as runView (runView.run._id)}
							{@const isLatestCompleted = runView.run._id === latestCompleted?.run._id}
							{@const runExampleCount = exampleCount(runView.run.datasetId, runView.run.datasetVersion)}
							<li class="px-4 py-3 sm:px-5">
								<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
									<div class="min-w-0">
										<div class="flex flex-wrap items-center gap-2">
											<h3 class="text-sm font-semibold">Run #{runView.runNumber}</h3>
											<span class="badge {runView.statusClass} text-xs">{isLatestCompleted ? "Latest completed" : runView.statusLabel}</span>
										</div>
										<p class="mt-1 text-xs text-slate-600 dark:text-slate-300">
											{runView.triggerLabel} · {runView.dateLabel}
											{#if runView.run.status === "completed" && runView.run.summary?.modelResults.length}
												· {runView.resultsLabel}
											{/if}
											{#if runExampleCount != null} · {examplesLabel(runExampleCount)}{/if}
											{#if runView.run.promptSnapshot}
												· Prompt v{runView.run.promptSnapshot.version}
												{#if definition.promptChoice && definition.promptChoice.templateId === runView.run.promptSnapshot.templateId && definition.promptChoice.version !== runView.run.promptSnapshot.version}
													<span class="text-amber-700 dark:text-amber-300">(the benchmark now uses v{definition.promptChoice.version})</span>
												{/if}
											{/if}
										</p>
									</div>
									{#if runView.run.status === "completed" && !isLatestCompleted}
										<a
											href={runView.primaryActionHref}
											class="btn btn--secondary btn--sm"
											aria-label={`View results for run #${runView.runNumber}`}
										>View results</a>
									{/if}
								</div>
								{#if runView.failureMessage}
									<details open={runView.run._id === runViews[0]?.run._id} class="mt-2 rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
										<summary class="cursor-pointer font-medium">Failure details</summary>
										<p class="mt-1 break-words">{runView.failureMessage}</p>
										<p class="mt-1 break-words text-xs">Run ID <code class="select-all">{runView.run._id}</code></p>
										{#if runView.failureNeedsCredits}
											<a href="/app/settings/billing" class="mt-1 inline-block font-medium text-primary hover:underline">Add credits</a>
										{/if}
									</details>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
			</section>

			<section class="mb-6">
				<DriftWatchPanel
					{orgId}
					benchmarkId={definitionId}
					{projectId}
					hasSavedModel={Boolean(definition.approvedModel)}
					driftWatch={definition.driftWatch}
					emptyMessage={driftEmptyMessage}
					nextAction={driftNextAction}
					showSetupSteps={Boolean(completedRun)}
					savedModel={driftSavedModel}
					onupdated={handleDriftWatchUpdated}
				/>
			</section>
		{/if}
	{/if}
</FindModelsProjectLayout>
