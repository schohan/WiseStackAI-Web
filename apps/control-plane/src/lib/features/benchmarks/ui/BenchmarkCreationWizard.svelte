<script lang="ts">
	import { filterModels } from "../../../find/model-filter";
	import { modelAccessGap, type ModelAccess } from "../../../find/model-access";
	import { fetchModelAccess } from "../../../find/model-access-api";
	import { onMount } from "svelte";
	import { BENCHMARK_METRIC_DEFINITIONS } from "../workflows/runs/benchmark.schema";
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
	import { preselectMetrics } from "../../../find/scenario-fit";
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
	let sourceCopied = $state(false);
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
	let restoredMetricsKey: string | null = null;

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

	const currentStepMeta = $derived(
		BENCHMARK_CREATION_STEPS.find((s) => s.id === currentStep) ?? BENCHMARK_CREATION_STEPS[0],
	);

	const stepGate = $derived({
		hasScenario: scenarioId !== "",
		modelCount: selectedModelIds.size,
		hasDataset: hasReadyDataset,
	});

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

	const scenario = $derived(
		scenarios.find((item) => item.id === scenarioId) ?? null,
	);
	const runCases = $derived(casesToRun(sampleCount, runConfig.caseLimit));
	const isQuickCheck = $derived(runConfig.caseLimit !== undefined && runCases < sampleCount);
	const estimate = $derived(
		hasReadyDataset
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
		selectedDataset && hasReadyDataset ? `${selectedDataset.name} · v${selectedDatasetVersion} · ${sampleCount} cases` : null,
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
			? "Choose a ready dataset version to continue."
			: null,
	);

	function metricDisplayName(id: string) {
		if (id === "accuracy") return "Accuracy";
		if (id === "formatCompliance") return "Format compliance";
		return BENCHMARK_METRIC_DEFINITIONS.find((metric) => metric.id === id)?.label ?? id;
	}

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
		restoredMetricsKey = draft.metricsDatasetKey;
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
		try {
			const params = new URLSearchParams({ projectId });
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
		const name = benchmarkName.trim() || defaultBenchmarkName(projectName);
		benchmarkName = name;
		if (!modelsLoaded) throw new Error("Load the model catalog before continuing.");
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
		metricsFetchedKey = null;
		restoredMetricsKey = null;
	}

	function continueFromScenario() {
		void goToStep("models");
	}

	function continueFromModels() {
		void goToStep("dataset");
	}

	function selectDataset(dataset: DatasetDisplay, version?: number) {
		markDraftEdited();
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
				if (selectedMetrics.length === 0 && restoredMetricsKey !== key) {
					selectedMetrics = preselectMetrics(suggestedMetrics, scenario?.evalMetrics);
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
			datasetSamples = [];
			datasetNeedsImages = false;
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
			datasetSamples = samples;
			taskKinds = [...new Set(samples.map((sample) => sample.kind).filter((kind): kind is GoldenDatasetCaseKind => !!kind))];
			datasetWarnings = data.metadata?.warnings ?? [];
			datasetReviewed = data.metadata?.reviewStatus !== "unreviewed";
			includeRetrieverMetrics = retrieverMetricsAvailable(samples);
			datasetNeedsImages = casesNeedImages(samples);
		} catch {
			taskKinds = [];
		}
	}

	async function startRun() {
		if (!draftBenchmarkId || wizardBusy || !hasReadyDataset || !modelsLoaded || selectedModelIds.size === 0) return;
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

	async function discardDraft() {
		if (!canDiscardDraft || wizardBusy) return;
		const name = benchmarkName.trim();
		const message = name
			? `Discard “${name}”? This draft has not been run and will be permanently removed.`
			: "Discard this draft? It has not been run and will be permanently removed.";
		if (!confirm(message)) return;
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
			metricsDatasetKey: metricsFetchedKey ?? restoredMetricsKey,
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
						? "Shortlisted the winners of this project's Quick Compares. Add or remove models as you need."
						: "Shortlisted the models from this project's latest Quick Compare. Add or remove models as you need.";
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
		const key = `${selectedDatasetId}:${selectedDatasetVersion}`;
		if (metricsFetchedKey === key) return;
		void loadSuggestedMetrics();
		void loadTaskKinds();
	});

	$effect(() => {
		if ((currentStep !== "dataset" && currentStep !== "run") || !draftBenchmarkId) return;
		if (datasetsFetchedForEvalId === draftBenchmarkId) return;
		void fetchDatasets();
	});
</script>

{#if !finishedResume}
	{#if error}
		<p role="alert" class="mb-3 text-sm text-danger">{error}</p>
		<button type="button" class="btn btn--secondary" onclick={initializeDraft}>Retry</button>
	{:else}
		<p role="status" class="text-sm text-slate-600 dark:text-slate-400">Loading your saved setup…</p>
	{/if}
{:else}
<div>
	<BenchmarkCreationStepper {currentStep} access={stepAccess} busy={wizardBusy} onselect={(step) => void goToStep(step)} />

	<div class="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
		<div>
			<h1 class="text-xl font-semibold text-slate-900 dark:text-white">
				Step {stepIndex(currentStep) + 1} · {currentStepMeta.label}
			</h1>
			<p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
				{currentStepMeta.description}
			</p>
		</div>
			{#if draftStarted && draftSaved !== null}
				<p role="status" class="text-sm text-slate-500 dark:text-slate-400">
					{draftSaved ? "Draft saved in this browser" : "Draft could not be saved in this browser"}
				</p>
			{/if}
		</div>

	{#if copiedFrom}
		<p class="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm dark:border-gray-700 dark:bg-gray-900">
			Copied from <span class="font-semibold">{copiedFrom.name}</span>{#if copiedFrom.runNumber} · Run #{copiedFrom.runNumber}{/if}
		</p>
	{/if}
	{#if unavailableModelIds.length && currentStep === "models"}
		<p role="status" class="mb-4 break-words rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
			These saved models are unavailable and were left out of the shortlist. Choose replacements if needed.
			<span class="mt-1 block">{unavailableModelIds.join(", ")}</span>
		</p>
	{/if}

	{#if currentStep === "models" && sourceMatch?.unavailableModels?.length}
		<p role="status" class="mb-3 text-sm text-amber-700 dark:text-amber-300">Choose replacements for unavailable Quick Compare models: {sourceMatch.unavailableModels.join(", ")}.</p>
	{/if}
	{#if currentStep === "models" && preselectNote}
		<p role="status" class="mb-3 text-sm text-slate-600 dark:text-slate-300">{preselectNote}</p>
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

	{#if currentStep === "scenario"}
		<ScenarioCardGrid
			{scenarios}
			selectedId={scenarioId}
			onselect={selectScenario}
			loading={scenariosLoading}
			disabled={wizardBusy}
			allowBlank={false}
		/>
		{#if scenario?.runsSupported === false}
			<p class="mt-4 text-sm text-amber-800 dark:text-amber-200">Benchmark runs can't call these models yet. You can shortlist and compare them now.</p>
		{/if}
	{:else if currentStep === "models"}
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
			<details class="card mb-4 p-4" open={!hasReadyDataset}>
				<summary class="font-semibold">Prompt from the Quick Compare</summary>
				<p class="mt-2 text-sm text-slate-600 dark:text-slate-400">Choose a dataset below, or use <strong>Create cases from this prompt</strong> to turn it into test cases.</p>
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
			{selectedDatasetId}
			{selectedDatasetVersion}
			onselect={selectDataset}
			onimported={handleSampleImported}
			libraryHref={draftBenchmarkId && typeof window !== "undefined"
				? buildDatasetsHref({ projectId, returnTo: currentReturnPath() })
				: undefined}
		/>
	{:else if currentStep === "run"}
		<div class="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-6">
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white mb-4">Ready to run</h2>
			<div class="form-group">
				<label class="form-label" for="eval-title">Benchmark name</label>
				<input id="eval-title" type="text" class="form-input" bind:value={benchmarkName} oninput={markDraftEdited} maxlength={120} disabled={wizardBusy} />
			</div>
			<div class="form-group mt-3 mb-5">
				<label class="form-label" for="eval-description">Description <span class="font-normal text-slate-500 dark:text-slate-400">(optional)</span></label>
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
			<dl class="space-y-3 text-sm">
				<div class="flex justify-between gap-4">
					<dt class="text-slate-500 dark:text-slate-400">Models</dt>
					<dd class="font-medium text-slate-900 dark:text-white text-right">
						{[...selectedModelIds].map((id) => allModels.find((model) => model._id === id)?.displayName ?? "Unavailable model").join(", ")}
					</dd>
				</div>
				<div class="flex justify-between gap-4">
					<dt class="text-slate-500 dark:text-slate-400">Dataset</dt>
					<dd class="font-medium text-slate-900 dark:text-white text-right">
						{selectedDataset?.name ?? "—"} (v{selectedDatasetVersion}, {isQuickCheck ? `first ${runCases} of ${sampleCount}` : sampleCount} cases)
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
						~{(estimate ?? 0).toLocaleString()}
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
					{#if modelsWithoutImages.length > 0}
						<div role="alert" class="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
							<p>
								This dataset sends images, but {modelsWithoutImages.length === 1 ? "this model can't" : "these models can't"} read them:
								{modelsWithoutImages.map((model) => model.displayName).join(", ")}.
							</p>
							<button type="button" class="btn btn--secondary btn--sm mt-2" disabled={wizardBusy} onclick={removeModelsWithoutImages}>
								Remove {modelsWithoutImages.length === 1 ? "it" : "them"} from the shortlist
							</button>
						</div>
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
					<fieldset class="mb-5">
						<legend class="text-sm font-semibold text-slate-900 dark:text-white mb-2">Run size</legend>
						<div class="grid gap-2 sm:grid-cols-2">
							<label class="card p-3 flex gap-2 cursor-pointer {isQuickCheck ? 'ring-2 ring-primary bg-primary/5' : ''}">
								<input type="radio" name="run-size" checked={isQuickCheck} disabled={wizardBusy || sampleCount <= QUICK_CHECK_CASES} onchange={() => setRunSize(true)} />
								<span>
									<span class="block text-sm font-medium text-slate-900 dark:text-white">Quick check</span>
									<span class="block text-xs text-slate-500 dark:text-slate-400">
										{sampleCount <= QUICK_CHECK_CASES ? `This dataset has ${sampleCount} cases, so a full run is already quick.` : `The first ${QUICK_CHECK_CASES} cases. Cheaper, for a first look.`}
									</span>
								</span>
							</label>
							<label class="card p-3 flex gap-2 cursor-pointer {!isQuickCheck ? 'ring-2 ring-primary bg-primary/5' : ''}">
								<input type="radio" name="run-size" checked={!isQuickCheck} disabled={wizardBusy} onchange={() => setRunSize(false)} />
								<span>
									<span class="block text-sm font-medium text-slate-900 dark:text-white">Full run</span>
									<span class="block text-xs text-slate-500 dark:text-slate-400">All {sampleCount} cases. Use this for a decision.</span>
								</span>
							</label>
						</div>
					</fieldset>
					<fieldset class="mb-6">
						<legend class="text-sm font-semibold text-slate-900 dark:text-white mb-2">Profile</legend>
						<div class="grid gap-2 sm:grid-cols-2">
							{#each RUN_PROFILES as profile (profile.id)}
								<label class="card p-3 flex gap-2 cursor-pointer {runProfile === profile.id ? 'ring-2 ring-primary bg-primary/5' : ''}">
									<input type="radio" name="run-profile" checked={runProfile === profile.id} disabled={wizardBusy} onchange={() => setRunProfile(profile.id)} />
									<span>
										<span class="block text-sm font-medium text-slate-900 dark:text-white">{profile.label}</span>
										<span class="block text-xs text-slate-500 dark:text-slate-400">{profile.detail}</span>
									</span>
								</label>
							{/each}
						</div>
						{#if runProfile === "custom"}
							<p class="mt-2 text-xs text-slate-500 dark:text-slate-400">Custom: you changed repetitions or temperature under Advanced.</p>
						{/if}
					</fieldset>
					<BenchmarkMetricsChecklist
						{suggestedMetrics}
						{taskKinds}
						{includeRetrieverMetrics}
						bind:selectedMetrics
						onchange={markDraftEdited}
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
					<fieldset class="mt-6 border-t border-slate-200 dark:border-gray-700 pt-4">
						<legend class="text-sm font-semibold text-slate-900 dark:text-white">
							Limits <span class="font-normal text-slate-500 dark:text-slate-400">(optional)</span>
						</legend>
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-3">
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
					<details class="mt-6 border-t border-slate-200 dark:border-gray-700 pt-4" bind:open={advancedOpen}>
						<summary class="cursor-pointer text-sm font-semibold text-slate-900 dark:text-white">
							Advanced
							<span class="ml-1 font-normal text-slate-500 dark:text-slate-400">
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
						<p class="text-sm font-medium text-slate-900 dark:text-white">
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
			{estimate}
			disabled={wizardBusy}
		/>
	</div>
	{/if}

	<div class="sticky bottom-0 z-10 mt-8 -mx-1 flex items-center justify-between gap-4 border-t border-slate-200 bg-white/95 px-1 py-3 backdrop-blur dark:border-gray-700 dark:bg-gray-950/95">
		<div class="flex items-center gap-3">
			<button
				type="button"
				class="btn btn--secondary"
				disabled={currentStep === "scenario" || wizardBusy}
				onclick={goBack}
			>
				Back
			</button>
			{#if canDiscardDraft}
				<button aria-busy={discarding} type="button" class="link text-sm text-slate-500 dark:text-slate-400" disabled={wizardBusy} onclick={discardDraft}>
					{discarding ? "Discarding…" : "Discard draft"}
				</button>
			{/if}
		</div>
		<p class="hidden sm:block text-sm text-slate-600 dark:text-slate-300" aria-live="polite">
			{[
				`${selectedModelIds.size} model${selectedModelIds.size === 1 ? "" : "s"}`,
				...(estimate !== null ? [`${runCases} cases`, `~${estimate.toLocaleString()} credits`] : []),
			].join(" · ")}
		</p>

		<div class="flex gap-2">
			{#if currentStep === "scenario"}
				<button
					type="button"
					class="btn btn--primary"
					disabled={!scenarioId || wizardBusy}
					onclick={continueFromScenario}
				>
					Continue to models
				</button>
			{:else if currentStep === "models"}
				<button
					type="button"
					class="btn btn--primary"
					disabled={selectedModelIds.size === 0 || wizardBusy || !modelsLoaded}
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
				<button aria-busy={submitting}
					type="button"
					class="btn btn--primary"
					disabled={wizardBusy || !modelsLoaded || !hasReadyDataset || selectedMetrics.length === 0 || modelsWithoutImages.length > 0}
					onclick={startRun}
				>
					{submitting ? "Submitting…" : "Submit benchmark"}
				</button>
			{/if}
		</div>
	</div>
</div>
{/if}
