<script lang="ts">
	import ConfirmDialog from "../../../../components/ui/ConfirmDialog.svelte";
	import type { ModelAccess } from "../../../find/model-access";
	import { fetchModelAccess } from "../../../find/model-access-api";
	import { onMount, tick, untrack } from "svelte";
	import { isInsufficientCreditsFailure } from "../workflows/runs/benchmark-failure-message";
	import CreditAction from "../../../../components/shared/CreditAction.svelte";
	import { creditShortfallText } from "../../billing/workflows/accounts/credit-limit-view";
	import { watchCreditBalance, type LiveCredits } from "../../billing/workflows/accounts/credit-balance-events";
	import BenchmarkCreationStepper from "./BenchmarkCreationStepper.svelte";
	import BenchmarkModelShortlistEditor from "../../../../components/find/BenchmarkModelShortlistEditor.svelte";
	import { selectReadyDatasetVersion, type DatasetDisplay } from "../../../../components/datasets/dataset-display";
	import { buildDatasetsHref, currentReturnPath } from "../../../navigation/return-to";
	import BenchmarkDatasetPicker from "./BenchmarkDatasetPicker.svelte";
	import BenchmarkRunSettings from "./BenchmarkRunSettings.svelte";
	import { NO_DATASET_FACTS, fetchDatasetFacts, saveDatasetReviewed, scorableMetrics, type DatasetFacts } from "./dataset-facts";
	import { readLimits, runBlocker as firstRunBlocker, type PromptChoice, type RunConfigDraft } from "./run-settings";
	import { allowedJudges, startingJudge } from "./judge-choice";
	import type { RunControlId } from "../workflows/runs/run-controls";
	import { FIND_ROUTES, type ProjectMatchResult } from "../../../find";
	import { openBenchmarkCreationDraft, type BenchmarkCreationDraft } from "./benchmark-creation-draft";
	import {
		createDraftBenchmark,
		createBenchmarkRun,
		discardBenchmarkDraft,
		updateBenchmarkDraft,
		updateBenchmarkModelSelection,
	} from "./benchmark-api";
	import { estimateBenchmarkCredits, evalChecksFromMetrics } from "../../billing/workflows/accounts/credit-costs";
	import type { ProjectBenchmark } from "../../../find/types";
	import type { RegistryModelForMatch } from "../../../find/scenario-model-match";
	import {
		BENCHMARK_CREATION_STEPS,
		canSelectBenchmarkStep,
		benchmarkStepBlockedReason,
		type BenchmarkCreationStepId,
		stepIndex,
		defaultBenchmarkName,
		preselectedShortlist,
		shortlistWithoutImageInput,
	} from "./benchmark-creation-steps";
	import { modelReadsImages } from "../../../model-image-input";
	import { listProjectQuickCompares } from "../../../quick-compare-api";
	import { benchmarkRecordToProjectBenchmark } from "./benchmark-mapper";
	import { fetchActiveInferenceModelsForSelection } from "../../../find/inference-model-selection";
	import { JUDGE_PROMPT_TEMPLATE_ID, metricUsesJudge, type BenchmarkJudgeConfig } from "../workflows/runs/benchmark.schema";
	import { TICKET_ROUTING_SCENARIO_ID } from "../workflows/runs/ticket-routing";
	import BenchmarkSummaryRail from "./BenchmarkSummaryRail.svelte";
	import ScenarioCardGrid from "../../../../components/scenarios/ScenarioCardGrid.svelte";
	import { listBenchmarkScenarios } from "../../../find/scenario-api";
	import { datasetFitsScenario } from "../../../find/scenario-fit";
	import BenchmarkDatasetChecks from "./BenchmarkDatasetChecks.svelte";
	import { scoresForDataset } from "./dataset-scores";
	import { benchmarkMetricLabel } from "./metric-labels";
	import type { BenchmarkScenarioSummary } from "../../../find/types";
	import { fetchCollectionEvalModels } from "../../../registry/model-collection-api";
	import { casesToRun } from "../workflows/runs/run-profile";

	interface Team {
		_id: string;
		name: string;
	}

	interface Props {
		userId: string;
		orgId: string;
		projectId: string;
		activeTeamId: string;
		teams: Team[];
		canCreateDataset?: boolean;
		initialBenchmarkId?: string;
		benchmarkName?: string;
		/** Names a new benchmark ("<project> benchmark <date>") until the person renames it on the Run step. */
		projectName?: string;
		/** `?scenarioId=`: a new benchmark starts with this scenario chosen. */
		initialScenarioId?: string;
		/** `?collectionId=`: a new benchmark starts with that collection's models. */
		collectionId?: string;
		/** The project's default prompt, labelled in the prompt list. */
		projectDefaultPrompt?: { templateId: string; version: number } | null;
		/** The judge this project's latest benchmark used. */
		lastJudgeModelId?: string | null;
	}

	let {
		userId,
		orgId,
		projectId,
		activeTeamId,
		teams,
		canCreateDataset = false,
		initialBenchmarkId,
		benchmarkName = $bindable(""),
		projectName = "",
		initialScenarioId,
		collectionId,
		projectDefaultPrompt = null,
		lastJudgeModelId = null,
	}: Props = $props();

	let scenarios = $state<BenchmarkScenarioSummary[]>([]);
	let scenariosLoading = $state(true);
	let collectionTried = $state(false);

	let currentStep = $state<BenchmarkCreationStepId>("scenario");
	let nameDefaulted = $state(false);
	/** Says where a new benchmark's starting shortlist came from. */
	let preselectNote = $state<string | null>(null);
	let preselectTried = $state(false);
	/** The scenario this benchmark tests. Required before any later step; fixed once it runs. */
	let scenarioId = $state<string>("");

	let benchmarkDescription = $state("");
	/** Recommendation limits, as typed. Empty means no limit. */
	let maxLatencyText = $state("");
	let maxPerRequestText = $state("");
	/** Kept as loaded: the wizard has no field for it, and saving must not drop it. */
	let monthlyBudgetUsd = $state<number | undefined>(undefined);
	const limits = $derived(readLimits(maxLatencyText, maxPerRequestText));
	let draftBenchmarkId = $state<string | null>(null);
	let draftStatus = $state<string | null>(null);
	let sourceMatch = $state<ProjectBenchmark["sourceMatch"]>();
	let finishedResume = $state(false);
	let draftStarted = $state(false);
	let draftSaved = $state<boolean | null>(null);
	let draftStore: ReturnType<typeof openBenchmarkCreationDraft>["store"];
	let copiedFrom = $state<ProjectBenchmark["copiedFrom"]>(undefined);
	let unavailableModelIds = $state<string[]>([]);
	let copiedJudge = $state<BenchmarkJudgeConfig | undefined>(undefined);

	let allModels = $state<RegistryModelForMatch[]>([]);
	let selectedModelIds = $state<Set<string>>(new Set());
	let collectionRows = $state<ProjectMatchResult[]>([]);
	let collectionLabel = $state<string | null>(null);
	let modelsLoading = $state(false);
	let modelsLoaded = $state(false);
	let modelLoadAttempted = $state(false);

	let datasets = $state<DatasetDisplay[]>([]);
	let datasetsLoading = $state(false);
	let datasetsError = $state<string | null>(null);
	let datasetsFetchedForEvalId = $state<string | null>(null);
	let selectedDatasetId = $state("");
	let selectedDatasetVersion = $state(0);

	let submitting = $state(false);
	let discarding = $state(false);
	let error = $state<string | null>(null);

	/** What the chosen dataset version holds. */
	let datasetFacts = $state<DatasetFacts>(NO_DATASET_FACTS);
	let selectedMetrics = $state<string[]>([]);
	/** The dataset version whose suggestions and cases are loaded, and how that went. */
	let factsKey = $state<string | null>(null);
	let factsState = $state<"loading" | "ready" | "failed">("loading");
	let factsError = $state("");
	/** The dataset version the selected metrics were chosen for. */
	let metricsKey = $state<string | null>(null);
	/** The metrics that version started with, to tell them from ones the person added or removed. */
	let metricsStart: string[] | null = null;
	/** Metrics left out when the dataset changed, until the next change. */
	let droppedMetrics = $state<string[]>([]);
	/** The prompt every run sends; the server starts a new draft on the project default. */
	let promptChoice = $state<PromptChoice>(null);
	let promptProblem = $state<string | null>(null);
	let judgeModelId = $state("");
	let runConfig = $state<RunConfigDraft>({ runsPerSample: 1 });
	/** Advanced settings that can't be used as typed. */
	let controlProblems = $state<Partial<Record<RunControlId, string>>>({});
	/** Why the judge was picked, until the person picks one. */
	let judgeReason = $state<string | null>(null);
	let credits = $state<LiveCredits | null>(null);
	/** The person pressed Run while something stopped it. */
	let showBlocker = $state(false);

	const selectedDataset = $derived(
		datasets.find((d) => d._id === selectedDatasetId) ?? null,
	);

	const needsJudge = $derived(selectedMetrics.some((metric) => metricUsesJudge(metric)));
	/** The org's model access lists; the judge sees the dataset, so it must pass them like a candidate. */
	let orgAccess = $state<ModelAccess | null>(null);
	$effect(() => {
		void fetchModelAccess(orgId).then((access) => (orgAccess = access));
	});
	const judgeChoices = $derived(allowedJudges(allModels, orgAccess, selectedModelIds));

	// Cases that send images, or a dataset marked as having them, need models that read images.
	const needsImageInput = $derived(datasetFacts.needsImages || Boolean(selectedDataset?.hasImages));
	const selectedVersion = $derived(selectedDataset
		? selectReadyDatasetVersion(selectedDataset, selectedDatasetVersion)
		: undefined);
	const sampleCount = $derived(selectedVersion?.sampleCount ?? 0);
	const hasReadyDataset = $derived(!!selectedVersion);
	const datasetKey = $derived(hasReadyDataset ? `${selectedDatasetId}:${selectedDatasetVersion}` : null);
	/** False while the metrics still belong to another dataset. */
	const metricsReady = $derived(datasetKey !== null && metricsKey === datasetKey);

	const currentStepMeta = $derived(
		BENCHMARK_CREATION_STEPS.find((s) => s.id === currentStep) ?? BENCHMARK_CREATION_STEPS[0],
	);

	const scenario = $derived(
		scenarios.find((item) => item.id === scenarioId) ?? null,
	);
	const stepGate = $derived({
		hasScenario: scenarioId !== "",
		modelCount: selectedModelIds.size,
		hasDataset: hasReadyDataset,
		runsSupported: scenario?.runsSupported !== false,
	});
	const shortlistOnly = $derived(scenario?.runsSupported === false);
	// A saved draft of a shortlist-only scenario reopens on Models, where its setup ends.
	$effect(() => {
		if (shortlistOnly && (currentStep === "dataset" || currentStep === "run")) currentStep = "models";
	});
	/** The attached dataset isn't one the scenario's datasets would list as a fit. */
	const datasetMismatch = $derived(
		Boolean(scenario && selectedDataset && hasReadyDataset && !datasetFitsScenario(selectedDataset, scenario)),
	);

	const stepAccess = $derived(
		BENCHMARK_CREATION_STEPS.map((step) => ({
			selectable: step.id === currentStep || canSelectBenchmarkStep(step.id, stepGate),
			unlocked: canSelectBenchmarkStep(step.id, stepGate),
			reason: step.id === currentStep ? null : benchmarkStepBlockedReason(step.id, stepGate),
		})),
	);

	const modelsWithoutImages = $derived(
		needsImageInput ? shortlistWithoutImageInput(selectedModelIds, allModels, modelReadsImages) : [],
	);

	function removeModelsWithoutImages() {
		markDraftEdited();
		const blind = new Set(modelsWithoutImages.map((model) => model._id));
		selectedModelIds = new Set([...selectedModelIds].filter((id) => !blind.has(id)));
		if (selectedModelIds.size === 0) currentStep = "models";
	}

	const caseCount = (count: number) => `${count.toLocaleString()} ${count === 1 ? "case" : "cases"}`;
	const runCases = $derived(casesToRun(sampleCount, runConfig.caseLimit));
	const isQuickCheck = $derived(runConfig.caseLimit !== undefined && runCases < sampleCount);
	const estimate = $derived(
		metricsReady
			? estimateBenchmarkCredits(selectedModelIds.size, runCases, evalChecksFromMetrics(selectedMetrics), {
					runsPerSample: Math.max(1, runConfig.runsPerSample || 1),
				})
			: null,
	);
	/** The facts for the cases this run sends. */
	const facts = $derived(datasetFacts.run ? (isQuickCheck ? datasetFacts.run.quick : datasetFacts.run.all) : null);
	const shortOfCredits = $derived(estimate !== null && credits !== null ? creditShortfallText(credits, estimate) : null);

	const runBlocker = $derived(
		firstRunBlocker({
			facts,
			metrics: selectedMetrics,
			modelsWithoutImages: modelsWithoutImages.length,
			judgeMissing: needsJudge && !judgeChoices.some((model) => model._id === judgeModelId),
			promptProblem,
			limitProblems: limits.problems,
			controlProblems,
		}),
	);
	$effect(() => {
		if (!runBlocker) showBlocker = false;
	});

	async function goToBlocker(target?: string) {
		if (!target) return;
		if (target.startsWith("run-") && target.slice(4) in controlProblems) advancedOpen = true;
		await tick();
		const element = document.getElementById(target);
		element?.scrollIntoView({ block: "center" });
		element?.focus({ preventScroll: true });
	}

	const railModels = $derived(
		[...selectedModelIds].map((id) => ({
			id,
			name: allModels.find((model) => model._id === id)?.displayName ?? "Unavailable model",
		})),
	);
	const datasetLabel = $derived(
		selectedDataset && hasReadyDataset ? `${selectedDataset.name} · v${selectedDatasetVersion} · ${caseCount(sampleCount)}` : null,
	);
	let advancedOpen = $state(false);
	const modelsFailed = $derived(modelLoadAttempted && !modelsLoaded && !modelsLoading);

	const canDiscardDraft = $derived(draftBenchmarkId ? draftStatus === "draft" : draftStarted);
	const wizardBusy = $derived(submitting || discarding);

	const datasetContinueHint = $derived(
		currentStep === "dataset" && !hasReadyDataset
			? "Choose a dataset to continue."
			: null,
	);

	function syncUrl() {
		if (typeof window === "undefined" || !draftBenchmarkId) return;
		const params = new URLSearchParams(window.location.search);
		params.set("benchmarkId", draftBenchmarkId);
		params.delete("scenarioId");
		history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
	}

	function restoreLocalDraft(draft: BenchmarkCreationDraft) {
		draftStarted = true;
		if (draft.scenarioId) scenarioId = draft.scenarioId;
		benchmarkName = draft.name;
		benchmarkDescription = draft.description;
		selectedModelIds = new Set(draft.modelIds);
		selectedDatasetId = draft.datasetId;
		selectedDatasetVersion = draft.datasetVersion;
		selectedMetrics = draft.metrics;
		metricsKey = draft.metricsDatasetKey;
		judgeModelId = draft.judgeModelId;
		runConfig = draft.runConfig;
	}

	function clearLocalDraft() {
		draftStarted = false;
		draftStore.clear();
	}

	async function initializeDraft() {
		error = null;
		const { store, draft: localDraft } = openBenchmarkCreationDraft(
			{ userId, orgId, projectId, teamId: activeTeamId }, initialBenchmarkId,
		);
		draftStore = store;
		const benchmarkId = initialBenchmarkId ?? localDraft?.benchmarkId;
		try {
			if (benchmarkId) await loadDraftBenchmark(benchmarkId, localDraft);
			else if (localDraft) {
				restoreLocalDraft(localDraft);
				if (scenarioId && localDraft.step !== "scenario") currentStep = "models";
			} else if (initialScenarioId) {
				scenarioId = initialScenarioId;
			}
			finishedResume = true;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not load the benchmark draft.";
		}
	}

	async function loadDraftBenchmark(benchmarkId: string, localDraft: BenchmarkCreationDraft | null) {
		const res = await fetch(`/api/orgs/${orgId}/benchmarks/${benchmarkId}`);
		if (res.status === 404) {
			clearLocalDraft();
			if (!initialBenchmarkId) return;
		}
		if (!res.ok) throw new Error("Could not load the benchmark draft.");
		const raw = (await res.json()) as Record<string, unknown>;
		if (raw.projectId && String(raw.projectId) !== projectId) {
			throw new Error("This benchmark belongs to another project.");
		}
		const ev = benchmarkRecordToProjectBenchmark(raw);
		if (ev.status === "active" || ev.status === "archived") {
			clearLocalDraft();
			if (initialBenchmarkId) window.location.href = FIND_ROUTES.projectBenchmarkDetail(projectId, ev._id);
			return;
		}
		scenarioId = ev.scenarioId ?? "";
		draftBenchmarkId = ev._id;
		benchmarkName = ev.name;
		benchmarkDescription = ev.description ?? "";
		maxLatencyText = ev.requirements?.maxAvgLatencyMs != null ? String(ev.requirements.maxAvgLatencyMs) : "";
		maxPerRequestText = ev.requirements?.maxBudget?.perRequestUsd != null ? String(ev.requirements.maxBudget.perRequestUsd) : "";
		monthlyBudgetUsd = ev.requirements?.maxBudget?.monthlyUsd;
		copiedFrom = ev.copiedFrom;
		sourceMatch = ev.sourceMatch;
		promptChoice = ev.promptChoice ?? null;
		selectedModelIds = new Set(ev.shortlistedModelIds?.length ? ev.shortlistedModelIds : ev.modelIds ?? []);
		if (ev.datasetId) {
			selectedDatasetId = ev.datasetId;
			selectedDatasetVersion = ev.datasetVersion ?? 1;
		}
		if (ev.defaultConfig?.metrics.length) {
			selectedMetrics = [...ev.defaultConfig.metrics];
			metricsKey = ev.datasetId ? `${selectedDatasetId}:${selectedDatasetVersion}` : null;
		}
		if (ev.defaultConfig?.judge?.modelId) {
			judgeModelId = ev.defaultConfig.judge.modelId;
			copiedJudge = ev.copiedFrom ? ev.defaultConfig.judge : undefined;
		}
		if (ev.defaultConfig) {
			runConfig = {
				runsPerSample: ev.defaultConfig.runsPerSample,
				inferenceSettings: ev.defaultConfig.inferenceSettings,
				// Older benchmarks could set it among the provider parameters, where it can't be seen any more.
				temperature: ev.defaultConfig.temperature
					?? (typeof ev.defaultConfig.parameters?.temperature === "number" ? ev.defaultConfig.parameters.temperature : undefined),
				caseLimit: ev.defaultConfig.caseLimit,
				seed: ev.defaultConfig.seed,
				concurrency: ev.defaultConfig.concurrency,
				budget: ev.defaultConfig.budget,
				timeoutSeconds: ev.defaultConfig.timeoutSeconds,
				maxRetries: ev.defaultConfig.maxRetries,
				parameters: ev.defaultConfig.parameters,
			};
		}
		draftStatus = ev.status === "draft" ? "draft" : null;
		if (!ev.name.trim()) benchmarkName = defaultBenchmarkName(projectName);
		if (localDraft) restoreLocalDraft(localDraft);
		if (!initialBenchmarkId) syncUrl();
		if (!scenarioId) {
			currentStep = "scenario";
			return;
		}
		await loadModels();
		if (selectedModelIds.size === 0 || unavailableModelIds.length || (!ev.datasetId && sourceMatch?.unavailableModels?.length) || !modelsLoaded) {
			currentStep = "models";
			return;
		}
		if (localDraft?.step === "models" && !new URLSearchParams(window.location.search).has("datasetId")) return;
		await fetchDatasets();
		currentStep = hasReadyDataset && localDraft?.step !== "dataset" ? "run" : "dataset";
	}

	async function loadModels() {
		if (modelsLoaded || modelsLoading) return;
		modelsLoading = true;
		try {
			allModels = await fetchActiveInferenceModelsForSelection();
			if (selectedModelIds.size > 0) {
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
		if (!draftBenchmarkId) return;
		if (!force && datasetsFetchedForEvalId === draftBenchmarkId) return;

		const evalId = draftBenchmarkId;
		datasetsLoading = true;
		datasetsError = null;
		try {
			const params = new URLSearchParams({ projectId });
			const res = await fetch(`/api/orgs/${orgId}/datasets?${params.toString()}`);
			if (!res.ok) throw new Error();
			const data = (await res.json()) as { datasets: DatasetDisplay[] };
			datasets = data.datasets;
			datasetsFetchedForEvalId = evalId;
			applyLibrarySelection();
			if (currentStep === "run" && !hasReadyDataset) {
				currentStep = "dataset";
				error = "The saved dataset version is unavailable. Choose another version.";
			}
		} catch {
			datasetsError = "Couldn't load this project's datasets.";
		} finally {
			datasetsLoading = false;
		}
	}

	async function persistDraftAndModels() {
		const name = benchmarkName.trim() || defaultBenchmarkName(projectName);
		benchmarkName = name;
		// A draft resumed on the Scenario step (its models came from a comparison) hasn't loaded the catalog yet.
		if (!modelsLoaded) {
			await loadModels();
			if (!modelsLoaded) throw new Error("Could not load the model catalog. Try again.");
			if (unavailableModelIds.length) {
				throw new Error("Some shortlisted models are no longer available. Check the Models step.");
			}
		}
		if (selectedModelIds.size === 0) throw new Error("Select at least one model.");

		if (!scenarioId) throw new Error("Choose a scenario.");

		if (!draftBenchmarkId) {
			const ev = await createDraftBenchmark(orgId, {
				projectId: projectId,
				teamId: activeTeamId,
				name,
				description: benchmarkDescription.trim() || undefined,
				scenarioId,
			});
			draftBenchmarkId = ev._id;
			draftStatus = ev.status || "draft";
			datasetsFetchedForEvalId = null;
		} else {
			await updateBenchmarkDraft(orgId, draftBenchmarkId, {
				name,
				description: benchmarkDescription.trim() || undefined,
				scenarioId,
			});
		}
		syncUrl();
		await updateBenchmarkModelSelection(
			orgId,
			draftBenchmarkId,
			Array.from(selectedModelIds),
		);
	}

	async function persistDataset() {
		if (!hasReadyDataset) {
			throw new Error("Choose a ready dataset version.");
		}
		if (!draftBenchmarkId) throw new Error("Save models before attaching a dataset.");
		await updateBenchmarkDraft(orgId, draftBenchmarkId, {
			datasetId: selectedDatasetId,
			datasetVersion: selectedDatasetVersion,
		});
	}

	async function goToStep(target: BenchmarkCreationStepId) {
		if (target === currentStep || wizardBusy) return;
		if (!canSelectBenchmarkStep(target, stepGate)) return;

		error = null;
		markDraftEdited();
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
		markDraftEdited();
		const next = new Set(selectedModelIds);
		next.add(modelId);
		selectedModelIds = next;
	}

	function removeModel(modelId: string) {
		markDraftEdited();
		const next = new Set(selectedModelIds);
		next.delete(modelId);
		selectedModelIds = next;
	}

	function clearModelSelection() {
		markDraftEdited();
		selectedModelIds = new Set();
	}

	function mergeModelSelection(modelIds: string[]) {
		markDraftEdited();
		const next = new Set(selectedModelIds);
		for (const id of modelIds) next.add(id);
		selectedModelIds = next;
	}

	function handleCollectionRowsChange(rows: ProjectMatchResult[], name: string | null) {
		collectionRows = rows;
		collectionLabel = name;
	}

	function selectScenario(next: BenchmarkScenarioSummary | null) {
		const id = next?.id ?? "";
		if (id === scenarioId) return;
		markDraftEdited();
		scenarioId = id;
		// Metrics follow the scenario, so pick them again for the new one.
		selectedMetrics = [];
		metricsKey = null;
		metricsStart = null;
		droppedMetrics = [];
		factsKey = null;
	}

	function continueFromScenario() {
		void goToStep("models");
	}

	function continueFromModels() {
		void goToStep("dataset");
	}

	/** Shortlist-only scenarios: save the shortlist as a draft and go back to the benchmarks. */
	async function finishShortlist() {
		if (wizardBusy) return;
		error = null;
		submitting = true;
		try {
			await persistDraftAndModels();
			window.location.href = FIND_ROUTES.projectBenchmarks(projectId);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to save the shortlist";
			submitting = false;
		}
	}

	function selectDataset(dataset: DatasetDisplay, version?: number) {
		markDraftEdited();
		const selection = selectReadyDatasetVersion(dataset, version);
		selectedDatasetId = selection ? dataset._id : "";
		selectedDatasetVersion = selection?.version ?? 0;
		droppedMetrics = [];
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
			datasetsError = null;
		}
		selectDataset(datasets.find((dataset) => dataset._id === imported._id) ?? imported);
	}

	function continueFromDataset() {
		void goToStep("run");
	}

	/**
	 * Loads what the chosen dataset suggests and holds, then settles its metrics. A reply that lands
	 * after another dataset was chosen is ignored.
	 */
	async function loadDatasetFacts(key: string) {
		factsKey = key;
		factsState = "loading";
		datasetFacts = NO_DATASET_FACTS;
		try {
			const loaded = await fetchDatasetFacts(orgId, selectedDatasetId, selectedDatasetVersion);
			if (factsKey !== key) return;
			datasetFacts = loaded;
			// Start only with scores the dataset can give.
			const scores = scoresForDataset({
				selected: selectedMetrics,
				previousStart: metricsStart,
				scenarioMetrics: scenario?.evalMetrics,
				...scorableMetrics(loaded),
			});
			metricsStart = scores.start;
			if (metricsKey !== key) {
				selectedMetrics = scores.metrics;
				droppedMetrics = scores.dropped;
				metricsKey = key;
			}
			factsState = "ready";
		} catch {
			if (factsKey !== key) return;
			factsError = "Couldn't check this dataset, so its scores aren't chosen yet.";
			factsState = "failed";
		}
	}

	async function markDatasetReviewed() {
		if (!selectedDatasetId) return;
		const reviewedId = selectedDatasetId;
		try {
			await saveDatasetReviewed(orgId, reviewedId);
			if (selectedDatasetId === reviewedId) datasetFacts = { ...datasetFacts, reviewed: true };
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not mark the dataset reviewed.";
		}
	}

	async function startRun() {
		if (!draftBenchmarkId || wizardBusy || !metricsReady || !modelsLoaded || selectedModelIds.size === 0) return;
		error = null;
		if (runBlocker) {
			showBlocker = true;
			void goToBlocker(runBlocker.target);
			return;
		}
		submitting = true;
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
			await updateBenchmarkDraft(orgId, draftBenchmarkId, {
				requirements: {
					maxAvgLatencyMs: limits.maxAvgLatencyMs,
					maxBudget: {
						...(limits.perRequestUsd != null ? { perRequestUsd: limits.perRequestUsd } : {}),
						...(monthlyBudgetUsd != null ? { monthlyUsd: monthlyBudgetUsd } : {}),
					},
				},
				promptChoice,
				defaultConfig: {
					metrics: selectedMetrics,
					...runConfig,
					...(judge ? { judge } : {}),
				},
			});
			await createBenchmarkRun(orgId, draftBenchmarkId, {
				trigger: "initial",
				config: {
					metrics: selectedMetrics,
					...runConfig,
					...(judge ? { judge } : {}),
				},
			});
			clearLocalDraft();
			window.location.href = FIND_ROUTES.projectBenchmarkDetail(
				projectId,
				draftBenchmarkId,
			);
		} catch (err) {
			error = err instanceof Error ? err.message : "Couldn't start the benchmark. Try again.";
		} finally {
			submitting = false;
		}
	}

	function goBack() {
		error = null;
		const idx = stepIndex(currentStep);
		if (idx <= 0 || wizardBusy) return;
		markDraftEdited();
		currentStep = BENCHMARK_CREATION_STEPS[idx - 1].id;
	}

	let confirmDiscard = $state(false);

	async function discardDraft() {
		if (!canDiscardDraft || wizardBusy) return;
		discarding = true;
		error = null;
		try {
			if (draftBenchmarkId) await discardBenchmarkDraft(orgId, draftBenchmarkId);
			clearLocalDraft();
			window.location.href = FIND_ROUTES.projectBenchmarks(projectId);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not discard this benchmark";
			discarding = false;
		}
	}

	function markDraftEdited() {
		error = null;
		draftStarted = true;
	}

	onMount(() => {
		void initializeDraft();
		listBenchmarkScenarios(orgId)
			.then((list) => (scenarios = list))
			.catch(() => (scenarios = []))
			.finally(() => (scenariosLoading = false));
	});

	$effect(() => {
		// `?collectionId=` starts a new benchmark from that collection instead of the Quick Compare picks.
		if (!collectionId || collectionTried || !finishedResume || draftBenchmarkId || draftStarted || !modelsLoaded) return;
		collectionTried = true;
		preselectTried = true;
		void fetchCollectionEvalModels(orgId, collectionId)
			.then((data) => {
				const available = new Set(allModels.map((model) => model._id));
				const usable = data.modelIds.filter((id) => available.has(id));
				const skipped = data.modelIds.length - usable.length + (data.unresolvedInferenceIds?.length ?? 0);
				mergeModelSelection(usable);
				preselectNote =
					`Added ${usable.length} model${usable.length === 1 ? "" : "s"} from the collection “${data.collection.name}”.` +
					(skipped > 0 ? ` ${skipped} could not be benchmarked and ${skipped === 1 ? "was" : "were"} left out.` : "");
			})
			.catch((err) => {
				error = err instanceof Error ? err.message : "Could not load the collection's models.";
			})
			.finally(() => {
				const params = new URLSearchParams(window.location.search);
				params.delete("collectionId");
				const query = params.toString();
				history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
			});
	});

	$effect(() => {
		if (!finishedResume || !draftStarted) return;
		draftSaved = draftStore.save({
			benchmarkId: draftBenchmarkId,
			step: currentStep,
			scenarioId: scenarioId || undefined,
			name: benchmarkName,
			description: benchmarkDescription,
			modelIds: [...selectedModelIds],
			datasetId: selectedDatasetId,
			datasetVersion: selectedDatasetVersion,
			metrics: selectedMetrics,
			metricsDatasetKey: metricsKey,
			judgeModelId,
			runConfig,
		});
	});

	$effect(() => {
		if (!finishedResume || draftBenchmarkId || nameDefaulted || benchmarkName.trim() || !projectName) return;
		nameDefaulted = true;
		benchmarkName = defaultBenchmarkName(projectName);
	});

	$effect(() => {
		// A new benchmark starts from the models this project's Quick Compares picked.
		if (!finishedResume || draftStarted || draftBenchmarkId || preselectTried || collectionId || !modelsLoaded || selectedModelIds.size > 0) return;
		preselectTried = true;
		void listProjectQuickCompares(orgId, projectId)
			.then((matches) => {
				if (draftStarted || selectedModelIds.size > 0) return;
				const { modelIds, source } = preselectedShortlist(matches, allModels);
				if (modelIds.length === 0) return;
				selectedModelIds = new Set(modelIds);
				preselectNote =
					source === "winners"
						? "Shortlisted the models chosen in this project's comparisons. Add or remove models as you need."
						: "Shortlisted the models from this project's latest comparison. Add or remove models as you need.";
			})
			.catch(() => undefined);
	});

	$effect(() => {
		if (finishedResume && currentStep === "models" && !modelsLoaded && !modelLoadAttempted) {
			modelLoadAttempted = true;
			void loadModels();
		}
	});

	$effect(() => {
		if (!needsJudge || judgeChoices.length === 0) return;
		// A judge picked for them is picked again once it is also being compared.
		const ownJudgeCompared = judgeReason !== null && selectedModelIds.has(judgeModelId);
		if (judgeModelId && !ownJudgeCompared && judgeChoices.some((model) => model._id === judgeModelId)) return;
		if (copiedJudge && !judgeChoices.some((model) => model._id === copiedJudge?.modelId)) {
			judgeModelId = "";
			return;
		}
		const start = startingJudge(judgeChoices, selectedModelIds, lastJudgeModelId);
		judgeModelId = start?.model._id ?? "";
		judgeReason = start?.reason ?? null;
	});

	$effect(() => {
		if (currentStep !== "run" || !hasReadyDataset) return;
		if (!modelsLoaded && !modelsLoading && !modelLoadAttempted) {
			modelLoadAttempted = true;
			void loadModels();
		}
	});

	$effect(() => {
		if (currentStep !== "run") return;
		return watchCreditBalance(orgId, (next) => (credits = next), projectId);
	});

	$effect(() => {
		const key = datasetKey;
		if ((currentStep !== "dataset" && currentStep !== "run") || !key || factsKey === key) return;
		// Only these decide when to load; the metrics it reads must not start it again.
		untrack(() => void loadDatasetFacts(key));
	});

	$effect(() => {
		if ((currentStep !== "dataset" && currentStep !== "run") || !draftBenchmarkId) return;
		if (datasetsFetchedForEvalId === draftBenchmarkId) return;
		untrack(() => void fetchDatasets());
	});
</script>

{#snippet rail(plain: boolean)}
	<BenchmarkSummaryRail
		{scenario}
		models={railModels}
		onRemoveModel={currentStep === "run" ? undefined : removeModel}
		{datasetLabel}
		scoredMetrics={metricsReady ? selectedMetrics : undefined}
		{estimate}
		estimateNote={!hasReadyDataset ? undefined : factsState === "failed" ? "Not known yet" : "Working it out…"}
		balance={currentStep === "run" ? (credits?.available ?? null) : null}
		{plain}
		disabled={wizardBusy}
	/>
{/snippet}

{#if !finishedResume}
	{#if error}
		<p role="alert" class="mb-3 text-sm text-danger">{error}</p>
		<button type="button" class="btn btn--secondary" onclick={initializeDraft}>Retry</button>
	{:else}
		<p role="status" class="text-sm text-ink-muted">Loading your saved setup…</p>
	{/if}
{:else}
<div>
	<BenchmarkCreationStepper {currentStep} access={stepAccess} busy={wizardBusy} onselect={(step) => void goToStep(step)} />

	<div class="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
		<div>
			<h2 class="section-title">
				Step {stepIndex(currentStep) + 1} · {currentStepMeta.label}
			</h2>
			<p class="mt-1 text-sm text-ink-muted">
				{currentStepMeta.description}
			</p>
		</div>
			{#if draftStarted && draftSaved !== null}
				<p role="status" class="text-sm text-ink-subtle">
					{draftSaved ? "Draft saved in this browser" : "Draft could not be saved in this browser"}
				</p>
			{/if}
		</div>

	{#if copiedFrom}
		<p class="panel panel--muted mb-4 text-sm text-ink">
			Copied from <span class="font-semibold">{copiedFrom.name}</span>{#if copiedFrom.runNumber} · Run #{copiedFrom.runNumber}{/if}
		</p>
	{/if}
	{#if unavailableModelIds.length && currentStep === "models"}
		<p role="status" class="notice notice--warning mb-4 break-words px-4 py-3 text-sm">
			These saved models are unavailable and were left out of the shortlist. Choose replacements if needed.
			<span class="mt-1 block">{unavailableModelIds.join(", ")}</span>
		</p>
	{/if}

	{#if currentStep === "models" && sourceMatch?.unavailableModels?.length}
		<p role="status" class="notice notice--warning mb-4 px-4 py-3 text-sm">Choose replacements for unavailable models from the comparison: {sourceMatch.unavailableModels.join(", ")}.</p>
	{/if}
	{#if currentStep === "models" && preselectNote}
		<p role="status" class="mb-3 text-sm text-ink-muted">{preselectNote}</p>
	{/if}
	{#if currentStep === "models" && modelLoadAttempted && !modelsLoaded && !modelsLoading}
		<button type="button" class="btn btn--secondary mb-4 text-sm" onclick={loadModels}>Retry loading models</button>
	{/if}


	{#if currentStep === "scenario"}
		<ScenarioCardGrid
			{scenarios}
			selectedId={scenarioId}
			onselect={selectScenario}
			loading={scenariosLoading}
			disabled={wizardBusy}
			allowBlank={false}
		/>
	{:else if currentStep === "models"}
		{#if shortlistOnly}
			<p role="status" class="notice notice--info mb-4 px-4 py-3 text-sm">
				Runs can't call {scenario?.title} models yet, so there's no dataset or run to set up. Shortlist the models you want, then choose Done to keep them as a draft.
			</p>
		{/if}
		<BenchmarkModelShortlistEditor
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
			requireImageInput={needsImageInput}
			initialDiscovery={scenario?.discovery ?? null}
		/>
	{:else}
	<div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
	<div class="min-w-0">
	{#if currentStep === "dataset"}
		{#if scenarioId === TICKET_ROUTING_SCENARIO_ID}
			<p class="mb-3 text-sm text-ink-muted">
				For exact routing checks, use structured output cases with expected <code>topic</code> and <code>queue</code> strings. Include your routing rules in the input or context.
			</p>
		{/if}
		{#if datasetsFetchedForEvalId && selectedDatasetId && !hasReadyDataset}
			<p role="status" class="notice notice--warning mb-4 px-4 py-3 text-sm">
				The saved dataset{selectedDataset ? ` “${selectedDataset.name}”` : ""} version {selectedDatasetVersion} is unavailable or still processing. Choose a ready version or another dataset.
			</p>
		{/if}
		<BenchmarkDatasetPicker
			{orgId}
			canCreate={canCreateDataset}
			matchPrompt={sourceMatch}
			promptDatasetName={benchmarkName}
			projectId={projectId}
			scenarioId={scenario?.id}
			{scenario}
			{datasets}
			loading={datasetsLoading}
			loadError={datasetsError}
			onretry={() => void fetchDatasets(true)}
			{selectedDatasetId}
			{selectedDatasetVersion}
			onselect={selectDataset}
			onimported={handleSampleImported}
			libraryHref={draftBenchmarkId && typeof window !== "undefined"
				? buildDatasetsHref({ projectId, returnTo: currentReturnPath() })
				: undefined}
		>
			{#snippet checks()}
				<BenchmarkDatasetChecks
					state={factsState}
					error={factsError}
					mismatch={datasetMismatch ? (scenario?.title ?? null) : null}
					personalData={selectedVersion?.piiStatus === "findings"}
					warnings={datasetFacts.warnings}
					reviewed={datasetFacts.reviewed}
					{modelsWithoutImages}
					disabled={wizardBusy}
					onretry={() => (factsKey = null)}
					onreviewed={() => void markDatasetReviewed()}
					onremovemodels={removeModelsWithoutImages}
				/>
			{/snippet}
		</BenchmarkDatasetPicker>
	{:else if currentStep === "run"}
		<details class="card mb-4 p-4 lg:hidden">
			<summary class="card-title cursor-pointer">What will run</summary>
			<div class="mt-4">{@render rail(true)}</div>
		</details>
		<div class="card divide-y divide-line [&>*]:p-5">
			{#if factsState === "failed"}
				<div>
					<div class="notice notice--danger flex flex-wrap items-center justify-between gap-3">
						<p role="alert">{factsError}</p>
						<button type="button" class="btn btn--secondary btn--sm" onclick={() => (factsKey = null)}>Retry</button>
					</div>
				</div>
			{:else if !metricsReady || factsState === "loading"}
				<p class="text-sm text-ink-subtle" role="status">Checking what this dataset can be scored on…</p>
			{:else}
				<BenchmarkRunSettings
					{orgId}
					{projectId}
					dataset={datasetFacts}
					{facts}
					{sampleCount}
					modelIds={selectedModelIds}
					bind:selectedMetrics
					{judgeChoices}
					judgesLoading={!modelsLoaded && !modelsFailed}
					bind:judgeModelId
					bind:judgeReason
					copiedJudgeUnavailable={Boolean(copiedJudge && modelsLoaded && !judgeChoices.some((model) => model._id === copiedJudge?.modelId))}
					bind:runConfig
					bind:promptChoice
					{projectDefaultPrompt}
					bind:promptProblem
					bind:latencyText={maxLatencyText}
					bind:perRequestText={maxPerRequestText}
					limitProblems={limits.problems}
					bind:controlProblems
					bind:advancedOpen
					disabled={wizardBusy}
					onedit={markDraftEdited}
				>
					{#snippet notices()}
						{#if modelsWithoutImages.length > 0}
							<div id="run-images" tabindex="-1" class="outline-none">
								<BenchmarkDatasetChecks {modelsWithoutImages} disabled={wizardBusy} onremovemodels={removeModelsWithoutImages} />
							</div>
						{/if}
						{#if facts?.problem}<p role="alert" class="notice notice--danger">{facts.problem}</p>{/if}
						{#if droppedMetrics.length > 0}
							<p role="status" class="notice notice--info">
								Scores changed to suit {selectedDataset?.name}. Left out: {droppedMetrics.map(benchmarkMetricLabel).join(", ")}.
							</p>
						{/if}
					{/snippet}
				</BenchmarkRunSettings>
			{/if}

			<section class="space-y-3">
				<div>
					<label class="form-label" for="eval-title">Benchmark name</label>
					<input id="eval-title" type="text" class="form-input mt-1" bind:value={benchmarkName} oninput={markDraftEdited} maxlength={120} disabled={wizardBusy}
						placeholder={defaultBenchmarkName(projectName)} />
				</div>
				<div>
					<label class="form-label" for="eval-description">What will this decide? <span class="font-normal text-ink-subtle">(optional)</span></label>
					<textarea id="eval-description" class="form-input mt-1" rows="2" bind:value={benchmarkDescription} oninput={markDraftEdited} disabled={wizardBusy}></textarea>
				</div>
			</section>
		</div>
		{/if}
	</div>
		<div class={currentStep === "run" ? "max-lg:hidden" : ""}>{@render rail(false)}</div>
	</div>
	{/if}

	<div class="sticky bottom-0 z-10 mt-8 -mx-1 border-t border-line bg-canvas/95 px-1 backdrop-blur">
	{#if error}
		<div class="notice notice--danger mt-3" role="alert">
			{error}
			{#if isInsufficientCreditsFailure(error)}<CreditAction {orgId} {projectId} needed={estimate ?? undefined} newTab />{/if}
		</div>
	{:else if currentStep === "run" && modelsFailed}
		<div class="notice notice--danger mt-3 flex flex-wrap items-center justify-between gap-3" role="alert">
			<p>Couldn't load the models.</p>
			<button type="button" class="btn btn--secondary btn--sm" onclick={loadModels}>Retry</button>
		</div>
	{:else if currentStep === "run" && showBlocker && runBlocker}
		<div class="notice notice--warning mt-3" role="alert">
			{runBlocker.message}
			{#if runBlocker.target}<button type="button" class="link ml-1" onclick={() => goToBlocker(runBlocker?.target)}>Show me</button>{/if}
		</div>
	{:else if currentStep === "run" && shortOfCredits}
		<div class="notice notice--warning mt-3" role="status">
			{shortOfCredits} <CreditAction {orgId} {projectId} needed={estimate ?? undefined} newTab />
		</div>
	{/if}
	<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
		<p class="order-first w-full truncate text-xs text-ink-muted sm:order-none sm:w-auto sm:text-sm" aria-live="polite">
			{[
				`${selectedModelIds.size} model${selectedModelIds.size === 1 ? "" : "s"}`,
				...(currentStep === "dataset" && selectedDataset && hasReadyDataset ? [`${selectedDataset.name} v${selectedDatasetVersion}`] : []),
				...(estimate !== null ? [caseCount(runCases), `~${estimate.toLocaleString()} credits`] : []),
			].join(" · ")}
		</p>
		<div class="flex items-center gap-3 sm:order-first">
			<button
				type="button"
				class="btn btn--secondary"
				disabled={currentStep === "scenario" || wizardBusy}
				onclick={goBack}
			>
				Back
			</button>
			{#if canDiscardDraft}
				<button aria-busy={discarding} type="button" class="link whitespace-nowrap text-sm" disabled={wizardBusy} onclick={() => (confirmDiscard = true)}>
					{discarding ? "Discarding…" : "Discard draft"}
				</button>
				<ConfirmDialog
					bind:open={confirmDiscard}
					title={benchmarkName.trim() ? `Discard “${benchmarkName.trim()}”?` : "Discard this draft?"}
					confirmLabel="Discard draft"
					tone="danger"
					busy={discarding}
					onconfirm={discardDraft}
				>
					<p>This draft has not been run. It will be permanently removed.</p>
				</ConfirmDialog>
			{/if}
		</div>

		<div class="flex gap-2">
			{#if currentStep === "scenario"}
				<button
					type="button"
					class="btn btn--primary"
					disabled={!scenarioId || wizardBusy}
					onclick={continueFromScenario}
				>
					<span>Continue <span class="max-sm:sr-only">to models</span></span>
				</button>
			{:else if currentStep === "models" && shortlistOnly}
				<button
					aria-busy={submitting}
					type="button"
					class="btn btn--primary"
					disabled={selectedModelIds.size === 0 || wizardBusy || !modelsLoaded}
					onclick={finishShortlist}
				>
					{submitting ? "Saving…" : "Done"}
				</button>
			{:else if currentStep === "models"}
				<button
					type="button"
					class="btn btn--primary"
					disabled={selectedModelIds.size === 0 || wizardBusy || !modelsLoaded}
					onclick={continueFromModels}
				>
					<span>Continue <span class="max-sm:sr-only">to dataset</span></span>
				</button>
			{:else if currentStep === "dataset"}
				<div class="flex flex-col items-end gap-1.5">
					<button
						type="button"
						class="btn btn--primary"
						disabled={wizardBusy || !hasReadyDataset}
						onclick={continueFromDataset}
					>
						<span>Continue <span class="max-sm:sr-only">to run</span></span>
					</button>
					{#if datasetContinueHint}
						<p class="text-xs text-ink-subtle text-right max-w-xs">
							{datasetContinueHint}
						</p>
					{/if}
				</div>
			{:else if currentStep === "run"}
				<button aria-busy={submitting}
					type="button"
					class="btn btn--primary"
					disabled={wizardBusy || !modelsLoaded || !metricsReady || factsState !== "ready" || shortOfCredits !== null}
					onclick={startRun}
				>
					{#if submitting}Starting…{:else}<span>Run benchmark{#if estimate !== null}<span class="max-sm:sr-only">{` · ${estimate.toLocaleString()} credits`}</span>{/if}</span>{/if}
				</button>
			{/if}
		</div>
	</div>
	</div>
</div>
{/if}
