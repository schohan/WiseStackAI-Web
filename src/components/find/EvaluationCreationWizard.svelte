<script lang="ts">
	import { EVALUATION_METRIC_DEFINITIONS } from "../../lib/features/evaluations/workflows/runs/evaluation.schema";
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
	import { estimateEvaluationCredits, evalChecksFromMetrics } from "../../lib/features/billing/workflows/accounts/credit-costs";
	import type { WorkspaceEvaluation } from "../../lib/find/types";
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
	import { JUDGE_PROMPT_TEMPLATE_ID, metricUsesJudge, type EvaluationConfig, type EvaluationJudgeConfig } from "../../lib/features/evaluations/workflows/runs/evaluation.schema";
	import { TICKET_ROUTING_SCENARIO_ID } from "../../lib/features/evaluations/workflows/runs/ticket-routing";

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
	let draftScenarioId = $state<string>();

	let evaluationDescription = $state("");
	let draftEvaluationId = $state<string | null>(initialEvaluationId ?? null);
	let draftStatus = $state<string | null>(null);
	let sourceMatch = $state<WorkspaceEvaluation["sourceMatch"]>();
	let sourceCopied = $state(false);
	let finishedResume = $state(false);
	let copiedFrom = $state<WorkspaceEvaluation["copiedFrom"]>(undefined);
	let unavailableModelIds = $state<string[]>([]);
	let copiedJudge = $state<EvaluationJudgeConfig | undefined>(undefined);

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
	let runConfig = $state<Omit<EvaluationConfig, "metrics" | "judge">>({ runsPerSample: 1 });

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

	function metricDisplayName(id: string) {
		if (id === "accuracy") return "Accuracy";
		if (id === "formatCompliance") return "Format compliance";
		return EVALUATION_METRIC_DEFINITIONS.find((metric) => metric.id === id)?.label ?? id;
	}

	function syncUrl() {
		if (typeof window === "undefined" || !draftEvaluationId) return;
		const params = new URLSearchParams(window.location.search);
		params.set("evaluationId", draftEvaluationId);
		params.delete("scenarioId");
		history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
	}

	async function loadDraftEvaluation(evaluationId: string) {
		const res = await fetch(`/api/orgs/${orgId}/evaluations/${evaluationId}`);
		if (!res.ok) throw new Error("Could not load the evaluation draft.");
		const raw = (await res.json()) as Record<string, unknown>;
		const ev = evaluationRecordToWorkspaceEvaluation(raw);
		draftScenarioId = ev.scenarioId;
		draftEvaluationId = ev._id;
		evaluationName = ev.name;
		evaluationDescription = ev.description ?? "";
		copiedFrom = ev.copiedFrom;
		sourceMatch = ev.sourceMatch;
		selectedModelIds = new Set(ev.shortlistedModelIds?.length ? ev.shortlistedModelIds : ev.modelIds ?? []);
		if (ev.datasetId) {
			selectedDatasetId = ev.datasetId;
			selectedDatasetVersion = ev.datasetVersion ?? 1;
		}
		if (ev.defaultConfig?.metrics.length) {
			selectedMetrics = [...ev.defaultConfig.metrics];
		}
		if (ev.defaultConfig?.judge?.modelId) {
			judgeModelId = ev.defaultConfig.judge.modelId;
			copiedJudge = ev.copiedFrom ? ev.defaultConfig.judge : undefined;
		}
		if (ev.defaultConfig) {
			runConfig = {
				runsPerSample: ev.defaultConfig.runsPerSample,
				inferenceSettings: ev.defaultConfig.inferenceSettings,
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
		if (!ev.name.trim()) {
			currentStep = "details";
			return;
		}
		await loadModels();
		if (selectedModelIds.size === 0 || unavailableModelIds.length || (!ev.datasetId && sourceMatch?.unavailableModels?.length) || !modelsLoaded) {
			currentStep = "models";
			return;
		}
		await fetchDatasets();
		currentStep = hasReadyDataset ? "run" : "dataset";
	}

	async function loadModels() {
		if (modelsLoaded || modelsLoading) return;
		modelsLoading = true;
		try {
			allModels = await fetchActiveInferenceModelsForSelection();
			if (draftEvaluationId) {
				const available = new Set(allModels.map((model) => model._id));
				unavailableModelIds = [...selectedModelIds].filter((id) => !available.has(id));
				if (unavailableModelIds.length) {
					selectedModelIds = new Set([...selectedModelIds].filter((id) => available.has(id)));
				}
			}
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
		if (draftEvaluationId && !modelsLoaded) throw new Error("Load the model catalog before continuing.");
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
			selectedMetrics = selectedMetrics.filter((metric) => !metric.startsWith("routing_") || suggestedMetrics.includes(metric));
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
		if (!draftEvaluationId || wizardBusy || !hasReadyDataset || !modelsLoaded || selectedModelIds.size === 0) return;
		if (selectedMetrics.length === 0) {
			error = "Select at least one evaluation metric.";
			return;
		}
		if (needsJudge && (!judgeModelId || (copiedFrom && !judgeChoices.some((model) => model._id === judgeModelId)))) {
			error = "Select a judge model for the metrics that use an LLM judge.";
			return;
		}
		submitting = true;
		error = null;
		try {
			const judge = needsJudge
				? {
						temperature: 0,
						promptTemplateId: JUDGE_PROMPT_TEMPLATE_ID,
						...(copiedJudge?.modelId === judgeModelId ? copiedJudge : {}),
						modelId: judgeModelId,
					}
				: undefined;
			await persistDraftAndModels();
			await persistDataset();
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
			finishedResume = false;
			void loadDraftEvaluation(initialEvaluationId).catch((err: unknown) => {
				error = err instanceof Error ? err.message : "Could not load the evaluation draft.";
			}).finally(() => (finishedResume = true));
		}
	});

	$effect(() => {
		if (currentStep === "models" && !modelsLoaded && !modelLoadAttempted) {
			modelLoadAttempted = true;
			void loadModels();
		}
	});

	$effect(() => {
		if (!needsJudge || judgeChoices.length === 0) return;
		if (judgeModelId && judgeChoices.some((model) => model._id === judgeModelId)) return;
		if (copiedJudge && !judgeChoices.some((model) => model._id === copiedJudge?.modelId)) {
			judgeModelId = "";
			return;
		}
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

{#if initialEvaluationId && !finishedResume}
	<p role="status" class="text-sm text-slate-600 dark:text-slate-400">Loading your saved setup…</p>
{:else}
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

	{#if copiedFrom}
		<p class="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm dark:border-gray-700 dark:bg-gray-900">
			Copied from <span class="font-semibold">{copiedFrom.name}</span>{#if copiedFrom.runNumber} · Run #{copiedFrom.runNumber}{/if}
		</p>
		{#if unavailableModelIds.length && currentStep === "models"}
			<p role="status" class="mb-4 break-words rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
				These saved models are unavailable and were left out of the shortlist. Choose replacements if needed.
				<span class="mt-1 block">{unavailableModelIds.join(", ")}</span>
			</p>
		{/if}

	{/if}

	{#if currentStep === "models" && sourceMatch?.unavailableModels?.length}
		<p role="status" class="mb-3 text-sm text-amber-700 dark:text-amber-300">Choose replacements for unavailable match models: {sourceMatch.unavailableModels.join(", ")}.</p>
	{/if}
	{#if currentStep === "models" && modelLoadAttempted && !modelsLoaded && !modelsLoading}
		<button type="button" class="btn btn--secondary mb-4 text-sm" onclick={loadModels}>Retry loading models</button>
	{/if}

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
		{#if draftScenarioId === TICKET_ROUTING_SCENARIO_ID}
			<p class="mb-3 text-sm text-slate-600 dark:text-slate-400">
				For exact routing checks, use structured output cases with expected <code>topic</code> and <code>queue</code> strings. Include your routing rules in the input or context.
			</p>
		{/if}
		{#if currentStep === "dataset" && datasetsFetchedForEvalId && selectedDatasetId && !hasReadyDataset}
			<p role="status" class="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
				The saved dataset{selectedDataset ? ` “${selectedDataset.name}”` : ""} version {selectedDatasetVersion} is unavailable or still processing. Choose a ready version or another dataset.
			</p>
		{/if}
		{#if sourceMatch}
			<details class="card mb-4 p-4" open>
				<summary class="font-semibold">Prompt from the match</summary>
				<p class="mt-2 text-sm text-slate-600 dark:text-slate-400">Choose an existing labeled dataset or use this prompt to write cases with expected outputs.</p>
				<pre class="mt-2 wrap-anywhere whitespace-pre-wrap rounded bg-slate-50 p-3 text-sm dark:bg-gray-800">{sourceMatch.prompt}</pre>
				{#if sourceMatch.context}
					<p class="mt-2 text-sm font-medium">Context</p>
					<pre class="wrap-anywhere whitespace-pre-wrap rounded bg-slate-50 p-3 text-sm dark:bg-gray-800">{sourceMatch.context}</pre>
				{/if}
				<button type="button" class="btn btn--secondary btn--sm mt-2" onclick={async () => {
					try {
						await navigator.clipboard.writeText([sourceMatch?.prompt, sourceMatch?.context].filter(Boolean).join("\n\n"));
						sourceCopied = true;
					} catch { error = "Could not copy the prompt. You can select and copy the text above."; }
				}}>{sourceCopied ? "Copied" : "Copy prompt and context"}</button>
			</details>
		{/if}
		<EvaluationDatasetPicker
			{orgId}
			{teams}
			{activeTeamId}
			canCreate={canCreateDataset}
			matchPrompt={sourceMatch}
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
						{[...selectedModelIds].map((id) => allModels.find((model) => model._id === id)?.displayName ?? "Unavailable model").join(", ")}
					</dd>
				</div>
				<div class="flex justify-between gap-4">
					<dt class="text-slate-500 dark:text-slate-400">Dataset</dt>
					<dd class="font-medium text-slate-900 dark:text-white text-right">
						{selectedDataset?.name ?? "—"} (v{selectedDatasetVersion}, {sampleCount} records)
					</dd>
				</div>
				<div class="flex justify-between gap-4">
					<dt class="text-slate-500 dark:text-slate-400">Metrics</dt>
					<dd class="min-w-0 wrap-anywhere text-right">
						{selectedMetrics.map(metricDisplayName).join(", ") || "Choose metrics below"}
					</dd>
				</div>
				<div class="flex justify-between gap-4">
					<dt class="text-slate-500 dark:text-slate-400">Est. credits</dt>
					<dd class="font-medium text-slate-900 dark:text-white text-right">
						~{(
							estimateEvaluationCredits(selectedModelIds.size, sampleCount, evalChecksFromMetrics(selectedMetrics), {
								runsPerSample: Math.max(1, runConfig.runsPerSample || 1),
							})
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
						{#if copiedJudge && modelsLoaded && !judgeChoices.some((model) => model._id === copiedJudge?.modelId)}
							<p class="mt-1 text-sm text-amber-800 dark:text-amber-200">The copied judge model is unavailable. Select a replacement.</p>
						{/if}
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
							onchange={(config) => (runConfig = { ...config, inferenceSettings: runConfig.inferenceSettings })}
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
					disabled={selectedModelIds.size === 0 || wizardBusy || (Boolean(copiedFrom) && !modelsLoaded)}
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
					disabled={wizardBusy || !modelsLoaded || !hasReadyDataset || selectedMetrics.length === 0}
					onclick={startRun}
				>
					{submitting ? "Submitting…" : "Submit evaluation"}
				</button>
			{/if}
		</div>
	</div>
</div>
{/if}
