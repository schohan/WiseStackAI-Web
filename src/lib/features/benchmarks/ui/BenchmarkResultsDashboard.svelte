<script lang="ts">
	import { isCurrentApproval, isSupersededApproval } from "../../../find/approval-scope";
	import CreditAction from "../../../../components/shared/CreditAction.svelte";
	import { sumCosts } from "../../model-registry/workflows/catalog/model-pricing";
import "../../../../styles/features/benchmarks.css";
	import type { Snippet } from "svelte";
	import { tick } from "svelte";
	import FindModelsJourneyBanner from "../../../../components/find/FindModelsJourneyBanner.svelte";
	import DriftWatchPanel from "../../../../components/find/DriftWatchPanel.svelte";
	import SortHeader from "../../../../components/ui/SortHeader.svelte";
	import Tabs from "../../../../components/ui/Tabs.svelte";
	import SegmentedControl from "../../../../components/ui/SegmentedControl.svelte";
	import ApprovalSummaryView from "./ApprovalSummaryView.svelte";
	import BenchmarkDecisionRecord from "./BenchmarkDecisionRecord.svelte";
	import RecordDecisionModal from "./RecordDecisionModal.svelte";
	import RecommendationApprovalPanel from "./RecommendationApprovalPanel.svelte";
	import FieldAccuracyGrid from "./FieldAccuracyGrid.svelte";
	import BenchmarkCaseDetail from "./BenchmarkCaseDetail.svelte";
	import { benchmarkMetricDescription, benchmarkMetricLabel, OVERLAP_METRICS } from "./metric-labels";
	import { scoreReason } from "./score-reasons";
	import { TICKET_ROUTING_METRICS } from "../workflows/runs/ticket-routing";
	import { SMOKE_ROW_LIMIT } from "../../golden-datasets/workflows/datasets/dataset-profile";
	import { FIND_ROUTES } from "../../../find";
	import { sortRows, type SortDirection, type TableSort } from "../../../table-sort";
	import { criteriaChecklist } from "./criteria-checklist";
	import {
		createBenchmarkRun,
		fetchApprovalRequired,
		fetchBenchmarkDefinition,
		listBenchmarkRuns,
		listProjectBenchmarks,
	} from "./benchmark-api";
	import { DEFAULT_PASS_MARK, type PassMark } from "../../../pass-mark";
	import { approvalSummary, type ApprovalSummary } from "../../../approval-evidence";
	import { currentApprovalFor, switchingText, type ModelFacts } from "../../../find/current-model";
	import { checkMustHaves, meetsMustHaves, mustHavesOf, mustHavesText, requestCost, type MustHaveCheck } from "../../../must-haves";
	import type { BenchmarkLimits } from "../../../find/types";
	import { unevaluatedModelIds } from "./unevaluated-benchmark-models";
	import { scenarioLabel } from "../../../find/scenario-label";
	import { fetchProject } from "../../../find/project-api";
	import {
		addModelsToCollection,
		createModelCollection,
		listModelCollections,
		updateModelCollection,
		type ModelCollectionSummary,
	} from "../../../registry/model-collection-api";
	import type {
		ProjectDriftWatch,
		ProjectBenchmark,
		ProjectBenchmarkRun,
	} from "../../../find/types";
	import {
		approvedModelTierLabel,
		formatProjectHomeDate,
	} from "../../../find/project-home";
	import {
		BENCHMARK_INTERNAL_FAILURE_MESSAGE,
		isInsufficientCreditsFailure,
	} from "../workflows/runs/benchmark-failure-message";
	import {
		progressPercent,
		startBenchmarkRunPolling,
	} from "./benchmark-poll";
	import {
		isMockRun,
		distinctServedModel,
		runModelDetail,
		runModelTitle,
		type RunModelSnapshot,
	} from "../../../modules/platform-models/run-model";
	import {
		effectiveScore,
		filterResults,
		groupResultsBySample,
		isFailedResult,
		isLowScore,
		isLowScoreResult,
		lowScoreSummary,
		modelScoreChips,
		sortSampleGroups,
		statusLabel,
		type RecordOrder,
		type RecordView,
		inputPreview,
		modelMetricStats,
		paginate,
		passedAnswers,
		regressionDelta,
		resultStatus,
		resultTags,
		taskKindFor,
		type CaseFilters,
		type ProductionBenchmarkResult,
	} from "./production-benchmark-analysis";

	interface ModelResult {
		modelId: string;
		scores: Record<string, number>;
		rank: number;
		selfJudged?: boolean;
	}

	interface Recommendation {
		tier: "performance" | "budget" | "balanced";
		modelId: string;
		modelName: string;
		providerName: string;
		projectedMonthlyCost?: number;
		projectedMonthlyCostUsd?: number;
		projectedCostPerRequestUsd?: number;
		projectedAnnualCostUsd?: number;
		observedTestRunCostUsd?: number;
		performanceScores: Record<string, number>;
		latencyEstimates: { p50: number | null; p95: number | null; p99: number | null };
		rationale: string;
	}

	interface RecommendationSet {
		projectName: string;
		generatedAt: string;
		recommendations: Recommendation[];
		selectedTier?: Recommendation["tier"];
		selectedAt?: string;
		overrideReason?: string;
		metadata: { totalModelsConsidered: number; modelsExcluded: number };
	}

	interface Benchmark {
		_id: string;
		name: string;
		description?: string;
		scenarioId?: string;
		/** Limits the run was started with. */
		requirements?: BenchmarkLimits;
		projectId?: string;
		acceptedForProjectId?: string;
		triggeredByDriftAlertId?: string;
		datasetId: string;
		datasetVersion: number;
		canonicalDataset?: { datasetId: string; datasetVersion: number };
		definitionId?: string;
		runTrigger?: string;
		modelIds: string[];
		modelSnapshots?: Array<RunModelSnapshot & { modelId: string }>;
		shortlistedModelIds?: string[];
		runMode?: "full" | "sample";
		benchmarkProject?: "performance" | "cost" | "balanced";
		config: { metrics: string[]; runsPerSample: number; temperature?: number };
		status: "queued" | "running" | "completed" | "failed" | "cancelled";
		errorMessage?: string;
		progress?: { completed: number; total: number };
		startedAt?: string;
		completedAt?: string;
		summary?: { modelResults: ModelResult[] };
		recommendations?: RecommendationSet;
		approvedModel?: {
			modelId: string;
			tier: string;
			acceptedAt: string;
			supersededAt?: string;
		};
		recommendation?: {
			modelId: string;
			tier: string;
			status: "proposed" | "approved" | "rejected" | "changes_requested" | "withdrawn";
			proposedAt: string;
			reason?: string;
			reviewedAt?: string;
			reviewNote?: string;
		};
		driftWatch?: ProjectDriftWatch;
		createdAt: string;
	}

	interface BenchmarkResult extends ProductionBenchmarkResult {
		_id: string;
		caseId?: string;
		caseKind?: string;
		modelId: string;
		sampleIndex: number;
		runIndex: number;
		input: string;
		expectedOutput: string;
		actualOutput: string;
		scores: Record<string, number>;
		metadata: {
			latencyMs: number;
			tokenCount: number;
			cost: number | null;
			promptTokens?: number;
			completionTokens?: number;
			cachedTokens?: number;
			reasoningTokens?: number;
			providerCostUsd?: number;
			finishReason?: string;
			nativeFinishReason?: string;
			generationId?: string;
			servedModel?: string;
			provider?: string;
			tags?: string[];
			status?: string;
			taskKind?: string;
			contexts?: unknown[];
			citations?: unknown[];
			trajectory?: unknown[];
			steps?: unknown[];
			evaluatorEvidence?: unknown;
		};
		tags?: string[];
		status?: string;
		taskKind?: string;
		evaluatorEvidence?: unknown;
	}

	interface Model {
		_id: string;
		displayName: string;
		identifier?: string;
		provider: { name: string };
	}

	interface Props {
		orgId: string;
		benchmarkId: string;
		projectId?: string;
		activeTeamId?: string;
		planningEnabled?: boolean;
		/** The viewer may choose or submit a model. */
		canDecide?: boolean;
		/** When true, omit shell-level chrome (breadcrumb, padding) — parent layout provides it. */
		embedded?: boolean;
		onback: () => void;
		headerActions?: Snippet;
		/** Reports the run's number among its benchmark's runs, once known. */
		onrunnumber?: (runNumber: number | null) => void;
	}

	let {
		orgId,
		benchmarkId,
		projectId = "",
		activeTeamId = "",
		planningEnabled = false,
		canDecide = true,
		embedded = false,
		onback,
		headerActions,
		onrunnumber,
	}: Props = $props();

	let projectName = $state<string | undefined>(undefined);
	let projectDriftWatch = $state<ProjectDriftWatch | undefined>(undefined);
	let projectHasSavedModel = $state(false);

	let benchmark = $state<Benchmark | null>(null);
	/** The lowest passing score for this project, in percent. */
	let passMark = $state(DEFAULT_PASS_MARK);
	let results = $state<BenchmarkResult[]>([]);
	let modelNames = $state<Record<string, string>>({});
	let modelProviders = $state<Record<string, string>>({});
	let modelIdentifiers = $state<Record<string, string>>({});
	let collections = $state<ModelCollectionSummary[]>([]);
	let collectionModelId = $state("");
	let collectionId = $state("");
	let newCollectionName = $state("");
	let collectionNote = $state<string | null>(null);
	let collectionError = $state<string | null>(null);
	let collectionBusy = $state(false);
	let parentDefinition = $state<ProjectBenchmark | null>(null);
	let siblingRuns = $state<ProjectBenchmarkRun[]>([]);
	/** The model approved for this run's scenario now, by catalog id. */
	let currentModelId = $state<string | null>(null);
	/** Optional table columns the viewer switched, by key. */
	let columnChoice = $state<Record<string, boolean>>({});
	/** The table shows only the models inside the must-haves. */
	let onlyMeeting = $state(false);
	let loading = $state(true);
	let error = $state<string | null>(null);
	type RunTab = "overview" | "records";
	/**
	 * The open tab lives in the URL hash so it survives a reload and can be shared:
	 * `#records`, or `#low-scores` for Records showing only low scores.
	 */
	function viewFromHash(): { tab: RunTab; show: RecordView; example: number | null } {
		const hash = typeof window === "undefined" ? "" : window.location.hash.slice(1);
		const match = /^(records|low-scores)(?:\/(\d+))?$/.exec(hash);
		if (!match) return { tab: "overview", show: "all", example: null };
		const example = match[2] ? Number(match[2]) - 1 : null;
		return { tab: "records", show: match[1] === "low-scores" ? "low" : "all", example };
	}
	const initialView = viewFromHash();
	let activeTab = $state<RunTab>(initialView.tab);
	function writeHash() {
		const url = new URL(window.location.href);
		const list = caseFilters.show === "low" ? "low-scores" : "records";
		url.hash = activeTab === "overview" ? "" : expandedSample == null ? list : `${list}/${expandedSample + 1}`;
		history.replaceState(history.state, "", url);
	}
	function selectTab(tab: RunTab) {
		activeTab = tab;
		writeHash();
	}
	/** Low scores and Failed list the worst example first; All goes back to dataset order. */
	function setShow(show: RecordView) {
		updateCaseFilters({ show, lowMetric: null });
		recordOrder = show === "all" ? "dataset" : "lowest";
		writeHash();
	}
	$effect(() => {
		const sync = () => {
			const view = viewFromHash();
			activeTab = view.tab;
			if (view.tab === "records" && view.show !== caseFilters.show) setShow(view.show);
			if (view.tab === "records" && view.example !== expandedSample) pendingExample = view.example;
		};
		window.addEventListener("hashchange", sync);
		return () => window.removeEventListener("hashchange", sync);
	});
	let expandedSample = $state<number | null>(null);
	/** An example named in the URL (`#records/6`), opened once the results have loaded. */
	let pendingExample = $state<number | null>(initialView.example);
	/** Which answer of the open example the expected-output marks follow. */
	let highlightIndex = $state(0);
	let inspectedResultId = $state<string | null>(null);
	let comparisonBaselineId = $state<string | null>(null);
	let resultsComplete = $state(false);
	const defaultCaseFilters: CaseFilters = { show: "all", lowMetric: null, modelId: "all", tag: "all", status: "all", minScore: null };
	let caseFilters = $state<CaseFilters>({ ...defaultCaseFilters, show: initialView.show });
	let recordOrder = $state<RecordOrder>(initialView.show === "all" ? "dataset" : "lowest");
	let casePage = $state(0);
	let selectingTier = $state<Recommendation["tier"] | null>(null);
	let canonicalLinkBusy = $state(false);
	let canonicalLinkError = $state<string | null>(null);
	/** The organization has someone approve each choice; when not, choosing is final. */
	let approvalRequired = $state(true);
	let rerunBusy = $state(false);
	let rerunError = $state<string | null>(null);

	const rerunDefinitionId = $derived(benchmark?.definitionId ?? "");
	const canRerun = $derived(
		Boolean(rerunDefinitionId) && parentDefinition?.status !== "archived",
	);

	const tierLabels: Record<Recommendation["tier"], string> = {
		performance: "Highest score",
		budget: "Lowest cost",
		balanced: "Best value",
	};

	const evaluatedModelIdSet = $derived.by(() => {
		const ids = new Set<string>();
		for (const result of results) ids.add(result.modelId);
		for (const row of benchmark?.summary?.modelResults ?? []) ids.add(row.modelId);
		for (const run of siblingRuns) {
			for (const row of run.summary?.modelResults ?? []) ids.add(row.modelId);
		}
		return ids;
	});

	const pendingModelIds = $derived.by(() => {
		const assigned = parentDefinition
			? parentDefinition.shortlistedModelIds?.length
				? parentDefinition.shortlistedModelIds
				: (parentDefinition.modelIds ?? [])
			: [
					...(benchmark?.shortlistedModelIds ?? []),
					...(benchmark?.modelIds ?? []),
				];
		return unevaluatedModelIds(assigned, evaluatedModelIdSet);
	});

	const sortedModelResults = $derived(
		benchmark?.summary?.modelResults
			? [...benchmark.summary.modelResults]
					.filter((row) => !pendingModelIds.includes(row.modelId))
					.sort((a, b) => {
						if (a.selfJudged && !b.selfJudged) return 1;
						if (!a.selfJudged && b.selfJudged) return -1;
						if (a.rank === 0) return 1;
						if (b.rank === 0) return -1;
						return a.rank - b.rank;
					})
			: [],
	);

	const collectionModelIds = $derived([
		...sortedModelResults.map((row) => row.modelId),
		...pendingModelIds,
	]);

	const recommendations = $derived(
		(benchmark?.recommendations?.recommendations ?? []).filter(
			(rec) => !pendingModelIds.includes(rec.modelId),
		),
	);

	const recommendationsByModel = $derived.by(() => {
		const groups = new Map<string, Recommendation[]>();
		for (const rec of recommendations) {
			const group = groups.get(rec.modelId);
			if (group) group.push(rec);
			else groups.set(rec.modelId, [rec]);
		}
		return groups;
	});
	/** The model this run ended in. An approval that was replaced is over, so its model can be chosen again. */
	const selectedModelId = $derived(isSupersededApproval(benchmark?.approvedModel) ? undefined : benchmark?.approvedModel?.modelId ??
		recommendations.find((rec) => rec.tier === benchmark?.recommendations?.selectedTier)?.modelId);
	const selection = $derived(recommendations.find((rec) => rec.tier === selectingTier));
	const pendingProposal = $derived(
		benchmark?.recommendation?.status === "proposed" ? benchmark.recommendation : undefined,
	);
	const linkedProjectId = $derived(benchmark?.projectId ?? projectId ?? "");
	/** Shown above recommendations: a pending proposal, or the latest rejection (until a new pick). */
	const visibleProposal = $derived.by(() => {
		const proposal = benchmark?.recommendation;
		if (!linkedProjectId || !proposal || proposal.status === "approved") return undefined;
		const rec = recommendations.find((item) => item.tier === proposal.tier && item.modelId === proposal.modelId)
			?? recommendations.find((item) => item.modelId === proposal.modelId);
		return { proposal, modelName: rec?.modelName ?? proposal.modelId };
	});
	const missingProjections = $derived(recommendations.some((rec) =>
		(rec.projectedMonthlyCostUsd ?? rec.projectedMonthlyCost) == null));

	/** Counted in examples, like the list they filter. */
	const lowScoreCount = $derived(new Set(results.filter((result) => isLowScoreResult(result, passMark)).map((result) => result.sampleIndex)).size);
	const failedCount = $derived(new Set(results.filter(isFailedResult).map((result) => result.sampleIndex)).size);
	const showOptions = $derived([
		{ id: "all" as const, label: "All" },
		{ id: "low" as const, label: `Low scores (${lowScoreCount})` },
		...(failedCount > 0 ? [{ id: "failed" as const, label: `Failed (${failedCount})` }] : []),
	]);
	/** Several attempts per example: only then do answers say which attempt they are. */
	const multipleAttempts = $derived((benchmark?.config.runsPerSample ?? 1) > 1);
	const moreFiltersSet = $derived(
		[caseFilters.tag !== "all", caseFilters.status !== "all", caseFilters.minScore != null].filter(Boolean).length,
	);
	const filtersSet = $derived(moreFiltersSet > 0 || caseFilters.modelId !== "all" || caseFilters.show !== "all");
	function clearFilters() {
		updateCaseFilters(defaultCaseFilters);
		recordOrder = "dataset";
		writeHash();
	}
	const lowSummary = $derived(lowScoreSummary(results, passMark));
	/** A score as shown to people: a hallucination rate reads as the rate, not its complement. */
	function displayedScore(metric: string, effective: number): number {
		return metric === "hallucinationRate" ? 1 - effective : effective;
	}

	const availableTags = $derived(
		[...new Set(results.flatMap((result) => resultTags(result)))].sort(),
	);
	const resultStatuses = $derived(
		[...new Set(results.map((result) => resultStatus(result)))].sort(),
	);
	const filteredCases = $derived(filterResults(results, caseFilters, passMark));
	const recordGroups = $derived(sortSampleGroups(groupResultsBySample(filteredCases), recordOrder));
	const casePageSize = 20;
	const totalCasePages = $derived(Math.max(1, Math.ceil(recordGroups.length / casePageSize)));
	const visibleCases = $derived(paginate(recordGroups, Math.min(casePage, totalCasePages - 1), casePageSize));

	const exampleRun = $derived(benchmark?.runTrigger === "example_copy"
		|| (results.length > 0 && results.every((result) => result.caseId === `example-${result.sampleIndex}` && result.caseKind === "legacy")));
	const productionBaselineId = $derived(benchmark?.approvedModel?.modelId ?? "");
	const baselineModelId = $derived(comparisonBaselineId ?? (
		[currentModelId, productionBaselineId].find((id) => id && sortedModelResults.some((model) => model.modelId === id)) ?? ""
	));
	const routingRun = $derived(benchmark?.config.metrics.includes("routing_ticket_pass") ?? false);
	const comparisonMetrics = $derived((benchmark?.config.metrics ?? []).filter((metric) =>
		!routingRun || metric !== "routing_topic_match"
	));
	const primaryMetric = $derived(comparisonMetrics[0] ?? "");
	const primaryStatsByModel = $derived(new Map(sortedModelResults.map(({ modelId }) =>
		[modelId, primaryMetric ? modelMetricStats(results, modelId, primaryMetric) : null] as const)));
	const scoredCounts = $derived(sortedModelResults.map(({ modelId }) => primaryStatsByModel.get(modelId)?.count ?? 0));
	const uniqueInputCount = $derived(new Set(results.map((result) => result.sampleIndex)).size);
	const comparisonRows = $derived(routingRun
		? [...sortedModelResults, ...(benchmark?.modelIds ?? [])
			.filter((id) => !sortedModelResults.some((model) => model.modelId === id))
			.map((modelId): ModelResult => ({ modelId, rank: 0, scores: {} }))]
		: sortedModelResults);
	const plannedRoutingCalls = $derived.by(() => {
		const total = benchmark?.progress?.total ?? 0;
		const models = benchmark?.modelIds.length ?? 0;
		return routingRun && !exampleRun && resultsComplete && models && total && total % models === 0
			? total / models : null;
	});
	const routingCounts = $derived.by(() => {
		const counts = new Map<string, { scored: number; queue: number; pass: number; invalid: number }>();
		if (!routingRun) return counts;
		for (const result of results) {
			if (result.scores.routing_ticket_pass === undefined) continue;
			const count = counts.get(result.modelId) ?? { scored: 0, queue: 0, pass: 0, invalid: 0 };
			count.scored++;
			if (result.scores.routing_queue_match === 1) count.queue++;
			if (result.scores.routing_ticket_pass === 1) count.pass++;
			if (result.scores.routing_valid_output === 0) count.invalid++;
			counts.set(result.modelId, count);
		}
		return counts;
	});

	/** A sample run's models were never called; its note shows once above the table. */
	const mockRun = $derived(isMockRun(benchmark?.modelSnapshots));
	/** The best model on each metric, shown in bold; none when models tie. */
	const bestByMetric = $derived.by(() => {
		const best = new Map<string, string>();
		for (const metric of comparisonMetrics) {
			const scored = comparisonRows.filter((row) => typeof row.scores[metric] === "number");
			if (scored.length < 2) continue;
			const values = scored.map((row) => effectiveScore(metric, row.scores[metric]!));
			const top = Math.max(...values);
			if (values.filter((value) => value === top).length === 1) best.set(metric, scored[values.indexOf(top)]!.modelId);
		}
		return best;
	});

	const comparisonMetricLabel = benchmarkMetricLabel;

	/** Scores past the third are off until asked for, so the table reads without scrolling. */
	const SCORES_SHOWN = 3;
	const optionalColumns = $derived([
		...(comparisonMetrics.length > SCORES_SHOWN ? comparisonMetrics.slice(1).map((metric) => ({ key: metric, label: comparisonMetricLabel(metric), on: comparisonMetrics.indexOf(metric) < SCORES_SHOWN })) : []),
		{ key: "passed", label: "Cost per passed case", on: true },
		{ key: "cost", label: "Run cost", on: false },
		// A routing run always shows its failed calls.
		...(routingRun ? [] : [{ key: "failed", label: "Failed answers", on: false }]),
	]);
	const columnOn = (key: string) => columnChoice[key] ?? optionalColumns.find((column) => column.key === key)?.on ?? true;
	const shownMetrics = $derived(comparisonMetrics.filter((metric) => columnOn(metric)));
	const hiddenColumns = $derived(optionalColumns.filter((column) => !columnOn(column.key)).length);

	/** What a model scored on the main measure, and on how many examples. */
	function evidenceFor(modelId: string): string {
		const score = sortedModelResults.find((row) => row.modelId === modelId)?.scores[primaryMetric];
		if (routingRun || typeof score !== "number") return "";
		const stats = primaryStatsByModel.get(modelId);
		const margin = stats && stats.count > 1 ? ` ±${(stats.confidence95 * 100).toFixed(1)} pp` : "";
		return `${comparisonMetricLabel(primaryMetric)} ${formatScore(score)}${margin} on ${uniqueInputCount} ${uniqueInputCount === 1 ? "example" : "examples"}.`;
	}
	/** First in the run's ranking. A model that judged itself is never it. */
	const leaderId = $derived(sortedModelResults.find((row) => row.rank === 1 && !row.selfJudged)?.modelId ?? null);
	/** The pick a model is chosen with: the saved one, else best value, else its first. */
	function pickFor(modelId: string): Recommendation | undefined {
		const tiers = recommendationsByModel.get(modelId) ?? [];
		const savedTier = benchmark?.approvedModel?.tier ?? benchmark?.recommendations?.selectedTier;
		return tiers.find((item) => modelId === selectedModelId && item.tier === savedTier)
			?? tiers.find((item) => item.tier === "balanced") ?? tiers[0];
	}
	const chooseLabel = $derived(linkedProjectId && approvalRequired ? "Submit for approval" : "Choose this model");
	const hasDecisionDetails = $derived(Boolean(visibleProposal || benchmark?.approvedModel || benchmark?.recommendation));
	/** The panel on top, once nothing waits for an approver: where the decision stands, on what evidence, and the one next step. */
	const decision = $derived.by((): { accent: boolean; title: string; lead: string; choose?: Recommendation; details?: string } => {
		const proposal = visibleProposal?.proposal;
		const approved = benchmark?.approvedModel;
		if (approved && isCurrentApproval(approved)) {
			return { accent: false, title: `Approved: ${pickFor(approved.modelId)?.modelName ?? modelName(approved.modelId)}`, lead: `${evidenceFor(approved.modelId)}${resultsComplete && uniqueInputCount < SMOKE_ROW_LIMIT ? " Approved on limited evidence." : ""}`.trim(), details: "See approval" };
		}
		const rejected = visibleProposal && proposal?.status === "rejected" ? `${visibleProposal.modelName} was not approved. ` : "";
		const pick = leaderId ? pickFor(leaderId) : undefined;
		const replaced = approved ? `${pickFor(approved.modelId)?.modelName ?? modelName(approved.modelId)} was approved from this run, then replaced by a later approval. ` : "";
		if (leaderId) {
			return { accent: true, title: `${modelName(leaderId)} leads`, lead: `${rejected}${replaced}${evidenceFor(leaderId)}`, choose: rejected && proposal?.modelId === leaderId ? undefined : pick, ...(rejected ? { details: "See the review" } : replaced ? { details: "See approval" } : {}) };
		}
		return { accent: true, title: "Choose a model", lead: `${rejected}Compare the results below, then choose the model you will use.`, ...(rejected ? { details: "See the review" } : {}) };
	});
	/** Someone has to act on the submitted model, so its approval opens the page. */
	const awaitingDecision = $derived(visibleProposal?.proposal.status === "proposed" || visibleProposal?.proposal.status === "changes_requested");
	function onreviewed(result: Record<string, unknown>) {
		if (!result.benchmark) return;
		benchmark = result.benchmark as Benchmark;
		projectHasSavedModel = Boolean(benchmark.approvedModel);
		projectDriftWatch = benchmark.driftWatch;
	}
	function showDecisionDetails() {
		const title = document.getElementById("decision-details-title");
		title?.scrollIntoView({ block: "start" });
		title?.focus({ preventScroll: true });
	}
	/** Models can be chosen from the table. */
	const showChoose = $derived(canDecide && recommendationsByModel.size > 0);
	const showMonthly = $derived(recommendations.some((rec) => monthlyCost(rec) != null));
	function monthlyCost(rec: Recommendation | undefined): number | null {
		return rec?.projectedMonthlyCostUsd ?? rec?.projectedMonthlyCost ?? null;
	}

	function comparisonDelta(modelId: string, metric: string): number | null {
		if (!routingRun) return regressionDelta(results, modelId, baselineModelId, metric);
		if (!plannedRoutingCalls || !baselineModelId || modelId === baselineModelId) return null;
		const field = metric === "routing_queue_match" ? "queue" : metric === "routing_ticket_pass" ? "pass" : null;
		if (!field) return null;
		const candidate = routingCounts.get(modelId)?.[field] ?? 0;
		const baseline = routingCounts.get(baselineModelId)?.[field] ?? 0;
		return (candidate - baseline) / plannedRoutingCalls;
	}

	/** Pre-aggregate per model so the table does not filter 500 rows on every render. */
	const modelRollups = $derived.by((): Record<string, { totalCost: number | null; avgLatency: number }> => {
		const accum = new Map<string, { totalCost: number | null; totalLatency: number; count: number }>();
		for (const result of results) {
			const cur = accum.get(result.modelId) ?? {
				totalCost: 0,
				totalLatency: 0,
				count: 0,
			};
			cur.totalCost = sumCosts([cur.totalCost, result.metadata.cost]);
			cur.totalLatency += result.metadata.latencyMs;
			cur.count += 1;
			accum.set(result.modelId, cur);
		}
		const rollups: Record<string, { totalCost: number | null; avgLatency: number }> = {};
		for (const [modelId, { totalCost, totalLatency, count }] of accum) {
			rollups[modelId] = {
				totalCost,
				avgLatency: count > 0 ? Math.round(totalLatency / count) : 0,
			};
		}
		return rollups;
	});

	const passedByModel = $derived(new Map(comparisonRows.map((row) => [row.modelId, exampleRun ? null : passedAnswers(results, row.modelId, passMark)] as const)));
	/** Answers with an error, or that couldn't be scored, per model. */
	const failedByModel = $derived.by(() => {
		const counts = new Map<string, { failed: number; total: number }>();
		for (const result of exampleRun ? [] : results) {
			const row = counts.get(result.modelId) ?? { failed: 0, total: 0 };
			counts.set(result.modelId, { failed: row.failed + (isFailedResult(result) ? 1 : 0), total: row.total + 1 });
		}
		return counts;
	});
	const mustHaves = $derived(mustHavesOf(benchmark?.requirements));

	/** What the run measured for a model, as the limits check it. */
	function measured(modelId: string): { latencyMs: number | null; costUsd: number | null } {
		const rollup = exampleRun ? undefined : modelRollups[modelId];
		const calls = passedByModel.get(modelId)?.total ?? 0;
		return { latencyMs: rollup?.avgLatency ?? null, costUsd: rollup?.totalCost != null && calls > 0 ? rollup.totalCost / calls : null };
	}
	const overLimit = (modelId: string, id: MustHaveCheck["id"]) => checkMustHaves(mustHaves, measured(modelId)).some((check) => check.id === id && check.state === "over");
	const meetingCount = $derived(comparisonRows.filter((row) => meetsMustHaves(mustHaves, measured(row.modelId))).length);

	function factsOf(modelId: string): ModelFacts {
		const score = primaryMetric ? sortedModelResults.find((row) => row.modelId === modelId)?.scores[primaryMetric] : undefined;
		return { name: modelName(modelId), ...measured(modelId), score: typeof score === "number" ? effectiveScore(primaryMetric, score) : null };
	}

	/** Must-haves, evidence, cost and risks of the model that waits, for its approver. */
	const proposalSummary = $derived.by((): ApprovalSummary | null => {
		const modelId = visibleProposal?.proposal.modelId;
		if (!modelId) return null;
		const facts = factsOf(modelId);
		const label = comparisonMetricLabel(primaryMetric);
		const better = leaderId && leaderId !== modelId ? factsOf(leaderId) : null;
		const current = currentModelId && currentModelId !== modelId && sortedModelResults.some((row) => row.modelId === currentModelId) ? factsOf(currentModelId) : null;
		const switching = current ? switchingText(facts, current) : null;
		return approvalSummary({
			mustHaves,
			...measured(modelId),
			monthlyUsd: monthlyCost(pickFor(modelId)),
			cases: uniqueInputCount,
			score: facts.score === null ? null : `${label} ${formatScore(displayedScore(primaryMetric, facts.score))}`,
			passed: passedByModel.get(modelId) ?? undefined,
			passMark,
			better: better && better.score !== null && facts.score !== null && better.score > facts.score
				? { name: better.name, score: `${label} ${formatScore(displayedScore(primaryMetric, better.score))}` } : null,
			selfJudged: sortedModelResults.find((row) => row.modelId === modelId)?.selfJudged,
			sample: mockRun,
			switching: current && switching ? { from: current.name, text: switching } : null,
		});
	});

	async function rerunBenchmark() {
		if (!rerunDefinitionId) return;
		rerunBusy = true;
		rerunError = null;
		try {
			const run = await createBenchmarkRun(orgId, rerunDefinitionId, {
				trigger: "manual_rerun",
			});
			const project = projectId || benchmark?.projectId;
			if (project && run._id) {
				window.location.href = FIND_ROUTES.projectBenchmarkRunResults(
					project,
					rerunDefinitionId,
					run._id,
				);
				return;
			}
			window.location.href = `/app/benchmarks/${run._id}`;
		} catch (err) {
			rerunError = err instanceof Error ? err.message : "Could not start a new run";
			rerunBusy = false;
		}
	}

	async function fetchDashboard() {
		loading = true;
		error = null;
		resultsComplete = false;
		try {
			const [evalRes, firstResultsRes, modelsRes] = await Promise.all([
				fetch(`/api/orgs/${orgId}/benchmarks/${benchmarkId}`),
				fetch(`/api/orgs/${orgId}/benchmarks/${benchmarkId}/results?limit=500`),
				fetch("/api/models?status=active&limit=200"),
			]);

			if (!evalRes.ok) {
				const data = (await evalRes.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to load benchmark");
			}

			const loaded = (await evalRes.json()) as Benchmark & { passMark: PassMark };
			benchmark = loaded;
			passMark = loaded.passMark.percent;

			if (firstResultsRes.ok) {
				const firstPage = (await firstResultsRes.json()) as {
					results: BenchmarkResult[];
					total?: number;
					limit?: number;
				};
				const pageSize = firstPage.limit ?? 500;
				const pages = [firstPage.results];
				const total = firstPage.total ?? firstPage.results.length;
				for (let skip = firstPage.results.length; skip < total; skip += pageSize) {
					const response = await fetch(
						`/api/orgs/${orgId}/benchmarks/${benchmarkId}/results?skip=${skip}&limit=${pageSize}`,
					);
					if (!response.ok) break;
					const page = (await response.json()) as { results?: BenchmarkResult[] };
					pages.push(page.results ?? []);
					if (!page.results?.length) break;
				}
				results = pages.flat();
				resultsComplete = results.length === total;
			}

			if (modelsRes.ok) {
				const data = (await modelsRes.json()) as { models: Model[] };
				modelNames = Object.fromEntries(
					data.models.map((model) => [model._id, model.displayName]),
				);
				modelProviders = Object.fromEntries(
					data.models.map((model) => [model._id, model.provider.name]),
				);
				modelIdentifiers = Object.fromEntries(
					data.models
						.filter((model) => model.identifier)
						.map((model) => [model._id, model.identifier as string]),
				);
			}

			const definitionId = benchmark.definitionId;
			if (definitionId) {
				try {
					const [definition, runs] = await Promise.all([
						fetchBenchmarkDefinition(orgId, definitionId),
						listBenchmarkRuns(orgId, definitionId),
					]);
					parentDefinition = definition;
					siblingRuns = runs;
					const assigned = definition.shortlistedModelIds?.length
						? definition.shortlistedModelIds
						: (definition.modelIds ?? []);
					await ensureModelNames(assigned);
				} catch {
					parentDefinition = null;
					siblingRuns = [];
				}
			} else {
				parentDefinition = null;
				siblingRuns = [];
			}
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load dashboard";
		} finally {
			loading = false;
		}
	}

	/** "20 ms · 35 tokens (11 in, 24 out) · $0.001048", from what the run stored. */
	function usageLine(metadata: Record<string, unknown>): string {
		const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
		const latency = number(metadata.latencyMs);
		const total = number(metadata.tokenCount);
		const input = number(metadata.promptTokens);
		const output = number(metadata.completionTokens);
		const cost = number(metadata.cost);
		const split = input != null && output != null ? ` (${input} in, ${output} out)` : "";
		return [
			latency != null ? `${latency} ms` : null,
			total != null ? `${total} tokens${split}` : null,
			cost ? formatUsd(cost) : null,
		].filter(Boolean).join(" · ");
	}

	function formatUsd(value: number): string {
		return `$${value < 0.01 ? value.toFixed(6) : value.toFixed(4)}`;
	}

	function formatScore(value: number): string {
		return `${(value * 100).toFixed(1)}%`;
	}

	function snapshotFor(modelId: string) {
		return benchmark?.modelSnapshots?.find((item) => item.modelId === modelId);
	}

	function modelName(modelId: string): string {
		return runModelTitle(snapshotFor(modelId), modelNames[modelId]);
	}

	function modelDetail(modelId: string): string {
		const snapshot = snapshotFor(modelId);
		const served = distinctServedModel(
			results.filter((row) => row.modelId === modelId).map((row) => row.metadata?.servedModel),
			snapshot?.requestedInferenceId,
		);
		if (!snapshot && modelNames[modelId]) return modelId;
		return runModelDetail(snapshot, { servedModel: served, fallbackId: modelId });
	}

	function providerName(modelId: string): string {
		return modelProviders[modelId] ?? "Unknown";
	}

	async function ensureModelNames(ids: string[]) {
		const missing = ids.filter((id) => {
			if (!id) return false;
			if (!modelNames[id]) return true;
			if (snapshotFor(id)?.requestedInferenceId?.trim()) return false;
			return !modelIdentifiers[id];
		});
		if (missing.length === 0) return;
		const loaded = await Promise.all(
			missing.map(async (id) => {
				const res = await fetch(`/api/models/${id}`);
				if (!res.ok) return null;
				const data = (await res.json()) as {
					model?: {
						_id?: string;
						displayName?: string;
						identifier?: string;
						provider?: { name?: string };
					};
				};
				return data.model ?? null;
			}),
		);
		const names = { ...modelNames };
		const providers = { ...modelProviders };
		const identifiers = { ...modelIdentifiers };
		for (const model of loaded) {
			if (!model?._id || !model.displayName) continue;
			const id = String(model._id);
			names[id] = model.displayName;
			if (model.provider?.name) providers[id] = model.provider.name;
			if (model.identifier) identifiers[id] = model.identifier;
		}
		modelNames = names;
		modelProviders = providers;
		modelIdentifiers = identifiers;
	}

	function inferenceIdFor(modelId: string): string {
		const fromSnapshot = snapshotFor(modelId)?.requestedInferenceId?.trim();
		if (fromSnapshot) return fromSnapshot;
		return modelIdentifiers[modelId]?.trim() ?? "";
	}

	function collectionHasModel(
		collection: ModelCollectionSummary,
		inferenceId: string,
		modelId: string,
	): boolean {
		if (inferenceId && collection.inferenceIds.includes(inferenceId)) return true;
		return collection.modelIds.includes(modelId);
	}

	async function addModelToCollection() {
		const modelId =
			collectionModelId && collectionModelIds.includes(collectionModelId)
				? collectionModelId
				: (collectionModelIds[0] ?? "");
		if (!modelId || collectionBusy) return;
		const name = newCollectionName.trim();
		const named = name
			? collections.find((item) => item.name.trim().toLowerCase() === name.toLowerCase())
			: undefined;
		const targetId = named?._id ?? (name ? "" : collectionId);
		if (!name && !targetId) return;
		const inferenceId = inferenceIdFor(modelId);
		collectionBusy = true;
		collectionNote = null;
		collectionError = null;
		try {
			if (name && !named) {
				const created = await createModelCollection(orgId, {
					name,
					inferenceIds: inferenceId ? [inferenceId] : [],
					modelIds: [modelId],
					visibility: "team",
				});
				collections = [...collections.filter((item) => item._id !== created._id), created].sort(
					(a, b) => a.name.localeCompare(b.name),
				);
				collectionId = created._id;
				collectionModelId = modelId;
				newCollectionName = "";
				collectionNote = `Added ${modelName(modelId)} to ${created.name}.`;
			} else if (targetId) {
				const existing = collections.find((item) => item._id === targetId);
				if (existing && collectionHasModel(existing, inferenceId, modelId)) {
					collectionNote = `${modelName(modelId)} is already in ${existing.name}.`;
					collectionId = targetId;
					collectionModelId = modelId;
					newCollectionName = "";
				} else {
					const updated = inferenceId
						? await addModelsToCollection(orgId, targetId, [inferenceId], [modelId])
						: await updateModelCollection(orgId, targetId, { addModelIds: [modelId] });
					collections = collections.map((item) => (item._id === updated._id ? updated : item));
					collectionId = updated._id;
					collectionModelId = modelId;
					newCollectionName = "";
					collectionNote = `Added ${modelName(modelId)} to ${updated.name}.`;
				}
			}
		} catch (err) {
			collectionError = err instanceof Error ? err.message : "Could not add this model to a collection";
		} finally {
			collectionBusy = false;
		}
	}

	/** The column the results table is sorted by; null keeps the ranking, leader first. */
	let tableSort = $state<TableSort | null>(null);

	/** What a column shows for a model, as something to sort by; null where it shows "—". */
	function sortValue(row: ModelResult, key: string): number | string | null {
		const routing = routingCounts.get(row.modelId);
		if (key === "model") return modelName(row.modelId);
		if (key === "passed") return passedByModel.get(row.modelId)?.costUsd ?? null;
		if (key === "cost") return exampleRun ? null : (modelRollups[row.modelId]?.totalCost ?? null);
		if (key === "monthly") return monthlyCost(pickFor(row.modelId));
		if (key === "latency") return exampleRun ? null : (modelRollups[row.modelId]?.avgLatency ?? null);
		if (key === "failed" && !routingRun) return failedByModel.get(row.modelId)?.failed ?? null;
		if (key === "failed") return plannedRoutingCalls === null ? null : Math.max(0, plannedRoutingCalls - (routing?.scored ?? 0));
		const metric = key.slice("metric:".length);
		if (routingRun && metric === "routing_valid_output") return resultsComplete ? (routing?.invalid ?? 0) : null;
		if (routingRun && metric === "routing_ticket_pass") return resultsComplete ? (routing?.pass ?? 0) : null;
		if (routingRun && metric === "routing_queue_match") return resultsComplete ? (routing?.queue ?? 0) : null;
		return row.scores[metric] ?? null;
	}

	/** Most metrics are better high; a hallucination rate, or a count of invalid output, is better low. */
	function bestFirst(metric: string): SortDirection {
		if (routingRun && metric === "routing_valid_output") return "asc";
		return effectiveScore(metric, 1) < effectiveScore(metric, 0) ? "asc" : "desc";
	}

	const tableRows = $derived.by(() => {
		const sort = tableSort;
		const rows = onlyMeeting ? comparisonRows.filter((row) => meetsMustHaves(mustHaves, measured(row.modelId))) : comparisonRows;
		return sort ? sortRows(rows, (row) => sortValue(row, sort.key), sort.direction) : rows;
	});

	function rollupFor(modelId: string): { totalCost: number | null; avgLatency: number } {
		return modelRollups[modelId] ?? { totalCost: null, avgLatency: 0 };
	}

	/** Open an example (or close with null), keeping its page, the URL and the marks in step. */
	async function openExample(sampleIndex: number | null, scroll = false) {
		expandedSample = sampleIndex;
		inspectedResultId = null;
		highlightIndex = 0;
		if (sampleIndex != null) {
			const position = recordGroups.findIndex((group) => group.sampleIndex === sampleIndex);
			if (position >= 0) casePage = Math.floor(position / casePageSize);
		}
		writeHash();
		if (sampleIndex == null || !scroll) return;
		await tick();
		document.getElementById(`benchmark-example-${sampleIndex}`)?.scrollIntoView({ block: "start" });
	}

	/** The open example's neighbours in the list as it is filtered and sorted now. */
	const exampleNeighbours = $derived.by(() => {
		const position = recordGroups.findIndex((group) => group.sampleIndex === expandedSample);
		return {
			previous: position > 0 ? recordGroups[position - 1]!.sampleIndex : null,
			next: position >= 0 && position < recordGroups.length - 1 ? recordGroups[position + 1]!.sampleIndex : null,
		};
	});

	$effect(() => {
		if (pendingExample == null || loading || results.length === 0) return;
		const example = pendingExample;
		pendingExample = null;
		if (results.some((result) => result.sampleIndex === example)) void openExample(example, true);
	});

	function updateCaseFilters(update: Partial<CaseFilters>) {
		caseFilters = { ...caseFilters, ...update };
		casePage = 0;
		inspectedResultId = null;
	}


	$effect(() => {
		if (!projectId || embedded) return;
		fetchProject(orgId, projectId)
			.then(({ project: ws }) => {
				projectName = ws.name;
			})
			.catch(() => {
				projectName = undefined;
			});
	});

	const driftSavedModel = $derived.by(() => {
		if (!benchmark) return undefined;
		const approvedModel = benchmark.approvedModel;
		if (approvedModel) {
			const match = benchmark.recommendations?.recommendations.find(
				(rec) => rec.modelId === approvedModel.modelId,
			);
			const savedOn = formatProjectHomeDate(approvedModel.acceptedAt);
			return {
				tierLabel: approvedModelTierLabel(approvedModel.tier),
				modelName: match?.modelName ?? null,
				savedAtLabel: savedOn || null,
			};
		}
		const tier = benchmark.recommendations?.selectedTier;
		if (!tier) return undefined;
		const match = benchmark.recommendations?.recommendations.find((rec) => rec.tier === tier);
		const selectedAt = benchmark.recommendations?.selectedAt;
		const savedOn = selectedAt ? formatProjectHomeDate(selectedAt) : "";
		return {
			tierLabel: approvedModelTierLabel(tier),
			modelName: match?.modelName ?? null,
			savedAtLabel: savedOn || null,
		};
	});

	$effect(() => {
		if (!benchmark) return;
		projectDriftWatch = benchmark.driftWatch;
		projectHasSavedModel = Boolean(benchmark.approvedModel);
	});

	// The page works without it: the current model is only marked and compared with.
	const runScenarioId = $derived(benchmark?.scenarioId);
	const approvedAt = $derived(benchmark?.approvedModel?.acceptedAt);
	$effect(() => {
		approvedAt;
		if (!linkedProjectId) return;
		const scenarioId = runScenarioId;
		let cancelled = false;
		void listProjectBenchmarks(orgId, linkedProjectId)
			.then((records) => { if (!cancelled) currentModelId = currentApprovalFor(records, scenarioId)?.approvedModel?.modelId ?? null; })
			.catch(() => {});
		return () => { cancelled = true; };
	});

	$effect(() => {
		void fetchApprovalRequired(orgId).then((required) => (approvalRequired = required));
	});

	async function selectRecommendation(tier: Recommendation["tier"], reason: string) {
		if (linkedProjectId) {
			const res = await fetch(
				`/api/orgs/${orgId}/benchmarks/${benchmarkId}/approve-model`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						tier,
						reason: reason || undefined,
					}),
				},
			);
			const data = (await res.json().catch(() => ({}))) as Record<string, unknown> & {
				benchmark?: Benchmark;
			};
			if (!res.ok) {
				throw new Error(
					selectionError(data, approvalRequired ? "Failed to submit decision for approval" : "Failed to save decision"),
				);
			}
			// Where approvals are required this only proposes the model.
			if (data.benchmark) {
				benchmark = data.benchmark as Benchmark;
			}
			return;
		}

		const res = await fetch(
			`/api/orgs/${orgId}/benchmarks/${benchmarkId}/recommendations/select`,
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					tier,
					reason: reason || undefined,
				}),
			},
		);
		if (!res.ok) {
			const data = await res.json().catch(() => ({}));
			throw new Error(selectionError(data, "Failed to select recommendation"));
		}
		const updated = (await res.json()) as RecommendationSet;
		if (benchmark) {
			benchmark = { ...benchmark, recommendations: updated };
		}
	}

	async function linkRunDataset() {
		if (!benchmark?.datasetId || canonicalLinkBusy) return;
		canonicalLinkBusy = true;
		canonicalLinkError = null;
		const { _id, datasetId, datasetVersion } = benchmark;
		try {
			const res = await fetch(
				`/api/orgs/${orgId}/benchmarks/${_id}/canonical-dataset`,
				{
					method: "PUT",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ datasetId, datasetVersion }),
				},
			);
			const data = await res.json().catch(() => ({}));
			if (!res.ok || !data.benchmark?.canonicalDataset) {
				throw new Error(selectionError(data, "Failed to link the run dataset"));
			}
			if (benchmark?._id === _id) {
				benchmark = { ...benchmark, canonicalDataset: data.benchmark.canonicalDataset };
			}
		} catch (err) {
			canonicalLinkError = err instanceof Error ? err.message : "Failed to link the run dataset";
		} finally {
			canonicalLinkBusy = false;
		}
	}

	function selectionError(data: unknown, fallback: string): string {
		if (!data || typeof data !== "object") return fallback;
		const response = data as {
			error?: string;
			code?: string;
			warnings?: Array<{ message?: string; limitUsd?: number }>;
		};
		if (response.code !== "COST_GUARDRAIL_WARNING") {
			return response.error ?? fallback;
		}
		const details = (response.warnings ?? [])
			.map((warning) => `${warning.message ?? "Cost limit exceeded"} Limit: $${warning.limitUsd ?? 0}.`)
			.join(" ");
		return `${details || response.error || fallback} Add an override reason and confirm again to proceed.`;
	}

	$effect(() => {
		orgId;
		benchmarkId;
		fetchDashboard();
	});

	$effect(() => {
		if (!activeTeamId) {
			collections = [];
			return;
		}
		let cancelled = false;
		void listModelCollections(orgId, activeTeamId)
			.then((list) => {
				if (!cancelled) collections = list;
			})
			.catch(() => {
				if (!cancelled) collections = [];
			});
		return () => {
			cancelled = true;
		};
	});

	const shouldPollRun = $derived(
		benchmark != null && (benchmark.status === "queued" || benchmark.status === "running"),
	);

	$effect(() => {
		if (!shouldPollRun) return;
		const stop = startBenchmarkRunPolling(orgId, benchmarkId, (updated) => {
			if (!benchmark) return;
			benchmark = {
				...benchmark,
				status: updated.status as Benchmark["status"],
				progress:
					updated.progress &&
					typeof (updated.progress as { completed: number }).completed === "number"
						? {
								completed: (updated.progress as { completed: number }).completed,
								total: (updated.progress as { total: number }).total,
							}
						: benchmark.progress,
				startedAt: updated.startedAt ? String(updated.startedAt) : benchmark.startedAt,
			};
			if (updated.status === "completed" || updated.status === "failed" || updated.status === "cancelled") {
				void fetchDashboard();
			}
		});
		return stop;
	});

	const RUN_STATUS: Record<Benchmark["status"], { label: string; badge: string }> = {
		queued: { label: "Queued", badge: "badge--info" },
		running: { label: "Running", badge: "badge--info" },
		completed: { label: "Completed", badge: "badge--success" },
		failed: { label: "Failed", badge: "badge--danger" },
		cancelled: { label: "Cancelled", badge: "badge--neutral" },
	};
	/** Runs are numbered from the first; the runs API lists them newest first. */
	const runNumber = $derived.by(() => {
		const index = siblingRuns.findIndex((run) => run._id === benchmark?._id);
		return index >= 0 ? siblingRuns.length - index : null;
	});
	$effect(() => onrunnumber?.(runNumber));
	const latestRunHref = $derived.by(() => {
		const latest = siblingRuns[0];
		const project = projectId || benchmark?.projectId;
		if (!latest || !benchmark?.definitionId || !project || latest._id === benchmark._id) return null;
		return FIND_ROUTES.projectBenchmarkRunResults(project, benchmark.definitionId, latest._id);
	});
	const runFacts = $derived.by(() => {
		if (!benchmark) return "";
		const when = benchmark.completedAt ?? benchmark.startedAt ?? benchmark.createdAt;
		const models = benchmark.modelIds.length;
		return [
			when ? formatProjectHomeDate(when) : null,
			models ? `${models} ${models === 1 ? "model" : "models"}` : null,
			uniqueInputCount ? `${uniqueInputCount} ${uniqueInputCount === 1 ? "example" : "examples"}` : null,
			`Dataset v${benchmark.datasetVersion}`,
			scenarioLabel(benchmark.scenarioId, "No scenario"),
		].filter(Boolean).join(" · ");
	});

	let moreMenu = $state<HTMLDetailsElement>();
	let collectionDialog = $state<HTMLDialogElement>();
	function openCollectionDialog() {
		if (moreMenu) moreMenu.open = false;
		collectionNote = null;
		collectionError = null;
		collectionDialog?.showModal();
	}

	const runProgressPct = $derived(
		benchmark?.progress
			? progressPercent(benchmark.progress as { completed: number; total: number })
			: null,
	);
</script>

<div class={embedded ? undefined : "max-w-7xl"}>
	{#if !embedded}
		<FindModelsJourneyBanner projectId={projectId || undefined} projectName={projectName} />
	{/if}

	<header class="mb-5 flex items-start justify-between gap-3">
		<div class="flex min-w-0 flex-1 items-start gap-2">
			{#if !embedded}
				<button class="btn btn--ghost btn--icon" onclick={onback} aria-label="Back to benchmarks">
					<svg class="size-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
					</svg>
				</button>
			{/if}
			<div class="min-w-0">
				<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
					<h1 class="page-title wrap-anywhere">
						{runNumber ? `Dataset test ${runNumber} · ` : ""}{benchmark?.name ?? "Test results"}
					</h1>
					{#if benchmark}
						<span class="badge {RUN_STATUS[benchmark.status]?.badge ?? 'badge--neutral'}">{RUN_STATUS[benchmark.status]?.label ?? benchmark.status}</span>
					{/if}
				</div>
				{#if benchmark}
					<p class="mt-1 text-sm text-ink-subtle">{runFacts}</p>
				{/if}
				{#if latestRunHref}
					<a href={latestRunHref} class="link mt-1 inline-block text-sm">See the latest run →</a>
				{/if}
			</div>
		</div>
		{#if benchmark && !loading && !error}
			<details class="relative shrink-0" bind:this={moreMenu}>
				<summary class="btn btn--secondary btn--icon list-none" aria-label="More actions">
					<svg class="size-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
						<circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" />
					</svg>
				</summary>
				<div class="menu-panel absolute right-0 mt-1 w-60">
					{#if headerActions}{@render headerActions()}{/if}
					{#if collectionModelIds.length > 0}
						<button type="button" class="menu-item" onclick={openCollectionDialog}>Add a model to a collection</button>
					{/if}
				</div>
			</details>
		{/if}
	</header>
	{#if error}
		<div class="card p-6 text-center">
			<p class="text-sm text-danger mb-3">{error}</p>
			<button class="btn btn--secondary text-sm" onclick={fetchDashboard}>Retry</button>
		</div>
	{:else if loading}
		<div class="space-y-4">
			<div class="card p-6 animate-pulse h-32"></div>
			<div class="grid gap-4 sm:grid-cols-3">
				<div class="card p-5 animate-pulse h-40"></div>
				<div class="card p-5 animate-pulse h-40"></div>
				<div class="card p-5 animate-pulse h-40"></div>
			</div>
		</div>
	{:else if benchmark && benchmark.status !== "completed"}
		{#if benchmark.status === "failed"}
			{@const failureMessage = benchmark.errorMessage?.trim() || BENCHMARK_INTERNAL_FAILURE_MESSAGE}
			<section class="panel" aria-labelledby="run-state-title">
				<h2 id="run-state-title" class="section-title">This run failed</h2>
				<p class="notice notice--danger mt-3" role="alert">{failureMessage}</p>
				<div class="mt-4 flex flex-wrap items-center gap-2">
					{#if canRerun}
						<button aria-busy={rerunBusy} type="button" class="btn btn--primary" disabled={rerunBusy} onclick={rerunBenchmark}>
							{rerunBusy ? "Starting…" : "Run again"}
						</button>
					{/if}
					{#if isInsufficientCreditsFailure(failureMessage)}
						<CreditAction {orgId} projectId={linkedProjectId} class="btn btn--secondary" />
					{/if}
				</div>
				{#if rerunError}<p class="text-error mt-2" role="alert">{rerunError}</p>{/if}
			</section>
		{:else}
			<section class="panel" aria-labelledby="run-state-title">
				<h2 id="run-state-title" class="section-title">
					{benchmark.status === "cancelled" ? "This run was cancelled" : benchmark.status === "queued" ? "Waiting to start" : "Running"}
				</h2>
				{#if benchmark.status !== "cancelled"}
					<p class="mt-1 text-sm text-ink-muted">Results appear here when the run finishes. This page updates on its own.</p>
				{/if}
				{#if runProgressPct != null}
					<div class="mt-4 max-w-sm">
						<div class="meter" role="progressbar" aria-label="Run progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={runProgressPct}>
							<span class="meter-fill" style="width: {runProgressPct}%"></span>
						</div>
						<p class="mt-2 text-xs text-ink-subtle">
							{runProgressPct}% complete{#if benchmark.progress} · {benchmark.progress.completed} of {benchmark.progress.total} calls{/if}
						</p>
					</div>
				{/if}
			</section>
		{/if}
	{:else if benchmark}
		{#if exampleRun}
			<p class="notice notice--info mb-5">Saved example results. Cost and latency are not available for this copy.</p>
		{/if}
		<Tabs
			class="mb-5"
			label="Run results sections"
			idPrefix="run"
			tabs={[
				{ id: "overview", label: "Overview" },
				{ id: "records", label: "Records", count: uniqueInputCount || null },
			]}
			selected={activeTab}
			onSelect={selectTab}
		/>
		<div role="tabpanel" id="run-panel-{activeTab}" aria-labelledby="run-tab-{activeTab}">
		{#if activeTab === "overview"}
			<div class="space-y-6">
				{#if awaitingDecision && visibleProposal}
					<RecommendationApprovalPanel
						{orgId}
						{benchmarkId}
						proposal={visibleProposal.proposal}
						modelName={visibleProposal.modelName}
						tierLabel={approvedModelTierLabel(visibleProposal.proposal.tier)}
						{onreviewed}
					>
						{#snippet summary()}{#if proposalSummary}<ApprovalSummaryView summary={proposalSummary} />{/if}{/snippet}
					</RecommendationApprovalPanel>
				{:else if recommendationsByModel.size > 0 || visibleProposal || benchmark.approvedModel}
					<section class="panel {decision.accent ? 'panel--accent' : ''} flex flex-wrap items-center justify-between gap-x-6 gap-y-3" aria-labelledby="decision-title">
						<div class="min-w-0 flex-1 basis-72">
							<p class="eyebrow {decision.accent ? 'eyebrow--accent' : ''}">Decision</p>
							<h2 id="decision-title" class="section-title wrap-anywhere">{decision.title}</h2>
							{#if decision.lead}<p class="mt-1 text-sm text-ink-muted">{decision.lead}</p>{/if}
							{#if !canDecide && decision.choose}<p class="mt-1 text-sm text-ink-muted">Someone who can run dataset tests chooses the model.</p>{/if}
						</div>
						<div class="flex flex-wrap gap-2">
							{#if decision.details && hasDecisionDetails}
								<button type="button" class="btn {decision.accent && !decision.choose ? 'btn--primary' : 'btn--secondary'}" onclick={showDecisionDetails}>{decision.details}</button>
							{/if}
							{#if decision.choose && canDecide}
								{@const pick = decision.choose}
								<button type="button" class="btn btn--primary" aria-label="{chooseLabel}: {pick.modelName}" onclick={() => (selectingTier = pick.tier)}>{chooseLabel}</button>
							{/if}
						</div>
					</section>
				{/if}

				{#snippet choose(modelId: string, pick: Recommendation | undefined)}
					{#if pick && pendingProposal?.modelId !== modelId}
						<button
							type="button"
							class="btn btn--secondary btn--sm"
							aria-label="{modelId === selectedModelId ? 'Update reason for' : `${chooseLabel}:`} {pick.modelName}"
							onclick={() => (selectingTier = pick.tier)}
						>{modelId === selectedModelId ? "Update reason" : approvalRequired && linkedProjectId ? "Submit" : "Choose"}</button>
					{/if}
				{/snippet}

				<div class="card overflow-hidden">
					<div class="card-header">
						<div class="flex flex-wrap items-center justify-between gap-3">
							<div>
								<h2 class="section-title">Results by model</h2>
								{#if uniqueInputCount > 0}
									<p class="mt-1 text-sm text-ink-muted">
										{uniqueInputCount} {uniqueInputCount === 1 ? "dataset example" : "dataset examples"}
										{#if !routingRun && primaryMetric && scoredCounts.length > 0}
											{@const minimum = Math.min(...scoredCounts)}
											{@const maximum = Math.max(...scoredCounts)}
											· {minimum === maximum ? minimum : `${minimum}–${maximum}`} scored {maximum === 1 ? "record" : "records"} per model
										{/if}
										{#if !resultsComplete}
											· Partial results loaded
										{:else if uniqueInputCount < SMOKE_ROW_LIMIT}
											· <span class="font-medium text-amber-700 dark:text-amber-300">Limited evidence</span>
										{/if}
									</p>
								{/if}
							</div>
							<div class="flex w-full flex-wrap items-end gap-3 sm:w-auto">
							<details class="relative">
								<summary class="btn btn--secondary btn--sm list-none">Columns{hiddenColumns > 0 ? ` (${hiddenColumns} hidden)` : ""}</summary>
								<div class="menu-panel absolute left-0 z-20 mt-1 w-60 p-2 sm:right-0 sm:left-auto">
									{#each optionalColumns as column (column.key)}
										<label class="flex min-h-9 cursor-pointer items-center gap-2 px-2 text-sm text-ink">
											<input type="checkbox" class="rounded border-line" checked={columnOn(column.key)} onchange={(event) => (columnChoice = { ...columnChoice, [column.key]: event.currentTarget.checked })} />
											{column.label}
										</label>
									{/each}
								</div>
							</details>
							<label class="w-full text-sm text-ink-muted sm:w-auto">
								Compare against
								<select
									class="form-input mt-1 block w-full max-w-xs text-sm"
									value={baselineModelId}
									onchange={(event) => (comparisonBaselineId = event.currentTarget.value)}
								>
									<option value="">No comparison baseline</option>
									{#each sortedModelResults as result (result.modelId)}
										<option value={result.modelId}>{modelName(result.modelId)}</option>
									{/each}
								</select>
							</label>
							</div>
						</div>
						{#if mustHavesText(mustHaves)}
							<div class="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm text-ink-muted">
								<p><span class="font-medium text-ink">Must-haves:</span> {mustHavesText(mustHaves)}. {meetingCount} of {comparisonRows.length} {comparisonRows.length === 1 ? "model" : "models"} {meetingCount === 1 ? "meets" : "meet"} them.</p>
								<label class="inline-flex min-h-8 items-center gap-2">
									<input type="checkbox" class="rounded border-line" bind:checked={onlyMeeting} />
									Only models that meet them
								</label>
							</div>
						{/if}
						{#if routingRun}
							<p class="mt-1 text-xs text-ink-subtle">Routing counts include each ticket attempt. Failed calls are shown separately from invalid output.</p>
						{/if}
						{#if pendingModelIds.length > 0}
							<p class="mt-1 text-xs text-ink-subtle">
								Scores are from models that completed a run on this dataset.
							</p>
						{/if}
					</div>
					{#if mockRun}
						<p class="px-4 pt-3 text-xs text-ink-subtle sm:px-5">Sample run: no provider was called, so scores, cost and latency are made up.</p>
					{/if}
					<p class="px-4 pt-2 text-xs text-ink-subtle sm:hidden">Scroll the table to see more metrics.</p>
					<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users need to scroll the table.) -->
					<div class="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600" role="region" aria-label="Model comparison scores" tabindex="0">
						<table class="benchmark-comparison">
							<thead>
								<tr>
									<SortHeader key="model" first="asc" align="left" class="benchmark-comparison-model text-left" sort={tableSort} onSort={(next) => (tableSort = next)}>Model</SortHeader>

									{#each shownMetrics as metric (metric)}
										<SortHeader key="metric:{metric}" first={bestFirst(metric)} class="text-right" sort={tableSort} onSort={(next) => (tableSort = next)}>{comparisonMetricLabel(metric)}{#if !routingRun && metric === primaryMetric}<span class="block text-xs font-normal">95% CI</span>{/if}</SortHeader>
									{/each}
									{#if routingRun}
										<SortHeader key="failed" first="asc" class="text-right" sort={tableSort} onSort={(next) => (tableSort = next)}>Failed calls</SortHeader>
									{/if}
									{#if columnOn("passed")}<SortHeader key="passed" first="asc" class="text-right" sort={tableSort} onSort={(next) => (tableSort = next)}>Cost per passed case</SortHeader>{/if}
									{#if columnOn("cost")}<SortHeader key="cost" first="asc" class="text-right" sort={tableSort} onSort={(next) => (tableSort = next)}>Run cost</SortHeader>{/if}
									{#if !routingRun && columnOn("failed")}<SortHeader key="failed" first="asc" class="text-right" sort={tableSort} onSort={(next) => (tableSort = next)}>Failed answers</SortHeader>{/if}
									<SortHeader key="latency" first="asc" class="text-right" sort={tableSort} onSort={(next) => (tableSort = next)}>Mean latency</SortHeader>
									{#if showMonthly}<SortHeader key="monthly" first="asc" class="text-right" sort={tableSort} onSort={(next) => (tableSort = next)}>Projected monthly</SortHeader>{/if}
									{#if showChoose}<th scope="col" class="max-sm:hidden"><span class="sr-only">Actions</span></th>{/if}
								</tr>
							</thead>
							<tbody>
								{#each tableRows as result (result.modelId)}
									{@const rollup = rollupFor(result.modelId)}
									{@const primaryStats = primaryStatsByModel.get(result.modelId)}
									{@const routing = routingCounts.get(result.modelId)}
									{@const pick = pickFor(result.modelId)}
									<tr>
										<th scope="row" class="benchmark-comparison-model text-left font-normal">
											<p class="font-medium text-ink">{modelName(result.modelId)}</p>
											{#if !mockRun}
												<p class="card-meta mt-0.5 wrap-anywhere">{modelDetail(result.modelId)}</p>
											{/if}
											<span class="mt-1 flex flex-wrap gap-1">
												{#if !routingRun && result.rank === 1 && !result.selfJudged}<span class="badge badge--success">Leading</span>{/if}
												{#if !routingRun && (result.selfJudged || result.rank === 0)}<span class="badge badge--neutral" title="Judged by itself, so left out of the ranking">Self-judged</span>{/if}
												{#if pendingProposal?.modelId === result.modelId}
													<span class="badge badge--warning">Awaiting approval</span>
												{:else if benchmark.approvedModel?.modelId === result.modelId}
													{@const current = isCurrentApproval(benchmark.approvedModel)}
													<span class="badge {current ? 'badge--success' : 'badge--neutral'}">{current ? "Approved" : "Approval replaced"}</span>
												{/if}
												{#if result.modelId === currentModelId && result.modelId !== benchmark.approvedModel?.modelId}<span class="badge badge--info">Current model</span>
												{:else if result.modelId === baselineModelId}<span class="badge badge--info">Comparison baseline</span>{/if}
												{#if recommendationsByModel.size > 1}
													{#each recommendationsByModel.get(result.modelId) ?? [] as { tier } (tier)}
														{#if tier !== "performance" || (result.modelId !== leaderId && !routingRun)}<span class="badge badge--neutral">{tierLabels[tier]}</span>{/if}
													{/each}
												{/if}
											</span>
											{#if showChoose}<span class="mt-2 block sm:hidden">{@render choose(result.modelId, pick)}</span>{/if}
										</th>

										{#each shownMetrics as metric (metric)}
											{@const delta = comparisonDelta(result.modelId, metric)}
											<td class="text-right font-mono {!routingRun && bestByMetric.get(metric) === result.modelId ? 'font-semibold text-ink' : 'text-ink-muted'}">
												{#if routingRun && metric === "routing_valid_output"}
													{resultsComplete ? routing?.invalid ?? 0 : "—"}
												{:else if routingRun && (metric === "routing_ticket_pass" || metric === "routing_queue_match")}
													{resultsComplete ? `${(metric === "routing_ticket_pass" ? routing?.pass : routing?.queue) ?? 0} / ${plannedRoutingCalls ?? routing?.scored ?? 0}` : "—"}
												{:else}
															{result.scores[metric] === undefined ? "—" : formatScore(result.scores[metric])}
												{/if}
												{#if delta != null}
													<span class={delta < 0 ? "ml-1 text-red-700 dark:text-red-400" : "ml-1 text-emerald-700 dark:text-emerald-400"}>
														({delta >= 0 ? "+" : ""}{(delta * 100).toFixed(1)}pp)
													</span>
												{/if}
												{#if !routingRun && metric === primaryMetric && primaryStats}
													<span class="card-meta block whitespace-nowrap font-sans">
														{primaryStats.count > 1 ? `±${(primaryStats.confidence95 * 100).toFixed(1)} pp · ` : ""}n={primaryStats.count}
													</span>
												{/if}
											</td>
										{/each}
										{#if routingRun}
											<td class="text-right">{plannedRoutingCalls === null ? "—" : Math.max(0, plannedRoutingCalls - (routing?.scored ?? 0))}</td>
										{/if}
										{#if columnOn("passed")}
											{@const passed = passedByModel.get(result.modelId)}
											{@const perRequest = measured(result.modelId).costUsd}
											<td class="text-right">
												{passed?.costUsd == null ? "—" : requestCost(passed.costUsd)}
												{#if passed}<span class="card-meta block whitespace-nowrap">{passed.passed} of {passed.total} passed{perRequest === null ? "" : ` · ${requestCost(perRequest)} a request`}</span>{/if}
												{#if overLimit(result.modelId, "cost")}<span class="block text-xs text-danger">Over the limit</span>{/if}
											</td>
										{/if}
										{#if columnOn("cost")}<td class="text-right">{exampleRun || rollup.totalCost === null ? "—" : `$${rollup.totalCost.toFixed(4)}`}</td>{/if}
										{#if !routingRun && columnOn("failed")}
											{@const answers = failedByModel.get(result.modelId)}
											<td class="text-right">{answers ? `${answers.failed} of ${answers.total}` : "—"}</td>
										{/if}
										<td class="text-right">{exampleRun || !modelRollups[result.modelId] ? "—" : `${rollup.avgLatency}ms`}{#if overLimit(result.modelId, "latency")}<span class="block text-xs text-danger">Over the limit</span>{/if}</td>
										{#if showMonthly}
											{@const monthly = monthlyCost(pick)}
											<td class="text-right">
												{monthly === null ? "—" : `$${monthly.toFixed(2)}`}
												{#if pick?.projectedCostPerRequestUsd != null}<span class="card-meta block whitespace-nowrap">${pick.projectedCostPerRequestUsd.toFixed(6)} per request</span>{/if}
											</td>
										{/if}
										{#if showChoose}<td class="text-right max-sm:hidden">{@render choose(result.modelId, pick)}</td>{/if}
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</div>

				{#if showChoose && tableRows.some((row) => !pickFor(row.modelId))}
					<p class="text-sm text-ink-muted">A test can put forward the models that are best on score, cost or value.{#if parentDefinition?.sourceMatch?.matchId && projectId}{" To use another one, "}<a class="link" href={FIND_ROUTES.projectQuickCompareDetail(projectId, parentDefinition.sourceMatch.matchId)}>choose it in the comparison</a>.{/if}</p>
				{/if}
				{#if lowScoreCount > 0}
					<p class="text-sm text-ink-muted">
						{lowScoreCount} {lowScoreCount === 1 ? "example" : "examples"} scored under {passMark}% on at least one measure.
						<button type="button" class="link" onclick={() => { setShow("low"); selectTab("records"); }}>Review low scores →</button>
					</p>
				{/if}
				{#if missingProjections && !exampleRun && recommendations.length > 0}
					{#if projectId && planningEnabled}
						<p class="text-sm"><a class="link" href={`${FIND_ROUTES.projectSettings(projectId)}#workload-planning`}>Estimate monthly cost: set up workload planning →</a></p>
					{:else}
						<p class="text-sm text-ink-muted">Monthly cost estimates need workload planning.</p>
					{/if}
				{/if}

				{#if hasDecisionDetails}
					<section class="panel scroll-mt-20" aria-labelledby="decision-details-title">
						<h2 id="decision-details-title" class="section-title scroll-mt-20" tabindex="-1">Decision details</h2>
						{#if visibleProposal && !awaitingDecision}
						<div class="mt-4">
					<RecommendationApprovalPanel
						{orgId}
						{benchmarkId}
						proposal={visibleProposal.proposal}
						modelName={visibleProposal.modelName}
						tierLabel={approvedModelTierLabel(visibleProposal.proposal.tier)}
						{onreviewed}
					/>
						</div>
						{/if}

						{#if isCurrentApproval(benchmark.approvedModel)}
							{#if linkedProjectId && benchmark.datasetId && benchmark.datasetVersion && !benchmark.canonicalDataset}
								<div class="mt-4 rounded-lg border border-line bg-surface p-4">
									<p class="text-sm font-medium text-ink">Reuse this run's dataset for re-tests</p>
									<p class="mt-1 text-sm text-ink-muted">
										This run used dataset version {benchmark.datasetVersion}. Link it so a re-test started from an alert can use it automatically.
									</p>
									<button aria-busy={canonicalLinkBusy} type="button" class="btn btn--secondary btn--sm mt-3" disabled={canonicalLinkBusy} onclick={linkRunDataset}>
										{canonicalLinkBusy ? "Linking…" : "Link run dataset"}
									</button>
									{#if canonicalLinkError}
										<p role="alert" class="text-error mt-2">{canonicalLinkError}</p>
									{/if}
								</div>
							{/if}
							<div class="mt-4">
								<DriftWatchPanel
									{orgId}
									{benchmarkId}
									{projectId}
									compact
									hasSavedModel={projectHasSavedModel}
									driftWatch={projectDriftWatch}
									savedModel={driftSavedModel}
									onupdated={(watch) => {
										projectDriftWatch = watch;
										projectHasSavedModel = true;
									}}
								/>
							</div>
						{/if}
						{#if benchmark.recommendation || benchmark.approvedModel}
							<div class="mt-4">
								<BenchmarkDecisionRecord
									{orgId}
									{benchmarkId}
									showComments={!visibleProposal}
									version={`${benchmark.recommendation?.status ?? ""}:${benchmark.recommendation?.reviewedAt ?? ""}:${benchmark.approvedModel?.acceptedAt ?? ""}`}
								/>
							</div>
						{/if}
					</section>
				{/if}

				<FieldAccuracyGrid
					models={sortedModelResults.map((row) => ({ modelId: row.modelId, name: modelName(row.modelId), scores: row.scores ?? {} }))}
				/>

				{#if pendingModelIds.length > 0}
					<div class="card overflow-hidden">
						<div class="card-header">
							<h2 class="section-title">
								Not evaluated
							</h2>
							<p class="mt-1 text-sm text-ink-muted">
								These models were added to this test and have not been run against the
								dataset. A completed run is required before they receive scores or can be
								chosen from it.
							</p>
						</div>
						<ul class="divide-y divide-line">
							{#each pendingModelIds as modelId (modelId)}
								<li class="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
									<div class="min-w-0">
										<p class="font-medium text-ink">
											{modelName(modelId)}
										</p>
										<p class="text-xs text-ink-subtle">
											{modelDetail(modelId)}
										</p>
										<p class="text-xs text-ink-subtle">
											{providerName(modelId)}
										</p>
									</div>
									<span class="badge badge--warning">No dataset run</span>
								</li>
							{/each}
						</ul>
						{#if projectId && benchmark.definitionId}
							<div class="border-t border-line px-6 py-4">
								<a
									class="btn btn--secondary text-sm inline-flex"
									href={FIND_ROUTES.projectBenchmarkDetail(
										projectId,
										benchmark.definitionId,
									)}
								>
									Test again
								</a>
							</div>
						{/if}
					</div>
				{/if}


			</div>
		{:else if activeTab === "records"}
			<div class="space-y-3">
				<div class="flex flex-wrap items-end justify-between gap-3">
					<SegmentedControl label="Records to show" options={showOptions} value={caseFilters.show ?? "all"} onChange={setShow} size="sm" />
					<div class="grid w-full grid-cols-2 items-end gap-3 sm:flex sm:w-auto">
						{#if sortedModelResults.length > 1}
							<label class="form-label">
								Model
								<select class="form-input mt-1 sm:w-auto" value={caseFilters.modelId} onchange={(event) => updateCaseFilters({ modelId: event.currentTarget.value })}>
									<option value="all">All models</option>
									{#each sortedModelResults as model (model.modelId)}
										<option value={model.modelId}>{modelName(model.modelId)}</option>
									{/each}
								</select>
							</label>
						{/if}
						<label class="form-label">
							Order
							<select class="form-input mt-1 sm:w-auto" bind:value={recordOrder} onchange={() => (casePage = 0)}>
								<option value="dataset">Dataset order</option>
								<option value="lowest">Lowest score first</option>
							</select>
						</label>
					</div>
				</div>
				<details class="text-sm" open={moreFiltersSet > 0}>
					<summary class="link inline-block">More filters{moreFiltersSet ? ` (${moreFiltersSet})` : ""}</summary>
					<div class="mt-2 grid gap-3 sm:grid-cols-3">
						{#if availableTags.length > 1}
							<label class="form-label">
								Tag
								<select class="form-input mt-1" value={caseFilters.tag} onchange={(event) => updateCaseFilters({ tag: event.currentTarget.value })}>
									<option value="all">All tags</option>
									{#each availableTags as tag (tag)}<option value={tag}>{tag}</option>{/each}
								</select>
							</label>
						{/if}
						{#if resultStatuses.length > 1}
							<label class="form-label">
								Status
								<select class="form-input mt-1" value={caseFilters.status} onchange={(event) => updateCaseFilters({ status: event.currentTarget.value })}>
									<option value="all">All statuses</option>
									{#each resultStatuses as status (status)}<option value={status}>{statusLabel(status)}</option>{/each}
								</select>
							</label>
						{/if}
						<label class="form-label">
							Average score at least (%)
							<input
								class="form-input mt-1"
								type="number"
								inputmode="numeric"
								min="0"
								max="100"
								step="5"
								placeholder="Any"
								value={caseFilters.minScore == null ? "" : Math.round(caseFilters.minScore * 100)}
								oninput={(event) => updateCaseFilters({ minScore: event.currentTarget.value === "" ? null : Number(event.currentTarget.value) / 100 })}
							/>
						</label>
					</div>
				</details>
				{#if caseFilters.show === "low" && lowSummary.answers > 0}
					<div class="panel panel--muted text-sm text-ink-muted">
						<p>
							<strong class="text-ink">{lowSummary.answers} low {lowSummary.answers === 1 ? "answer" : "answers"}</strong>
							in {lowSummary.examples} {lowSummary.examples === 1 ? "example" : "examples"}: a score under {passMark}%.
							Each example shows every model's answer.
						</p>
						<p class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
							<span>Low on</span>
							{#each lowSummary.byMetric as { metric, count } (metric)}
								<button
									type="button"
									class="link {caseFilters.lowMetric === metric ? 'font-semibold underline' : ''}"
									aria-pressed={caseFilters.lowMetric === metric}
									onclick={() => updateCaseFilters({ lowMetric: caseFilters.lowMetric === metric ? null : metric })}
								>{comparisonMetricLabel(metric)} {count}</button>
							{/each}
						</p>
						{#if lowSummary.byModel.length > 1}
							<p class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
								<span>From</span>
								{#each lowSummary.byModel as { modelId, count } (modelId)}
									<button
										type="button"
										class="link {caseFilters.modelId === modelId ? 'font-semibold underline' : ''}"
										aria-pressed={caseFilters.modelId === modelId}
										onclick={() => updateCaseFilters({ modelId: caseFilters.modelId === modelId ? "all" : modelId })}
									>{modelName(modelId)} {count}</button>
								{/each}
							</p>
						{/if}
					</div>
				{/if}
				<p class="text-sm text-ink-muted">
					{recordGroups.length} {recordGroups.length === 1 ? "example" : "examples"} ·
					{filteredCases.length} {filteredCases.length === 1 ? "answer" : "answers"}
					{#if caseFilters.show !== "low"}· Scores under {passMark}% are marked low.{/if}
					{#if filtersSet}<button type="button" class="link ml-1" onclick={clearFilters}>Clear filters</button>{/if}
				</p>
				{#if visibleCases.length > 0}
					<ul class="card divide-y divide-line" aria-label="Benchmark records">
						{#each visibleCases as { sampleIndex, executions } (sampleIndex)}
							{@const sample = executions[0]}
							{@const expanded = expandedSample === sampleIndex}
							<li id="benchmark-example-{sampleIndex}" class="scroll-mt-20">
								<button
									type="button"
									class="card-body benchmark-record-toggle"
									aria-expanded={expanded}
									onclick={() => openExample(expanded ? null : sampleIndex)}
								>
									<span class="block min-w-0">
										<span class="card-meta block font-medium">Example {sampleIndex + 1}</span>
										<span class="mt-1 block wrap-anywhere text-ink {expanded ? 'whitespace-pre-wrap' : 'line-clamp-2'}">{inputPreview(sample.input)}</span>
										<span class="mt-2 flex flex-wrap gap-1.5">
											{#each modelScoreChips(executions, passMark) as chip (chip.modelId)}
												<span class="badge {chip.failed || chip.low ? 'badge--danger' : 'badge--neutral'}">
													{#if chip.failed}
														{modelName(chip.modelId)} · Failed
													{:else if chip.low && chip.weakest}
														{modelName(chip.modelId)} · {comparisonMetricLabel(chip.weakest.metric)} {Math.round(displayedScore(chip.weakest.metric, chip.weakest.value) * 100)}%
													{:else}
														{modelName(chip.modelId)}{chip.score == null ? "" : ` ${Math.round(chip.score * 100)}%`}
													{/if}
												</span>
											{/each}
										</span>
									</span>
									<span class="self-start font-semibold text-brand-700 dark:text-brand-300">{expanded ? "Hide" : "Show"}</span>
								</button>
								{#if expanded}
									<div class="border-t border-line p-4">
										<BenchmarkCaseDetail
											input={sample.input}
											showInput={false}
											expectedOutput={sample.expectedOutput}
											highlightMissing={!routingRun && (benchmark?.config.metrics ?? []).some((metric) => OVERLAP_METRICS.has(metric))}
											{highlightIndex}
											onhighlight={(index) => (highlightIndex = index)}
											routing={routingRun}
											inspectedOutputId={inspectedResultId ? `benchmark-result-${inspectedResultId}` : null}
											outputs={executions.map((item) => ({
												id: `benchmark-result-${item._id}`,
												label: multipleAttempts ? `${modelName(item.modelId)} · Attempt ${item.runIndex + 1}` : modelName(item.modelId),
												output: item.actualOutput,
												scores: routingRun ? item.scores : undefined,
											}))}
										>
											{#snippet meta()}
												{@const tags = resultTags(sample)}
												{#if tags.length > 0 || sample.caseId}
													<p class="flex flex-wrap items-center gap-1.5 text-xs text-ink-subtle">
														{#each tags as tag (tag)}<span class="badge badge--neutral">{tag}</span>{/each}
														{#if sample.caseId}<span class="ml-1">Case {sample.caseId}</span>{/if}
													</p>
												{/if}
											{/snippet}
											{#snippet outputSummary(index)}
												{@const item = executions[index]}
												{#if isFailedResult(item)}
													<span class="badge badge--danger mt-1">{statusLabel(resultStatus(item))}</span>
												{/if}
												<ul class="mt-1 space-y-1.5 text-sm">
													{#each Object.entries(item.scores) as [metric, score] (metric)}
														{#if !routingRun || !Object.hasOwn(TICKET_ROUTING_METRICS, metric)}
															{@const low = isLowScore(metric, score, passMark)}
															{@const reason = scoreReason(metric, item)}
															<li>
																<span class="text-ink-muted" title={benchmarkMetricDescription(metric) || undefined}>{comparisonMetricLabel(metric)}</span>
																<strong class={low ? "text-red-700 dark:text-red-300" : "text-ink"}>{formatScore(score)}{low ? " · Low" : ""}</strong>
																{#if reason}<span class="block text-xs text-ink-subtle">{reason}</span>{/if}
															</li>
														{/if}
													{/each}
												</ul>
											{/snippet}
											{#snippet executionDetails(index)}
												{@const item = executions[index]}
												{@const kind = taskKindFor(item)}
												{@const evidence = item.evaluatorEvidence ?? item.metadata.evaluatorEvidence}
												{@const checklist = criteriaChecklist(evidence)}
												<div class="mt-3 space-y-3 border-t border-line pt-3">
													{#if checklist?.scored}
														<section aria-label="Criteria met" class="space-y-1">
															<p class="text-sm font-medium text-ink">Meets {checklist.met} of {checklist.total} criteria</p>
															<ul class="space-y-1">
																{#each checklist.verdicts as verdict, index (index)}
																	<li class="flex items-start gap-2 text-sm">
																		<span aria-hidden="true" class={verdict.met ? "text-emerald-700 dark:text-emerald-300" : "text-danger"}>{verdict.met ? "✓" : "✗"}</span>
																		<span>
																			<span class="sr-only">{verdict.met ? "Met:" : "Not met:"}</span>
																			{verdict.criterion}
																			{#if verdict.reason}<span class="block text-xs text-ink-subtle">{verdict.reason}</span>{/if}
																		</span>
																	</li>
																{/each}
															</ul>
														</section>
													{:else if checklist}
														<p class="text-sm text-ink-subtle">Criteria not checked: {checklist.reason}.</p>
													{/if}
													{#if !exampleRun}
														<p class="text-xs text-ink-subtle">{usageLine(item.metadata)}</p>
													{/if}
													{#if evidence || kind === "rag" || kind === "agent"}
													<details>
														<summary class="link inline-block text-sm">Details</summary>
														<div class="mt-2 space-y-3">
															{#if kind === "rag" || kind === "agent"}
																<div>
																	<p class="text-sm font-medium text-ink">{kind === "rag" ? "Retrieved context and citations" : "Agent trajectory"}</p>
																	<pre class="mt-1 max-h-72 overflow-auto rounded bg-surface-muted p-2 text-xs">{JSON.stringify(kind === "rag" ? { contexts: item.metadata.contexts, citations: item.metadata.citations } : item.metadata.trajectory ?? item.metadata.steps ?? [], null, 2)}</pre>
																</div>
															{/if}
															{#if evidence}
																<div>
																	<p class="text-sm font-medium text-ink">Evaluator evidence</p>
																	<pre class="mt-1 max-h-72 overflow-auto rounded bg-surface-muted p-2 text-xs">{JSON.stringify(evidence, null, 2)}</pre>
																</div>
															{/if}
														</div>
													</details>
													{/if}
												</div>
											{/snippet}
										</BenchmarkCaseDetail>
										<nav class="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-t border-line pt-3" aria-label="Examples">
											<button type="button" class="btn btn--secondary btn--sm justify-self-start" disabled={exampleNeighbours.previous == null} onclick={() => openExample(exampleNeighbours.previous, true)}><span>← Previous <span class="max-sm:sr-only">example</span></span></button>
											<button type="button" class="btn btn--ghost btn--sm" onclick={() => openExample(null, true)}>Hide</button>
											<button type="button" class="btn btn--secondary btn--sm justify-self-end" disabled={exampleNeighbours.next == null} onclick={() => openExample(exampleNeighbours.next, true)}><span>Next <span class="max-sm:sr-only">example</span> →</span></button>
										</nav>
									</div>
								{/if}
							</li>
						{/each}
					</ul>
				{:else}
					<div class="card p-8 text-center">
						<p class="text-sm text-ink-muted">
							{caseFilters.show === "low" && !moreFiltersSet && caseFilters.modelId === "all"
								? "No low scores in this run."
								: "No records match these filters."}
						</p>
						{#if filtersSet}
							<button type="button" class="btn btn--secondary btn--sm mt-3" onclick={clearFilters}>Clear filters</button>
						{/if}
					</div>
				{/if}
				{#if totalCasePages > 1}
					<nav class="flex items-center justify-between gap-3 text-sm text-ink-muted" aria-label="Record pages">
						<button type="button" class="btn btn--secondary btn--sm" disabled={casePage === 0} onclick={() => (casePage -= 1)}>Previous</button>
						<span>Page {Math.min(casePage + 1, totalCasePages)} of {totalCasePages}</span>
						<button type="button" class="btn btn--secondary btn--sm" disabled={casePage >= totalCasePages - 1} onclick={() => (casePage += 1)}>Next</button>
					</nav>
				{/if}
			</div>
		{/if}
		</div>
	{/if}
	{#if collectionModelIds.length > 0}
		{@const chosenModelId = collectionModelIds.includes(collectionModelId) ? collectionModelId : collectionModelIds[0]}
		<dialog
			bind:this={collectionDialog}
			aria-labelledby="collection-dialog-title"
			class="m-auto w-[min(28rem,calc(100%-2rem))] rounded-card border border-line bg-surface p-5 text-ink shadow-xl backdrop:bg-black/50"
		>
			<h2 id="collection-dialog-title" class="section-title">Add a model to a collection</h2>
			<p class="mt-1 text-sm text-ink-muted">Collections keep models you want to reuse in later comparisons and benchmarks.</p>
			{#if activeTeamId}
				<form
					class="mt-4 grid gap-3"
					onsubmit={(event) => {
						event.preventDefault();
						void addModelToCollection();
					}}
				>
					<label class="form-label" for="collection-model">Model</label>
					<select
						id="collection-model"
						class="form-input"
						value={chosenModelId}
						onchange={(event) => {
							collectionModelId = event.currentTarget.value;
							collectionNote = null;
							collectionError = null;
						}}
					>
						{#each collectionModelIds as modelId (modelId)}
							<option value={modelId}>{modelName(modelId)}</option>
						{/each}
					</select>
					<label class="form-label" for="eval-collection">Collection</label>
					<select
						id="eval-collection"
						bind:value={collectionId}
						class="form-input"
						onchange={() => {
							collectionNote = null;
							collectionError = null;
						}}
					>
						<option value="">Choose a collection</option>
						{#each collections as collection (collection._id)}
							<option value={collection._id}>{collection.name}</option>
						{/each}
					</select>
					<label class="form-label" for="eval-new-collection-name">Or a new collection</label>
					<input
						id="eval-new-collection-name"
						bind:value={newCollectionName}
						placeholder="New collection name"
						class="form-input"
						oninput={() => {
							collectionNote = null;
							collectionError = null;
						}}
					/>
					{#if collectionNote}
						<p class="notice notice--success" role="status">{collectionNote}</p>
					{/if}
					{#if collectionError}
						<p class="notice notice--danger" role="alert">{collectionError}</p>
					{/if}
					<div class="mt-2 flex justify-end gap-2">
						<button type="button" class="btn btn--secondary" onclick={() => collectionDialog?.close()}>Close</button>
						<button aria-busy={collectionBusy} type="submit" class="btn btn--primary" disabled={collectionBusy || (!collectionId && !newCollectionName.trim())}>
							{collectionBusy ? "Adding…" : "Add"}
						</button>
					</div>
				</form>
			{:else}
				<p class="mt-3 text-sm text-ink-muted">Select a team in the header to add models to a collection.</p>
				<div class="mt-4 flex justify-end">
					<button type="button" class="btn btn--secondary" onclick={() => collectionDialog?.close()}>Close</button>
				</div>
			{/if}
		</dialog>
	{/if}
</div>

{#if selection}
	<RecordDecisionModal
		{orgId}
		modelName={selection.modelName}
		{linkedProjectId}
		{approvalRequired}
		onclose={() => (selectingTier = null)}
		onconfirm={(reason) => selectRecommendation(selection.tier, reason)}
	/>
{/if}
