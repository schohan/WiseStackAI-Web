<script lang="ts">
	import EvaluationCreationStepper from "./EvaluationCreationStepper.svelte";
	import EvaluationModelShortlistEditor from "./EvaluationModelShortlistEditor.svelte";
	import { selectReadyDatasetVersion, type DatasetDisplay } from "../datasets/dataset-display";
	import { buildDatasetsHref, currentReturnPath } from "../../lib/navigation/return-to";
	import EvaluationDatasetPicker from "./EvaluationDatasetPicker.svelte";
	import EvaluationMetricsChecklist from "./EvaluationMetricsChecklist.svelte";
	import EvaluationRunConfig from "./EvaluationRunConfig.svelte";
	import { FIND_ROUTES, type PresetMatchResult } from "../../lib/find";
	import {
		createDraftEvaluation,
		createEvaluationRun,
		discardEvaluationDraft,
		updateEvaluationDraft,
		updateEvaluationModelSelection,
	} from "../../lib/find/evaluation-api";
	import type { RegistryModelForMatch } from "../../lib/find/scenario-model-match";
	import {
		EVALUATION_CREATION_STEPS,
		canSelectEvaluationStep,
		evaluationStepBlockedReason,
		type EvaluationCreationStepId,
		stepIndex,
	} from "../../lib/find/evaluation-creation-steps";
	import { evaluationRecordToWorkspaceEvaluation } from "../../lib/find/evaluation-mapper";
	import { fetchActiveInferenceModelsForSelection } from "../../lib/find/inference-model-selection";
	import type { GoldenDatasetCaseKind, GoldenDatasetSample } from "../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";
	import { retrieverMetricsAvailable } from "../../lib/features/golden-datasets/workflows/datasets/dataset-profile";
	import { JUDGE_PROMPT_TEMPLATE_ID, metricUsesJudge } from "../../lib/features/evaluations/workflows/runs/evaluation.schema";

	interface Team {
		_id: string;
		name: string;
	}

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId: string;
		teams: Team[];
		canCreateDataset?: boolean;
		initialEvaluationId?: string;
		evaluationName?: string;
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		teams,
		canCreateDataset = false,
		initialEvaluationId,
		evaluationName = $bindable(""),
	}: Props = $props();

	let currentStep = $state<EvaluationCreationStepId>("details");

	let evaluationDescription = $state("");
	let draftEvaluationId = $state<string | null>(initialEvaluationId ?? null);
	let draftStatus = $state<string | null>(null);

	let allModels = $state<RegistryModelForMatch[]>([]);
	let selectedModelIds = $state<Set<string>>(new Set());
	let collectionRows = $state<PresetMatchResult[]>([]);
	let collectionLabel = $state<string | null>(null);
	let modelsLoading = $state(false);
	let modelsLoaded = $state(false);
	let modelLoadAttempted = $state(false);

	let datasets = $state<DatasetDisplay[]>([]);
	let datasetsLoading = $state(false);
	let datasetsFetchedForEvalId = $state<string | null>(null);
	let selectedDatasetId = $state("");
	let selectedDatasetVersion = $state(0);

	let submitting = $state(false);
	let discarding = $state(false);
	let error = $state<string | null>(null);

	let suggestedMetrics = $state<string[]>([]);
	let selectedMetrics = $state<string[]>([]);
	let metricsLoading = $state(false);
	let metricsFetchedKey = $state<string | null>(null);
	let taskKinds = $state<GoldenDatasetCaseKind[]>([]);
	let datasetWarnings = $state<string[]>([]);
	let datasetReviewed = $state(true);
	let includeRetrieverMetrics = $state(false);
	let judgeModelId = $state("");
	let runConfig = $state({
		runsPerSample: 1,
		temperature: undefined as number | undefined,
		seed: undefined as number | undefined,
		concurrency: undefined as number | undefined,
		budget: undefined as { maxCostUsd?: number; maxTokens?: number } | undefined,
		timeoutSeconds: undefined as number | undefined,
		maxRetries: undefined as number | undefined,
		parameters: undefined as Record<string, unknown> | undefined,
	});

	const selectedDataset = $derived(
		datasets.find((d) => d._id === selectedDatasetId) ?? null,
	);

	const needsJudge = $derived(selectedMetrics.some((metric) => metricUsesJudge(metric)));
	const judgeChoices = $derived(
		[...allModels].sort((left, right) => {
			const leftCandidate = selectedModelIds.has(left._id) ? 1 : 0;
			const rightCandidate = selectedModelIds.has(right._id) ? 1 : 0;
			return leftCandidate - rightCandidate || left.displayName.localeCompare(right.displayName);
		}),
	);

	const selectedVersion = $derived(selectedDataset
		? selectReadyDatasetVersion(selectedDataset, selectedDatasetVersion)
		: undefined);
	const sampleCount = $derived(selectedVersion?.sampleCount ?? 0);
	const hasReadyDataset = $derived(!!selectedVersion);

	const currentStepMeta = $derived(
		EVALUATION_CREATION_STEPS.find((s) => s.id === currentStep) ?? EVALUATION_CREATION_STEPS[0],
	);

	const stepGate = $derived({
		name: evaluationName,
		modelCount: selectedModelIds.size,
		hasDataset: hasReadyDataset,
	});

	const stepAccess = $derived(
		EVALUATION_CREATION_STEPS.map((step) => ({
			selectable: step.id === currentStep || canSelectEvaluationStep(step.id, stepGate),
			unlocked: canSelectEvaluationStep(step.id, stepGate),
			reason: step.id === currentStep ? null : evaluationStepBlockedReason(step.id, stepGate),
		})),
	);

	const canDiscardDraft = $derived(Boolean(draftEvaluationId) && draftStatus === "draft");
	const wizardBusy = $derived(submitting || discarding);

	const datasetContinueHint = $derived(
		currentStep === "dataset" && !hasReadyDataset
			? "Choose a ready dataset version to continue."
			: null,
	);

	function syncUrl() {
		if (typeof window === "undefined" || !draftEvaluationId) return;
		const params = new URLSearchParams(window.location.search);
		params.set("evaluationId", draftEvaluationId);
		params.delete("scenarioId");
		history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
	}

	async function loadDraftEvaluation(evaluationId: string) {
		const res = await fetch(`/api/orgs/${orgId}/evaluations/${evaluationId}`);
		if (!res.ok) return;
		const raw = (await res.json()) as Record<string, unknown>;
		const ev = evaluationRecordToWorkspaceEvaluation(raw);
		draftEvaluationId = ev._id;
		evaluationName = ev.name;
		evaluationDescription = ev.description ?? "";
		if (ev.shortlistedModelIds?.length) {
			selectedModelIds = new Set(ev.shortlistedModelIds);
		}
		if (ev.datasetId) {
			selectedDatasetId = ev.datasetId;
			selectedDatasetVersion = ev.datasetVersion ?? 1;
		}
		if (ev.defaultConfig?.metrics.length) {
			selectedMetrics = [...ev.defaultConfig.metrics];
		}
		if (ev.defaultConfig?.judge?.modelId) {
			judgeModelId = ev.defaultConfig.judge.modelId;
		}
		if (ev.defaultConfig) {
			runConfig = {
				runsPerSample: ev.defaultConfig.runsPerSample,
				temperature: ev.defaultConfig.temperature,
				seed: ev.defaultConfig.seed,
				concurrency: ev.defaultConfig.concurrency,
				budget: ev.defaultConfig.budget,
				timeoutSeconds: ev.defaultConfig.timeoutSeconds,
				maxRetries: ev.defaultConfig.maxRetries,
				parameters: ev.defaultConfig.parameters,
			};
		}
		if (ev.status === "active" || ev.status === "archived") {
			window.location.href = FIND_ROUTES.workspaceEvaluationDetail(workspaceId, ev._id);
			return;
		}
		draftStatus = ev.status === "draft" ? "draft" : null;
		if (ev.datasetId && ev.shortlistedModelIds?.length && !new URLSearchParams(window.location.search).has("datasetId")) {
			currentStep = "run";
		} else if (ev.shortlistedModelIds?.length) {
			currentStep = "dataset";
		} else if (ev.name) {
			currentStep = "models";
		}
	}

	async function loadModels() {
		if (modelsLoaded || modelsLoading) return;
		modelsLoading = true;
		try {
			allModels = await fetchActiveInferenceModelsForSelection();
			modelsLoaded = true;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load models";
		} finally {
			modelsLoading = false;
		}
	}

	async function fetchDatasets(force = false) {
		if (!draftEvaluationId) return;
		if (!force && datasetsFetchedForEvalId === draftEvaluationId) return;

		const evalId = draftEvaluationId;
		datasetsLoading = true;
		try {
			const params = new URLSearchParams({
				evaluationId: evalId,
				teamId: activeTeamId,
			});
			const res = await fetch(`/api/orgs/${orgId}/datasets?${params.toString()}`);
			if (!res.ok) throw new Error("Failed to load datasets");
			const data = (await res.json()) as { datasets: DatasetDisplay[] };
			datasets = data.datasets;
			datasetsFetchedForEvalId = evalId;
			applyLibrarySelection();
			if (currentStep === "run" && !hasReadyDataset) {
				currentStep = "dataset";
				error = "The saved dataset version is unavailable. Choose another version.";
			}
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load datasets";
		} finally {
			datasetsLoading = false;
		}
	}

	async function persistDraftAndModels() {
		const name = evaluationName.trim();
		if (!name) throw new Error("Enter an evaluation title.");
		if (selectedModelIds.size === 0) throw new Error("Select at least one model.");

		if (!draftEvaluationId) {
			const ev = await createDraftEvaluation(orgId, {
				presetId: workspaceId,
				teamId: activeTeamId,
				name,
				description: evaluationDescription.trim() || undefined,
			});
			draftEvaluationId = ev._id;
			draftStatus = ev.status || "draft";
			datasetsFetchedForEvalId = null;
		} else {
			await updateEvaluationDraft(orgId, draftEvaluationId, {
				name,
				description: evaluationDescription.trim() || undefined,
			});
		}
		syncUrl();
		await updateEvaluationModelSelection(
			orgId,
			draftEvaluationId,
			Array.from(selectedModelIds),
		);
	}

	async function persistDataset() {
		if (!hasReadyDataset) {
			throw new Error("Choose a ready dataset version.");
		}
		if (!draftEvaluationId) throw new Error("Save models before attaching a dataset.");
		await updateEvaluationDraft(orgId, draftEvaluationId, {
			datasetId: selectedDatasetId,
			datasetVersion: selectedDatasetVersion,
		});
	}

	async function goToStep(target: EvaluationCreationStepId) {
		if (target === currentStep || wizardBusy) return;
		if (!canSelectEvaluationStep(target, stepGate)) return;

		error = null;
		const movingForward = stepIndex(target) > stepIndex(currentStep);
		if (movingForward && stepIndex(target) >= stepIndex("dataset")) {
			submitting = true;
			try {
				await persistDraftAndModels();
				if (target === "run") await persistDataset();
			} catch (err) {
				error = err instanceof Error ? err.message : "Failed to save this step";
				return;
			} finally {
				submitting = false;
			}
		}
		currentStep = target;
	}

	function addModel(modelId: string) {
		const next = new Set(selectedModelIds);
		next.add(modelId);
		selectedModelIds = next;
	}

	function removeModel(modelId: string) {
		const next = new Set(selectedModelIds);
		next.delete(modelId);
		selectedModelIds = next;
	}

	function clearModelSelection() {
		selectedModelIds = new Set();
	}

	function mergeModelSelection(modelIds: string[]) {
		const next = new Set(selectedModelIds);
		for (const id of modelIds) next.add(id);
		selectedModelIds = next;
	}

	function handleCollectionRowsChange(rows: PresetMatchResult[], name: string | null) {
		collectionRows = rows;
		collectionLabel = name;
	}

	function continueFromDetails() {
		void goToStep("models");
	}

	function continueFromModels() {
		void goToStep("dataset");
	}

	function selectDataset(dataset: DatasetDisplay, version?: number) {
		const selection = selectReadyDatasetVersion(dataset, version);
		selectedDatasetId = selection ? dataset._id : "";
		selectedDatasetVersion = selection?.version ?? 0;
	}

	function applyLibrarySelection() {
		const query = new URLSearchParams(window.location.search);
		const datasetId = query.get("datasetId");
		if (!datasetId) return;
		const dataset = datasets.find((item) => item._id === datasetId);
		const version = query.get("datasetVersion");
		if (dataset) selectDataset(dataset, version === null ? undefined : Number(version));
		if (!dataset || !selectedDatasetId) {
			selectedDatasetId = "";
			selectedDatasetVersion = 0;
			error = "That dataset version is unavailable. Choose another version.";
		}
		query.delete("datasetId");
		query.delete("datasetVersion");
		history.replaceState(null, "", `${window.location.pathname}?${query}`);
	}

	async function handleSampleImported(imported: DatasetDisplay) {
		datasetsFetchedForEvalId = null;
		await fetchDatasets(true);
		if (!datasets.some((d) => d._id === imported._id)) {
			datasets = [...datasets, imported];
		}
		selectDataset(datasets.find((dataset) => dataset._id === imported._id) ?? imported);
	}

	function continueFromDataset() {
		void goToStep("run");
	}

	async function loadSuggestedMetrics(force = false) {
		if (!selectedDatasetId || selectedDatasetVersion <= 0) {
			suggestedMetrics = [];
			selectedMetrics = [];
			return;
		}
		const key = `${selectedDatasetId}:${selectedDatasetVersion}`;
		if (!force && metricsFetchedKey === key) return;

		metricsLoading = true;
		try {
			const res = await fetch(
				`/api/orgs/${orgId}/datasets/${selectedDatasetId}/suggested-metrics?version=${selectedDatasetVersion}`,
			);
			if (!res.ok) throw new Error("Failed to load suggested metrics");
			const data = (await res.json()) as { suggestedMetrics: string[] };
			suggestedMetrics = data.suggestedMetrics ?? [];
			if (selectedMetrics.length === 0) {
				selectedMetrics = [...suggestedMetrics];
			}
			metricsFetchedKey = key;
		} catch {
			suggestedMetrics = [];
			if (selectedMetrics.length === 0) {
				selectedMetrics = [];
			}
		} finally {
			metricsLoading = false;
		}
	}

	async function markDatasetReviewed() {
		if (!selectedDatasetId) return;
		const res = await fetch(`/api/orgs/${orgId}/datasets/${selectedDatasetId}`, {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ reviewStatus: "reviewed" }),
		});
		if (!res.ok) {
			error = "Could not mark the dataset reviewed.";
			return;
		}
		datasetReviewed = true;
		datasetWarnings = datasetWarnings.filter((warning) => !warning.toLowerCase().includes("not been reviewed"));
	}

	async function loadTaskKinds() {
		if (!selectedDatasetId || selectedDatasetVersion <= 0) {
			taskKinds = [];
			return;
		}
		try {
			const res = await fetch(
				`/api/orgs/${orgId}/datasets/${selectedDatasetId}/versions?version=${selectedDatasetVersion}&limit=100`,
			);
			if (!res.ok) return;
			const data = (await res.json()) as {
				samples?: GoldenDatasetSample[];
				metadata?: { warnings?: string[]; reviewStatus?: string };
			};
			const samples = data.samples ?? [];
			taskKinds = [...new Set(samples.map((sample) => sample.kind).filter((kind): kind is GoldenDatasetCaseKind => !!kind))];
			datasetWarnings = data.metadata?.warnings ?? [];
			datasetReviewed = data.metadata?.reviewStatus !== "unreviewed";
			includeRetrieverMetrics = retrieverMetricsAvailable(samples);
		} catch {
			taskKinds = [];
		}
	}

	async function startRun() {
		if (!draftEvaluationId || wizardBusy || !hasReadyDataset) return;
		if (selectedMetrics.length === 0) {
			error = "Select at least one evaluation metric.";
			return;
		}
		if (needsJudge && !judgeModelId) {
			error = "Select a judge model for the metrics that use an LLM judge.";
			return;
		}
		submitting = true;
		error = null;
		try {
			const judge = needsJudge
				? {
						modelId: judgeModelId,
						temperature: 0,
						promptTemplateId: JUDGE_PROMPT_TEMPLATE_ID,
					}
				: undefined;
			await updateEvaluationDraft(orgId, draftEvaluationId, {
				defaultConfig: {
					metrics: selectedMetrics,
					...runConfig,
					...(judge ? { judge } : {}),
				},
			});
			await createEvaluationRun(orgId, draftEvaluationId, {
				trigger: "initial",
				config: {
					metrics: selectedMetrics,
					...runConfig,
					...(judge ? { judge } : {}),
				},
			});
			window.location.href = FIND_ROUTES.workspaceEvaluationDetail(
				workspaceId,
				draftEvaluationId,
			);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to submit evaluation";
		} finally {
			submitting = false;
		}
	}

	function goBack() {
		error = null;
		const idx = stepIndex(currentStep);
		if (idx <= 0 || wizardBusy) return;
		currentStep = EVALUATION_CREATION_STEPS[idx - 1].id;
	}

	async function discardDraft() {
		if (!draftEvaluationId || !canDiscardDraft || wizardBusy) return;
		const name = evaluationName.trim();
		const message = name
			? `Discard “${name}”? This draft has not been run and will be permanently removed.`
			: "Discard this draft? It has not been run and will be permanently removed.";
		if (!confirm(message)) return;
		discarding = true;
		error = null;
		try {
			await discardEvaluationDraft(orgId, draftEvaluationId);
			window.location.href = FIND_ROUTES.workspaceEvaluations(workspaceId);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not discard this evaluation";
			discarding = false;
		}
	}

	$effect(() => {
		if (initialEvaluationId) {
			void loadDraftEvaluation(initialEvaluationId);
		}
	});

	$effect(() => {
		if (currentStep === "models" && !modelsLoaded) {
			void loadModels();
		}
	});

	$effect(() => {
		if (!needsJudge || judgeChoices.length === 0) return;
		if (judgeModelId && judgeChoices.some((model) => model._id === judgeModelId)) return;
		const preferred = judgeChoices.find((model) => !selectedModelIds.has(model._id)) ?? judgeChoices[0];
		judgeModelId = preferred?._id ?? "";
	});

	$effect(() => {
		if (currentStep !== "run" || !hasReadyDataset) return;
		if (needsJudge && !modelsLoaded && !modelsLoading && !modelLoadAttempted) {
			modelLoadAttempted = true;
			void loadModels();
		}
		const key = `${selectedDatasetId}:${selectedDatasetVersion}`;
		if (metricsFetchedKey === key) return;
		void loadSuggestedMetrics();
		void loadTaskKinds();
	});

	$effect(() => {
		if ((currentStep !== "dataset" && currentStep !== "run") || !draftEvaluationId) return;
		if (datasetsFetchedForEvalId === draftEvaluationId) return;
		void fetchDatasets();
	});
</script>

<div>
	<EvaluationCreationStepper {currentStep} access={stepAccess} busy={wizardBusy} onselect={(step) => void goToStep(step)} />

	<div class="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
		<div>
			<h1 class="text-xl font-semibold text-slate-900 dark:text-white">
				Step {stepIndex(currentStep) + 1} · {currentStepMeta.label}
			</h1>
			<p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
				{currentStepMeta.description}
			</p>
		</div>
		{#if canDiscardDraft}
			<button
				type="button"
				class="btn btn--danger shrink-0 text-sm"
				disabled={wizardBusy}
				onclick={discardDraft}
			>
				{discarding ? "Discarding…" : "Discard draft"}
			</button>
		{/if}
	</div>

	{#if error}
		<div
			class="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 mb-5"
			role="alert"
		>
			<p class="text-sm text-danger">
				{error}
				{#if error.toLowerCase().includes("credit")}
					<a href="/app/settings/billing" class="ml-1 font-medium text-primary hover:underline">
						Add credits
					</a>
				{/if}
			</p>
		</div>
	{/if}

	{#if currentStep === "details"}
		<div class="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-6 max-w-xl">
			<div class="form-group">
				<label class="form-label" for="eval-title">
					Evaluation title <span class="text-danger">*</span>
				</label>
				<input
					id="eval-title"
					type="text"
					class="form-input"
					bind:value={evaluationName}
					maxlength={120}
					placeholder="e.g. Q4 chat model comparison"
				/>
			</div>
			<div class="form-group mt-4">
				<label class="form-label" for="eval-description">Description</label>
				<textarea
					id="eval-description"
					class="form-input"
					rows="3"
					bind:value={evaluationDescription}
					placeholder="What decision should this run support? Who is the audience?"
				></textarea>
			</div>
			<p class="text-xs text-slate-500 dark:text-slate-400 mt-4">
				Start with your goal — next you'll filter models by capability, context, and price, then
				shortlist candidates for this evaluation.
			</p>
		</div>
	{:else if currentStep === "models"}
		<EvaluationModelShortlistEditor
			{orgId}
			{activeTeamId}
			{allModels}
			{collectionRows}
			{collectionLabel}
			loading={modelsLoading}
			shortlistedIds={selectedModelIds}
			showRangeFilters
			onAdd={addModel}
			onRemove={removeModel}
			onClear={clearModelSelection}
			onMergeSelection={mergeModelSelection}
			onExtraRowsChange={handleCollectionRowsChange}
		/>
	{:else if currentStep === "dataset"}
		<EvaluationDatasetPicker
			{orgId}
			{teams}
			{activeTeamId}
			canCreate={canCreateDataset}
			presetId={workspaceId}
			evaluationId={draftEvaluationId ?? undefined}
			{datasets}
			loading={datasetsLoading}
			{selectedDatasetId}
			{selectedDatasetVersion}
			onselect={selectDataset}
			onimported={handleSampleImported}
			libraryHref={draftEvaluationId && typeof window !== "undefined"
				? buildDatasetsHref({ returnTo: currentReturnPath(), teamId: activeTeamId })
				: undefined}
		/>
	{:else if currentStep === "run"}
		<div class="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-6 max-w-2xl">
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white mb-4">Ready to run</h2>
			<dl class="space-y-3 text-sm">
				<div class="flex justify-between gap-4">
					<dt class="text-slate-500 dark:text-slate-400">Evaluation</dt>
					<dd class="font-medium text-slate-900 dark:text-white text-right">{evaluationName}</dd>
				</div>
				<div class="flex justify-between gap-4">
					<dt class="text-slate-500 dark:text-slate-400">Models</dt>
					<dd class="font-medium text-slate-900 dark:text-white text-right">
						{selectedModelIds.size} selected
					</dd>
				</div>
				<div class="flex justify-between gap-4">
					<dt class="text-slate-500 dark:text-slate-400">Dataset</dt>
					<dd class="font-medium text-slate-900 dark:text-white text-right">
						{selectedDataset?.name ?? "—"} (v{selectedDatasetVersion}, {sampleCount} records)
					</dd>
				</div>
				<div class="flex justify-between gap-4">
					<dt class="text-slate-500 dark:text-slate-400">Est. credits</dt>
					<dd class="font-medium text-slate-900 dark:text-white text-right">
						~{(
							selectedModelIds.size *
							sampleCount *
							Math.max(1, runConfig.runsPerSample || 1)
						).toLocaleString()}
					</dd>
				</div>
			</dl>

			<div class="mt-6 border-t border-slate-200 dark:border-gray-700 pt-6">
				{#if metricsLoading}
					<p class="text-sm text-slate-500 dark:text-slate-400">Loading suggested metrics…</p>
				{:else}
					{#if datasetWarnings.length}
						<ul class="mb-4 space-y-1 text-xs text-amber-800 dark:text-amber-200">
							{#each datasetWarnings as warning (warning)}
								<li>{warning}</li>
							{/each}
						</ul>
					{/if}
					{#if !datasetReviewed}
						<button
							type="button"
							class="btn btn--secondary mb-4"
							disabled={wizardBusy}
							onclick={() => void markDatasetReviewed()}
						>
							Mark dataset reviewed
						</button>
					{/if}
					<EvaluationMetricsChecklist
						{suggestedMetrics}
						{taskKinds}
						{includeRetrieverMetrics}
						bind:selectedMetrics
						disabled={wizardBusy}
					/>
					{#if needsJudge}
						<label class="mt-4 block text-sm font-medium text-slate-900 dark:text-white" for="judge-model">
							Judge model
						</label>
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-2">
							Scores faithfulness and factual correctness. A candidate used as the judge is left out of the automatic rank.
						</p>
						<select
							id="judge-model"
							class="form-input"
							bind:value={judgeModelId}
							disabled={wizardBusy}
						>
							<option value="">Select a judge</option>
							{#each judgeChoices as model (model._id)}
								<option value={model._id}>
									{model.displayName}{selectedModelIds.has(model._id) ? " (also a candidate)" : ""}
								</option>
							{/each}
						</select>
					{/if}
					<div class="mt-6 border-t border-slate-200 dark:border-gray-700 pt-6">
						<EvaluationRunConfig
							config={runConfig}
							disabled={wizardBusy}
							onchange={(config) => (runConfig = config)}
						/>
					</div>
				{/if}
			</div>

			{#if submitting}
				<div class="mt-8 text-center">
					<div class="mx-auto w-10 h-10 rounded-full border-2 border-primary border-t-transparent animate-spin mb-3"></div>
					<p class="text-sm font-medium text-slate-900 dark:text-white">
						Submitting evaluation job…
					</p>
				</div>
			{/if}
		</div>
	{/if}

	<div class="mt-8 flex items-center justify-between gap-4">
		<button
			type="button"
			class="btn btn--secondary"
			disabled={currentStep === "details" || wizardBusy}
			onclick={goBack}
		>
			Back
		</button>

		<div class="flex gap-2">
			{#if currentStep === "details"}
				<button
					type="button"
					class="btn btn--primary"
					disabled={!evaluationName.trim()}
					onclick={continueFromDetails}
				>
					Continue to models
				</button>
			{:else if currentStep === "models"}
				<button
					type="button"
					class="btn btn--primary"
					disabled={selectedModelIds.size === 0 || wizardBusy}
					onclick={continueFromModels}
				>
					Continue to dataset
				</button>
			{:else if currentStep === "dataset"}
				<div class="flex flex-col items-end gap-1.5">
					{#if selectedDataset && hasReadyDataset}
						<p class="text-right text-sm text-slate-600 dark:text-slate-300">
							{selectedDataset.name} · v{selectedDatasetVersion} · {sampleCount} records
						</p>
					{/if}
					<button
						type="button"
						class="btn btn--primary"
						disabled={wizardBusy || !hasReadyDataset}
						onclick={continueFromDataset}
					>
						Continue to run
					</button>
					{#if datasetContinueHint}
						<p class="text-xs text-slate-500 dark:text-slate-400 text-right max-w-xs">
							{datasetContinueHint}
						</p>
					{/if}
				</div>
			{:else if currentStep === "run"}
				<button
					type="button"
					class="btn btn--primary"
					disabled={wizardBusy || !hasReadyDataset || selectedMetrics.length === 0}
					onclick={startRun}
				>
					{submitting ? "Submitting…" : "Submit evaluation"}
				</button>
			{/if}
		</div>
	</div>
</div>
