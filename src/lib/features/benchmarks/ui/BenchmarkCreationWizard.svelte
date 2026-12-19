<script lang="ts">
	import ConfirmDialog from "../../../../components/ui/ConfirmDialog.svelte";
	import { filterModels } from "../../../find/model-filter";
	import { modelAccessGap, type ModelAccess } from "../../../find/model-access";
	import { fetchModelAccess } from "../../../find/model-access-api";
	import { onMount, untrack } from "svelte";
	import BenchmarkCreationStepper from "./BenchmarkCreationStepper.svelte";
	import BenchmarkModelShortlistEditor from "../../../../components/find/BenchmarkModelShortlistEditor.svelte";
	import { selectReadyDatasetVersion, type DatasetDisplay } from "../../../../components/datasets/dataset-display";
	import { buildDatasetsHref, currentReturnPath } from "../../../navigation/return-to";
	import BenchmarkDatasetPicker from "./BenchmarkDatasetPicker.svelte";
	import BenchmarkMetricsChecklist from "./BenchmarkMetricsChecklist.svelte";
	import BenchmarkRunConfig from "./BenchmarkRunConfig.svelte";
	import BenchmarkPromptPicker from "./BenchmarkPromptPicker.svelte";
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
		casesNeedImages,
		shortlistWithoutImageInput,
	} from "./benchmark-creation-steps";
	import { modelReadsImages } from "../../../model-image-input";
	import { listProjectQuickCompares } from "../../../quick-compare-api";
	import { benchmarkRecordToProjectBenchmark } from "./benchmark-mapper";
	import { fetchActiveInferenceModelsForSelection } from "../../../find/inference-model-selection";
	import type { GoldenDatasetCaseKind, GoldenDatasetSample } from "../../golden-datasets/workflows/datasets/golden-dataset.schema";
	import { retrieverMetricsAvailable } from "../../golden-datasets/workflows/datasets/dataset-profile";
	import { JUDGE_PROMPT_TEMPLATE_ID, metricUsesJudge, type BenchmarkConfig, type BenchmarkJudgeConfig } from "../workflows/runs/benchmark.schema";
	import { TICKET_ROUTING_SCENARIO_ID } from "../workflows/runs/ticket-routing";
	import BenchmarkSummaryRail from "./BenchmarkSummaryRail.svelte";
	import ScenarioCardGrid from "../../../../components/scenarios/ScenarioCardGrid.svelte";
	import { listBenchmarkScenarios } from "../../../find/scenario-api";
	import { datasetFitsScenario } from "../../../find/scenario-fit";
	import BenchmarkDatasetChecks from "./BenchmarkDatasetChecks.svelte";
	import { metricChoices, scoresForDataset } from "./dataset-scores";
	import { benchmarkMetricLabel } from "./metric-labels";
	import type { BenchmarkScenarioSummary, ProjectCompliance } from "../../../find/types";
	import { fetchCollectionEvalModels } from "../../../registry/model-collection-api";
	import {
		QUICK_CHECK_CASES,
		RUN_PROFILES,
		applyRunProfile,
		casesToRun,
		detectRunProfile,
	} from "../workflows/runs/run-profile";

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
		/** The project's compliance requirements; models that miss them are not offered. */
		projectCompliance?: ProjectCompliance | null;
		/** The project's default prompt, labelled in the prompt list. */
		projectDefaultPrompt?: { templateId: string; version: number } | null;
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
		projectCompliance = null,
		projectDefaultPrompt = null,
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
	const parsedLimits = $derived.by(() => {
		const read = (text: string) => {
			const trimmed = text.trim();
			if (!trimmed) return { value: null, valid: true };
			const value = Number(trimmed);
			return Number.isFinite(value) && value > 0 ? { value, valid: true } : { value: null, valid: false };
		};
		const latency = read(maxLatencyText);
		const perRequest = read(maxPerRequestText);
		return {
			valid: latency.valid && perRequest.valid,
			requirements: {
				maxAvgLatencyMs: latency.value,
				maxBudget: {
					...(perRequest.value != null ? { perRequestUsd: perRequest.value } : {}),
					...(monthlyBudgetUsd != null ? { monthlyUsd: monthlyBudgetUsd } : {}),
				},
			},
		};
	});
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

	let suggestedMetrics = $state<string[]>([]);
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
	let taskKinds = $state<GoldenDatasetCaseKind[]>([]);
	let datasetWarnings = $state<string[]>([]);
	let datasetReviewed = $state(true);
	let includeRetrieverMetrics = $state(false);
	/** The chosen dataset sends images, so every shortlisted model must read them. */
	let datasetNeedsImages = $state(false);
	/** The prompt every run sends; the server starts a new draft on the project default. */
	let promptChoice = $state<{ templateId: string; version: number } | null>(null);
	let promptProblem = $state<string | null>(null);
	/** A first page of the dataset's cases, to check the prompt's slots before running. */
	let datasetSamples = $state<GoldenDatasetSample[]>([]);
	let judgeModelId = $state("");
	let runConfig = $state<Omit<BenchmarkConfig, "metrics" | "judge">>({ runsPerSample: 1 });
	let runParametersText = $state<string>();

	const selectedDataset = $derived(
		datasets.find((d) => d._id === selectedDatasetId) ?? null,
	);

	const needsJudge = $derived(selectedMetrics.some((metric) => metricUsesJudge(metric)));
	/** The org's model access lists; the judge sees the dataset, so it must pass them like a candidate. */
	let orgAccess = $state<ModelAccess | null>(null);
	$effect(() => {
		void fetchModelAccess(orgId).then((access) => (orgAccess = access));
	});
	const judgeChoices = $derived(
		filterModels(allModels, {
			orgGap: (model) => modelAccessGap({ creatorSlug: model.creatorSlug ?? model.identifier.split("/")[0].toLowerCase(), hosts: model.hosts }, orgAccess),
			compliance: projectCompliance,
			complianceOf: (model) => model.compliance,
			discoveryCapabilitiesOf: () => [],
		}).allowed.sort((left, right) => {
			const leftCandidate = selectedModelIds.has(left._id) ? 1 : 0;
			const rightCandidate = selectedModelIds.has(right._id) ? 1 : 0;
			return leftCandidate - rightCandidate || left.displayName.localeCompare(right.displayName);
		}),
	);

	// Cases that send images, or a dataset marked as having them, need models that read images.
	const needsImageInput = $derived(datasetNeedsImages || Boolean(selectedDataset?.hasImages));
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
	const runProfile = $derived(detectRunProfile(runConfig));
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

	function setRunSize(quick: boolean) {
		markDraftEdited();
		const { caseLimit: _limit, ...rest } = runConfig;
		runConfig = quick ? { ...rest, caseLimit: QUICK_CHECK_CASES } : rest;
	}

	function setRunProfile(profile: (typeof RUN_PROFILES)[number]["id"]) {
		markDraftEdited();
		runConfig = applyRunProfile(profile, runConfig);
	}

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
		runParametersText = draft.parametersText;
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
				temperature: ev.defaultConfig.temperature,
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
		suggestedMetrics = [];
		taskKinds = [];
		datasetSamples = [];
		datasetWarnings = [];
		datasetReviewed = true;
		datasetNeedsImages = false;
		includeRetrieverMetrics = false;
		const base = `/api/orgs/${orgId}/datasets/${selectedDatasetId}`;
		const version = selectedDatasetVersion;
		try {
			const [suggestions, cases] = await Promise.all(
				[`${base}/suggested-metrics?version=${version}`, `${base}/versions?version=${version}&limit=100`].map(async (url) => {
					const res = await fetch(url);
					if (!res.ok) throw new Error();
					return (await res.json()) as {
						suggestedMetrics?: string[];
						samples?: GoldenDatasetSample[];
						metadata?: { warnings?: string[]; reviewStatus?: string };
					};
				}),
			);
			if (factsKey !== key) return;
			const samples = cases.samples ?? [];
			datasetSamples = samples;
			taskKinds = [...new Set(samples.map((sample) => sample.kind).filter((kind): kind is GoldenDatasetCaseKind => !!kind))];
			datasetReviewed = cases.metadata?.reviewStatus !== "unreviewed";
			datasetWarnings = (cases.metadata?.warnings ?? []).filter((warning) => !warning.includes("has not been reviewed"));
			includeRetrieverMetrics = retrieverMetricsAvailable(samples);
			datasetNeedsImages = casesNeedImages(samples);
			suggestedMetrics = suggestions.suggestedMetrics ?? [];
			const scores = scoresForDataset({
				selected: selectedMetrics,
				previousStart: metricsStart,
				suggested: suggestedMetrics,
				scenarioMetrics: scenario?.evalMetrics,
				choices: metricChoices(suggestedMetrics, taskKinds, includeRetrieverMetrics),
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
		const res = await fetch(`/api/orgs/${orgId}/datasets/${reviewedId}`, {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ reviewStatus: "reviewed" }),
		});
		if (!res.ok) {
			error = "Could not mark the dataset reviewed.";
			return;
		}
		if (selectedDatasetId === reviewedId) datasetReviewed = true;
	}

	async function startRun() {
		if (!draftBenchmarkId || wizardBusy || !metricsReady || !modelsLoaded || selectedModelIds.size === 0) return;
		if (selectedMetrics.length === 0) {
			error = "Select at least one benchmark metric.";
			return;
		}
		if (needsJudge && (!judgeModelId || (copiedFrom && !judgeChoices.some((model) => model._id === judgeModelId)))) {
			error = "Select a judge model for the metrics that use an LLM judge.";
			return;
		}
		if (!parsedLimits.valid) {
			error = "Limits must be positive numbers, or left empty.";
			return;
		}
		if (promptProblem) {
			error = promptProblem;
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
			await updateBenchmarkDraft(orgId, draftBenchmarkId, {
				requirements: parsedLimits.requirements,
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
			error = err instanceof Error ? err.message : "Failed to submit benchmark";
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
			parametersText: runParametersText,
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

	{#if error}
		<div class="notice notice--danger mb-5 px-4 py-3" role="alert">
			<p class="text-sm">
				{error}
				{#if error.toLowerCase().includes("credit")}
					<a href="/app/settings/billing" class="ml-1 font-medium text-primary hover:underline">
						Add credits
					</a>
				{/if}
			</p>
		</div>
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
			{projectCompliance}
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
					warnings={datasetWarnings}
					reviewed={datasetReviewed}
					{modelsWithoutImages}
					disabled={wizardBusy}
					onretry={() => (factsKey = null)}
					onreviewed={() => void markDatasetReviewed()}
					onremovemodels={removeModelsWithoutImages}
				/>
			{/snippet}
		</BenchmarkDatasetPicker>
	{:else if currentStep === "run"}
		<div class="panel p-6">
			<div class="form-group">
				<label class="form-label" for="eval-title">Benchmark name</label>
				<input id="eval-title" type="text" class="form-input" bind:value={benchmarkName} oninput={markDraftEdited} maxlength={120} disabled={wizardBusy} />
			</div>
			<div class="form-group mt-3">
				<label class="form-label" for="eval-description">Description <span class="font-normal text-ink-subtle">(optional)</span></label>
				<textarea
					id="eval-description"
					class="form-input"
					rows="2"
					bind:value={benchmarkDescription}
					oninput={markDraftEdited}
					disabled={wizardBusy}
					placeholder="What decision should this run support?"
				></textarea>
			</div>
			<div class="mt-6 border-t border-line pt-6">
				{#if !metricsReady && factsState !== "failed"}
					<p class="text-sm text-ink-subtle" role="status">Choosing scores for this dataset…</p>
				{:else if factsState === "failed"}
					<div class="notice notice--danger flex flex-wrap items-center justify-between gap-3">
						<p role="alert">{factsError}</p>
						<button type="button" class="btn btn--secondary btn--sm" onclick={() => (factsKey = null)}>Retry</button>
					</div>
				{:else}
					{#if modelsWithoutImages.length > 0}
						<div class="mb-4">
							<BenchmarkDatasetChecks {modelsWithoutImages} disabled={wizardBusy} onremovemodels={removeModelsWithoutImages} />
						</div>
					{/if}
					{#if droppedMetrics.length > 0}
						<p role="status" class="notice notice--info mb-4">
							Scores changed to suit {selectedDataset?.name}. Left out: {droppedMetrics.map(benchmarkMetricLabel).join(", ")}.
						</p>
					{/if}
					<BenchmarkPromptPicker
						{orgId}
						{projectId}
						value={promptChoice}
						projectDefault={projectDefaultPrompt}
						samples={datasetSamples}
						disabled={wizardBusy}
						onchange={(choice) => {
							promptChoice = choice;
							markDraftEdited();
						}}
						onproblem={(problem) => (promptProblem = problem)}
					/>
					<BenchmarkMetricsChecklist
						{suggestedMetrics}
						{taskKinds}
						{includeRetrieverMetrics}
						bind:selectedMetrics
						onchange={markDraftEdited}
						disabled={wizardBusy}
					/>
					{#if needsJudge}
						<label class="mt-4 block text-sm font-medium text-ink" for="judge-model">
							Judge model
						</label>
						{#if copiedJudge && modelsLoaded && !judgeChoices.some((model) => model._id === copiedJudge?.modelId)}
							<p class="mt-1 text-sm text-amber-700 dark:text-amber-300">The copied judge model is unavailable. Select a replacement.</p>
						{/if}
						<p class="text-xs text-ink-subtle mt-0.5 mb-2">
							Scores faithfulness and factual correctness. A candidate used as the judge is left out of the automatic rank.
						</p>
						<select
							id="judge-model"
							class="form-input"
							bind:value={judgeModelId}
							onchange={markDraftEdited}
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
					{#if sampleCount <= QUICK_CHECK_CASES}
						<div class="mt-6 mb-5">
							<p class="text-sm font-semibold text-ink">Run size</p>
							<p class="mt-0.5 text-xs text-ink-subtle">All {caseCount(sampleCount)}. With this few, a full run is already quick.</p>
						</div>
					{:else}
					<fieldset class="mt-6 mb-5">
						<legend class="mb-2 text-sm font-semibold text-ink">Run size</legend>
						<div class="grid gap-2 sm:grid-cols-2">
							<label class="card p-3 flex gap-2 cursor-pointer {isQuickCheck ? 'ring-2 ring-primary bg-primary/5' : ''}">
								<input type="radio" name="run-size" checked={isQuickCheck} disabled={wizardBusy} onchange={() => setRunSize(true)} />
								<span>
									<span class="block text-sm font-medium text-ink">Quick check</span>
									<span class="block text-xs text-ink-subtle">The first {QUICK_CHECK_CASES} cases. Cheaper, for a first look.</span>
								</span>
							</label>
							<label class="card p-3 flex gap-2 cursor-pointer {!isQuickCheck ? 'ring-2 ring-primary bg-primary/5' : ''}">
								<input type="radio" name="run-size" checked={!isQuickCheck} disabled={wizardBusy} onchange={() => setRunSize(false)} />
								<span>
									<span class="block text-sm font-medium text-ink">Full run</span>
									<span class="block text-xs text-ink-subtle">All {sampleCount} cases. Use this for a decision.</span>
								</span>
							</label>
						</div>
					</fieldset>
					{/if}
					<fieldset>
						<legend class="text-sm font-semibold text-ink mb-2">Profile</legend>
						<div class="grid gap-2 sm:grid-cols-2">
							{#each RUN_PROFILES as profile (profile.id)}
								<label class="card p-3 flex gap-2 cursor-pointer {runProfile === profile.id ? 'ring-2 ring-primary bg-primary/5' : ''}">
									<input type="radio" name="run-profile" checked={runProfile === profile.id} disabled={wizardBusy} onchange={() => setRunProfile(profile.id)} />
									<span>
										<span class="block text-sm font-medium text-ink">{profile.label}</span>
										<span class="block text-xs text-ink-subtle">{profile.detail}</span>
									</span>
								</label>
							{/each}
						</div>
						{#if runProfile === "custom"}
							<p class="mt-2 text-xs text-ink-subtle">Custom: you changed repetitions or temperature under Advanced.</p>
						{/if}
					</fieldset>
					<fieldset class="mt-6 border-t border-line pt-4">
						<legend class="text-sm font-semibold text-ink">
							Limits <span class="font-normal text-ink-subtle">(optional)</span>
						</legend>
						<p class="text-xs text-ink-subtle mt-0.5 mb-3">
							Models over a limit still run, but are not recommended. Both are measured in this run.
						</p>
						<div class="grid gap-3 sm:grid-cols-2">
							<div>
								<label class="form-label" for="limit-latency">Max average latency (ms)</label>
								<input id="limit-latency" type="text" inputmode="numeric" class="form-input" placeholder="No limit" bind:value={maxLatencyText} oninput={markDraftEdited} disabled={wizardBusy} />
							</div>
							<div>
								<label class="form-label" for="limit-per-request">Max cost per request (USD)</label>
								<input id="limit-per-request" type="text" inputmode="decimal" class="form-input" placeholder="No limit" bind:value={maxPerRequestText} oninput={markDraftEdited} disabled={wizardBusy} />
							</div>
						</div>
					</fieldset>
					<details class="mt-6 border-t border-line pt-4" bind:open={advancedOpen}>
						<summary class="cursor-pointer text-sm font-semibold text-ink">
							Advanced
							<span class="ml-1 font-normal text-ink-subtle">
								· {runConfig.runsPerSample || 1}× per case{runConfig.temperature !== undefined ? `, temperature ${runConfig.temperature}` : ""}{runConfig.seed !== undefined ? `, seed ${runConfig.seed}` : ""}{runConfig.budget?.maxCostUsd !== undefined ? `, cap $${runConfig.budget.maxCostUsd}` : ""}
							</span>
						</summary>
						<div class="mt-4">
						<BenchmarkRunConfig
							config={runConfig}
							bind:parametersText={() => runParametersText, (value) => {
								runParametersText = value;
								markDraftEdited();
							}}
							disabled={wizardBusy}
								onchange={(config) => {
									markDraftEdited();
									const next = {
										...config,
										inferenceSettings: runConfig.inferenceSettings,
										caseLimit: runConfig.caseLimit,
									};
									runConfig = { ...next, runProfile: detectRunProfile(next) };
								}}
							/>
						</div>
					</details>
				{/if}
			</div>

				{#if submitting}
					<div class="mt-8 text-center">
						<div class="mx-auto w-10 h-10 rounded-full border-2 border-primary border-t-transparent animate-spin mb-3"></div>
						<p class="text-sm font-medium text-ink">
							Submitting benchmark job…
						</p>
					</div>
				{/if}
			</div>
		{/if}
	</div>
		<BenchmarkSummaryRail
			{scenario}
			models={railModels}
			onRemoveModel={currentStep === "run" ? undefined : removeModel}
			{datasetLabel}
			scoredMetrics={metricsReady ? selectedMetrics : undefined}
			{estimate}
			estimateNote={!hasReadyDataset ? undefined : factsState === "failed" ? "Not known yet" : "Working it out…"}
			disabled={wizardBusy}
		/>
	</div>
	{/if}

	<div class="sticky bottom-0 z-10 mt-8 -mx-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line bg-canvas/95 px-1 py-3 backdrop-blur">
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
					disabled={wizardBusy || !modelsLoaded || !metricsReady || selectedMetrics.length === 0 || modelsWithoutImages.length > 0}
					onclick={startRun}
				>
					{submitting ? "Submitting…" : "Submit benchmark"}
				</button>
			{/if}
		</div>
	</div>
</div>
{/if}
