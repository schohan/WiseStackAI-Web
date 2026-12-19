<script lang="ts">
	import ConfirmDialog from "../../../../components/ui/ConfirmDialog.svelte";
	import { filterModels } from "../../../find/model-filter";
	import { modelAccessGap, type ModelAccess } from "../../../find/model-access";
	import { fetchModelAccess } from "../../../find/model-access-api";
	import { onMount, tick, untrack } from "svelte";
	import BenchmarkCreationStepper from "./BenchmarkCreationStepper.svelte";
	import BenchmarkModelShortlistEditor from "../../../../components/find/BenchmarkModelShortlistEditor.svelte";
	import { selectReadyDatasetVersion, type DatasetDisplay } from "../../../../components/datasets/dataset-display";
	import { buildDatasetsHref, currentReturnPath } from "../../../navigation/return-to";
	import BenchmarkDatasetPicker from "./BenchmarkDatasetPicker.svelte";
	import BenchmarkMetricsChecklist from "./BenchmarkMetricsChecklist.svelte";
	import BenchmarkRunConfig from "./BenchmarkRunConfig.svelte";
	import BenchmarkJudgePicker from "./BenchmarkJudgePicker.svelte";
	import ChoiceCard from "../../../../components/ui/ChoiceCard.svelte";
	import { canJudge, startingJudge } from "./judge-choice";
	import type { DatasetRunFacts } from "../workflows/runs/dataset-run-facts";
	import type { RunControlId } from "../workflows/runs/run-controls";
	import BenchmarkPromptPicker from "./BenchmarkPromptPicker.svelte";
	import { FIND_ROUTES, type ProjectMatchResult } from "../../../find";
	import { openBenchmarkCreationDraft, type BenchmarkCreationDraft } from "./benchmark-creation-draft";
	import {
		createDraftBenchmark,
		createBenchmarkRun,
		fetchBenchmarksAccess,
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
		projectCompliance = null,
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
			latencyValid: latency.valid,
			perRequestValid: perRequest.valid,
			requirements: {
				maxAvgLatencyMs: latency.value,
				maxBudget: {
					...(perRequest.value != null ? { perRequestUsd: perRequest.value } : {}),
					...(monthlyBudgetUsd != null ? { monthlyUsd: monthlyBudgetUsd } : {}),
				},
			},
		};
	});
	const limitProblems = $derived({
		latency: parsedLimits.latencyValid ? null : "Enter milliseconds as a number above 0, or leave it empty.",
		perRequest: parsedLimits.perRequestValid ? null : "Enter dollars as a number above 0, or leave it empty.",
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
	/** What a run of the dataset can score and fill, for all its cases and for a quick check. */
	let runFacts = $state<DatasetRunFacts | null>(null);
	let judgeModelId = $state("");
	let runConfig = $state<Omit<BenchmarkConfig, "metrics" | "judge">>({ runsPerSample: 1 });
	/** Advanced settings that can't be used as typed. */
	let controlProblems = $state<Partial<Record<RunControlId, string>>>({});
	/** Why the judge was picked, until the person picks one. */
	let judgeReason = $state<string | null>(null);
	let creditBalance = $state<number | null>(null);
	let canAddCredits = $state(false);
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
	const judgeChoices = $derived(
		filterModels(allModels.filter(canJudge), {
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
	/** The facts for the cases this run sends. */
	const facts = $derived(runFacts ? (isQuickCheck ? runFacts.quick : runFacts.all) : null);
	const shortOfCredits = $derived(estimate !== null && creditBalance !== null && estimate > creditBalance);

	/** What a choice would cost, with everything else as it is. */
	function creditsFor(change: { cases?: number; runs?: number }): string {
		const credits = estimateBenchmarkCredits(selectedModelIds.size, change.cases ?? runCases, evalChecksFromMetrics(selectedMetrics), {
			runsPerSample: change.runs ?? Math.max(1, runConfig.runsPerSample || 1),
		});
		return `${credits.toLocaleString()} credits`;
	}

	/** The first thing that stops the run, and where to fix it. */
	const runBlocker = $derived.by((): { message: string; target?: string } | null => {
		if (facts?.problem) return { message: facts.problem };
		if (selectedMetrics.length === 0) return { message: "Choose at least one score.", target: "run-scores" };
		const blocked = selectedMetrics.find((metric) => facts?.blockedMetrics[metric]);
		if (blocked) return { message: `${benchmarkMetricLabel(blocked)}: ${facts?.blockedMetrics[blocked]}`, target: "run-scores" };
		if (modelsWithoutImages.length > 0) return { message: "Remove the models that can't read this dataset's images.", target: "run-images" };
		if (needsJudge && !judgeChoices.some((model) => model._id === judgeModelId)) return { message: "Choose a judge model.", target: "run-judge" };
		if (promptProblem) return { message: "This run can't use the prompt yet.", target: "run-prompt" };
		if (limitProblems.latency) return { message: `Average latency: ${limitProblems.latency}`, target: "limit-latency" };
		if (limitProblems.perRequest) return { message: `Cost per request: ${limitProblems.perRequest}`, target: "limit-per-request" };
		const control = (Object.keys(controlProblems) as RunControlId[])[0];
		if (control) return { message: controlProblems[control] ?? "", target: `run-${control}` };
		return null;
	});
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

	async function refreshBalance() {
		const access = await fetchBenchmarksAccess(orgId).catch(() => null);
		creditBalance = access?.creditBalance ?? null;
		canAddCredits = access?.canAddCredits ?? false;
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
	const advancedSummary = $derived(
		[
			runConfig.temperature !== undefined ? `temperature ${runConfig.temperature}` : null,
			runConfig.seed !== undefined ? `seed ${runConfig.seed}` : null,
			runConfig.parameters?.max_tokens ? `answers up to ${runConfig.parameters.max_tokens} tokens` : null,
			runConfig.budget?.maxCostUsd !== undefined ? `$${runConfig.budget.maxCostUsd} per answer` : null,
		].filter(Boolean).join(", "),
	);
	const modelsFailed = $derived(modelLoadAttempted && !modelsLoaded && !modelsLoading);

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
		suggestedMetrics = [];
		taskKinds = [];
		runFacts = null;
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
						run?: DatasetRunFacts;
						samples?: GoldenDatasetSample[];
						metadata?: { warnings?: string[]; reviewStatus?: string };
					};
				}),
			);
			if (factsKey !== key) return;
			const samples = cases.samples ?? [];
			runFacts = suggestions.run ?? null;
			taskKinds = [...new Set(samples.map((sample) => sample.kind).filter((kind): kind is GoldenDatasetCaseKind => !!kind))];
			datasetReviewed = cases.metadata?.reviewStatus !== "unreviewed";
			datasetWarnings = (cases.metadata?.warnings ?? []).filter((warning) => !warning.includes("has not been reviewed"));
			includeRetrieverMetrics = retrieverMetricsAvailable(samples);
			datasetNeedsImages = runFacts ? runFacts.all.withImages > 0 : casesNeedImages(samples);
			suggestedMetrics = suggestions.suggestedMetrics ?? [];
			// Start only with scores the dataset can give.
			const scorable = (metric: string) => !runFacts?.all.blockedMetrics[metric];
			const scores = scoresForDataset({
				selected: selectedMetrics,
				previousStart: metricsStart,
				suggested: suggestedMetrics.filter(scorable),
				scenarioMetrics: scenario?.evalMetrics,
				choices: metricChoices(suggestedMetrics, taskKinds, includeRetrieverMetrics).filter(scorable),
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
		void refreshBalance();
		// They may add credits in another tab.
		const refresh = () => void refreshBalance();
		window.addEventListener("focus", refresh);
		return () => window.removeEventListener("focus", refresh);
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
		balance={currentStep === "run" ? creditBalance : null}
		{plain}
		disabled={wizardBusy}
	/>
{/snippet}

{#snippet limit(id: string, label: string, value: string, problem: string | null, set: (text: string) => void)}
	<div>
		<label class="form-label" for={id}>{label}</label>
		<input {id} type="text" inputmode="decimal" class="form-input mt-1" placeholder="No limit" {value} disabled={wizardBusy}
			aria-invalid={problem ? "true" : undefined} aria-describedby={problem ? `${id}-error` : undefined}
			oninput={(event) => {
				set(event.currentTarget.value);
				markDraftEdited();
			}} />
		{#if problem}<p id="{id}-error" class="text-error mt-1">{problem}</p>{/if}
	</div>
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
				<section class="space-y-5">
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
					<BenchmarkMetricsChecklist
						{suggestedMetrics}
						{taskKinds}
						{includeRetrieverMetrics}
						blocked={facts?.blockedMetrics}
						bind:selectedMetrics
						onchange={markDraftEdited}
						disabled={wizardBusy}
					/>
					{#if needsJudge}
						<BenchmarkJudgePicker
							models={judgeChoices}
							loading={!modelsLoaded && !modelsFailed}
							value={judgeModelId}
							candidateIds={selectedModelIds}
							reason={judgeReason}
							scores={selectedMetrics.filter(metricUsesJudge).map(benchmarkMetricLabel)}
							copiedUnavailable={Boolean(copiedJudge && modelsLoaded && !judgeChoices.some((model) => model._id === copiedJudge?.modelId))}
							disabled={wizardBusy}
							onchange={(id) => {
								judgeModelId = id;
								judgeReason = null;
								markDraftEdited();
							}}
						/>
					{/if}
				</section>

				<section class="space-y-5">
					{#if sampleCount <= QUICK_CHECK_CASES}
						<div>
							<h3 class="card-title">How many cases</h3>
							<p class="mt-1 text-sm text-ink-muted">All {caseCount(sampleCount)}.</p>
						</div>
					{:else}
						<fieldset>
							<legend class="card-title mb-2">How many cases</legend>
							<div class="grid gap-2 sm:grid-cols-2">
								<ChoiceCard name="run-size" title="Quick check" fact={creditsFor({ cases: QUICK_CHECK_CASES })}
									detail="The first {QUICK_CHECK_CASES} cases, for a first look." checked={isQuickCheck} disabled={wizardBusy} onchange={() => setRunSize(true)} />
								<ChoiceCard name="run-size" title="Full run" fact={creditsFor({ cases: sampleCount })}
									detail="All {caseCount(sampleCount)}. Use this for a decision." checked={!isQuickCheck} disabled={wizardBusy} onchange={() => setRunSize(false)} />
							</div>
						</fieldset>
					{/if}
					<fieldset>
						<legend class="card-title mb-2">Answers per case</legend>
						<div class="grid gap-2 sm:grid-cols-2">
							{#each RUN_PROFILES as profile (profile.id)}
								<ChoiceCard name="run-profile" title={profile.label} fact={creditsFor({ runs: profile.runs })} detail={profile.detail}
									checked={runProfile === profile.id} disabled={wizardBusy} onchange={() => setRunProfile(profile.id)} />
							{/each}
						</div>
						{#if runProfile === "custom"}
							<p class="mt-2 text-xs text-ink-subtle">
								Your own: {runConfig.runsPerSample || 1} per case{runConfig.temperature !== undefined ? ` at temperature ${runConfig.temperature}` : ""}, set under Advanced.
							</p>
						{/if}
					</fieldset>
				</section>

				<section>
					<BenchmarkPromptPicker
						{orgId}
						{projectId}
						value={promptChoice}
						projectDefault={projectDefaultPrompt}
						slots={facts}
						disabled={wizardBusy}
						onchange={(choice) => {
							promptChoice = choice;
							markDraftEdited();
						}}
						onproblem={(problem) => (promptProblem = problem)}
					/>
				</section>

				<section>
					<fieldset>
						<legend class="card-title">Only recommend models under <span class="font-normal text-ink-subtle">(optional)</span></legend>
						<p class="mt-1 mb-3 text-xs text-ink-subtle">Models over these still run and get scores. They just aren't recommended.</p>
						<div class="grid gap-3 sm:grid-cols-2">
							{@render limit("limit-latency", "Average latency (ms)", maxLatencyText, limitProblems.latency, (text) => (maxLatencyText = text))}
							{@render limit("limit-per-request", "Cost per request (USD)", maxPerRequestText, limitProblems.perRequest, (text) => (maxPerRequestText = text))}
						</div>
					</fieldset>
				</section>

				<details bind:open={advancedOpen}>
					<summary class="card-title cursor-pointer">
						Advanced
						<span class="text-sm font-normal text-ink-subtle">{advancedSummary}</span>
					</summary>
					<div class="mt-4">
						<BenchmarkRunConfig
							config={runConfig}
							disabled={wizardBusy}
							onproblems={(problems) => (controlProblems = problems)}
							onchange={(config) => {
								markDraftEdited();
								runConfig = { ...config, runProfile: detectRunProfile(config) };
							}}
						/>
					</div>
				</details>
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
			{#if error.toLowerCase().includes("credit") && canAddCredits}<a href="/app/settings/billing" class="link ml-1">Add credits</a>{/if}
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
			This run needs {estimate?.toLocaleString()} credits and you have {creditBalance?.toLocaleString()}.
			{#if canAddCredits}<a href="/app/settings/billing" target="_blank" class="link ml-1">Add credits</a>{:else}Ask an organization admin to add some.{/if}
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
					disabled={wizardBusy || !modelsLoaded || !metricsReady || factsState !== "ready" || shortOfCredits}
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
