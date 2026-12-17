<script lang="ts">
	import "../../../../styles/features/benchmarks.css";
	import type { Snippet } from "svelte";
	import { tick } from "svelte";
	import FindModelsJourneyBanner from "../../../../components/find/FindModelsJourneyBanner.svelte";
	import DriftWatchPanel from "../../../../components/find/DriftWatchPanel.svelte";
	import BenchmarkSteps from "./BenchmarkSteps.svelte";
	import BenchmarkDecisionRecord from "./BenchmarkDecisionRecord.svelte";
	import RecordDecisionModal from "./RecordDecisionModal.svelte";
	import RecommendationApprovalPanel from "./RecommendationApprovalPanel.svelte";
	import FieldAccuracyGrid from "./FieldAccuracyGrid.svelte";
	import BenchmarkCaseDetail from "./BenchmarkCaseDetail.svelte";
	import { BENCHMARK_METRIC_DEFINITIONS } from "../workflows/runs/benchmark.schema";
	import { TICKET_ROUTING_METRICS } from "../workflows/runs/ticket-routing";
	import { SMOKE_ROW_LIMIT } from "../../golden-datasets/workflows/datasets/dataset-profile";
	import ResponseUsage from "../../../../components/shared/ResponseUsage.svelte";
	import { usageFromStoredMetrics } from "../../../provider-usage";
	import { FIND_ROUTES } from "../../../find";
	import { criteriaChecklist } from "./criteria-checklist";
	import {
		createBenchmarkRun,
		fetchBenchmarkDefinition,
		listBenchmarkRuns,
	} from "./benchmark-api";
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
		distinctServedModel,
		runModelDetail,
		runModelTitle,
		type RunModelSnapshot,
	} from "../../../modules/platform-models/run-model";
	import {
		filterResults,
		groupResultsBySample,
		inputPreview,
		modelMetricStats,
		paginate,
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
		complianceStatus: Record<string, boolean>;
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
			cost: number;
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
		/** When true, omit shell-level chrome (breadcrumb, padding) — parent layout provides it. */
		embedded?: boolean;
		onback: () => void;
		headerActions?: Snippet;
	}

	let {
		orgId,
		benchmarkId,
		projectId = "",
		activeTeamId = "",
		planningEnabled = false,
		embedded = false,
		onback,
		headerActions,
	}: Props = $props();

	let projectName = $state<string | undefined>(undefined);
	let projectDriftWatch = $state<ProjectDriftWatch | undefined>(undefined);
	let projectHasSavedModel = $state(false);

	let benchmark = $state<Benchmark | null>(null);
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
	let loading = $state(true);
	let error = $state<string | null>(null);
	let activeTab = $state<"overview" | "errors" | "records">("overview");
	let expandedSample = $state<number | null>(null);
	let inspectedResultId = $state<string | null>(null);
	let comparisonBaselineId = $state<string | null>(null);
	let comparisonHelpOpen = $state(false);
	let resultsComplete = $state(false);
	const defaultCaseFilters: CaseFilters = { modelId: "all", tag: "all", status: "all", minScore: null };
	let caseFilters = $state<CaseFilters>({ ...defaultCaseFilters });
	let casePage = $state(0);
	let selectingTier = $state<Recommendation["tier"] | null>(null);
	let canonicalLinkBusy = $state(false);
	let canonicalLinkError = $state<string | null>(null);
	let rerunBusy = $state(false);
	let rerunError = $state<string | null>(null);

	const rerunDefinitionId = $derived(benchmark?.definitionId ?? "");
	const canRerun = $derived(
		Boolean(rerunDefinitionId) && parentDefinition?.status !== "archived",
	);

	const tierLabels: Record<Recommendation["tier"], string> = {
		performance: "Highest score in this run",
		budget: "Lowest cost",
		balanced: "Best value",
	};
	const metricLabels = new Map<string, string>(BENCHMARK_METRIC_DEFINITIONS.map(({ id, label }) => [id, label]));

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
	const selectedModelId = $derived(benchmark?.approvedModel?.modelId ??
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

	const lowScoreFindings = $derived(
		results
			.flatMap((result) =>
				Object.entries(result.scores)
					.filter(([metric, value]) => effectiveScore(metric, value) < 0.65)
					.map(([metric, value]) => ({ result, metric, value })),
			)
			.slice(0, 8),
	);

	const availableTags = $derived(
		[...new Set(results.flatMap((result) => resultTags(result)))].sort(),
	);
	const resultStatuses = $derived(
		[...new Set(results.map((result) => resultStatus(result)))].sort(),
	);
	const filteredCases = $derived(filterResults(results, caseFilters));
	const recordGroups = $derived(groupResultsBySample(filteredCases));
	const casePageSize = 20;
	const totalCasePages = $derived(Math.max(1, Math.ceil(recordGroups.length / casePageSize)));
	const visibleCases = $derived(paginate(recordGroups, Math.min(casePage, totalCasePages - 1), casePageSize));

	const exampleRun = $derived(benchmark?.runTrigger === "example_copy"
		|| (results.length > 0 && results.every((result) => result.caseId === `example-${result.sampleIndex}` && result.caseKind === "legacy")));
	const productionBaselineId = $derived(benchmark?.approvedModel?.modelId ?? "");
	const baselineModelId = $derived(comparisonBaselineId ?? (
		sortedModelResults.some((model) => model.modelId === productionBaselineId) ? productionBaselineId : ""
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

	function comparisonMetricLabel(metric: string): string {
		if (metric.startsWith("field:")) return `Field: ${metric.slice("field:".length)}`;
		if (metric === "routing_valid_output") return "Invalid output";
		if (metric === "accuracy") return "Accuracy";
		if (metric === "formatCompliance") return "Format compliance";
		return metricLabels.get(metric) ?? metric.replace(/_/g, " ");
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
	const modelRollups = $derived.by((): Record<string, { totalCost: number; avgLatency: number }> => {
		const accum = new Map<string, { totalCost: number; totalLatency: number; count: number }>();
		for (const result of results) {
			const cur = accum.get(result.modelId) ?? {
				totalCost: 0,
				totalLatency: 0,
				count: 0,
			};
			cur.totalCost += result.metadata.cost;
			cur.totalLatency += result.metadata.latencyMs;
			cur.count += 1;
			accum.set(result.modelId, cur);
		}
		const rollups: Record<string, { totalCost: number; avgLatency: number }> = {};
		for (const [modelId, { totalCost, totalLatency, count }] of accum) {
			rollups[modelId] = {
				totalCost,
				avgLatency: count > 0 ? Math.round(totalLatency / count) : 0,
			};
		}
		return rollups;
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

			benchmark = (await evalRes.json()) as Benchmark;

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

	function effectiveScore(metric: string, value: number): number {
		return metric === "hallucinationRate" ? 1 - value : value;
	}

	function formatScore(value: number): string {
		return `${(value * 100).toFixed(1)}%`;
	}

	function scoreClass(value: number, metric: string): string {
		const effective = effectiveScore(metric, value);
		if (effective >= 0.8) return "text-green-600 dark:text-green-400";
		if (effective >= 0.65) return "text-yellow-600 dark:text-yellow-400";
		return "text-red-600 dark:text-red-400";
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

	function rollupFor(modelId: string): { totalCost: number; avgLatency: number } {
		return modelRollups[modelId] ?? { totalCost: 0, avgLatency: 0 };
	}

	function updateCaseFilters(update: Partial<CaseFilters>) {
		caseFilters = { ...caseFilters, ...update };
		casePage = 0;
		inspectedResultId = null;
	}

	async function viewRecord(result: BenchmarkResult) {
		updateCaseFilters(defaultCaseFilters);
		const index = groupResultsBySample(results).findIndex((group) => group.sampleIndex === result.sampleIndex);
		casePage = Math.floor(Math.max(0, index) / casePageSize);
		expandedSample = result.sampleIndex;
		inspectedResultId = result._id;
		activeTab = "records";
		await tick();
		document.getElementById(`benchmark-result-${result._id}`)?.focus();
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
					selectionError(data, "Failed to submit decision for approval"),
				);
			}
			// Submitting proposes the model; it is promoted only after approval.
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

	<div class="mb-5 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 sm:flex sm:flex-wrap">
		<button
			class="btn btn--ghost btn--icon {embedded ? '-ml-1.5' : ''}"
			onclick={onback}
			aria-label={embedded ? "Back to benchmark" : "Back to benchmarks"}
		>
			<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
			</svg>
		</button>
		<div class="min-w-0 flex-1">
			<h1 class="wrap-anywhere text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
				{benchmark?.name ?? (embedded ? "Run results" : "Benchmark Results")}
			</h1>
			{#if benchmark}
				<p class="text-sm text-slate-500 dark:text-slate-400 {embedded ? 'mt-0.5' : 'mt-1'}">
					{scenarioLabel(benchmark.scenarioId, "No scenario")} · Dataset v{benchmark.datasetVersion}
				</p>
			{/if}
		</div>
		{#if benchmark && !loading && !error && headerActions}
			<div class="col-start-2">{@render headerActions()}</div>
		{/if}
	</div>

	{#if benchmark && projectId && !loading}
		<BenchmarkSteps {benchmark} />
	{/if}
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
		<div class="card p-12 text-center">
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white mb-2 capitalize">
				Benchmark {benchmark.status}
			</h2>
			{#if benchmark.status === "failed"}
				{@const failureMessage = benchmark.errorMessage?.trim() || BENCHMARK_INTERNAL_FAILURE_MESSAGE}
				<p class="text-sm text-danger">{failureMessage}</p>
				{#if isInsufficientCreditsFailure(failureMessage)}
					<a href="/app/settings/billing" class="mt-3 inline-block text-sm font-medium text-primary hover:underline">
						Add credits
					</a>
				{/if}
				{#if canRerun}
					<div class="mt-4">
						<button aria-busy={rerunBusy}
							type="button"
							class="btn btn--primary text-sm"
							disabled={rerunBusy}
							onclick={rerunBenchmark}
						>
							{rerunBusy ? "Starting…" : "Run again"}
						</button>
						{#if rerunError}
							<p class="mt-2 text-sm text-danger">{rerunError}</p>
						{/if}
					</div>
				{/if}
			{:else}
				<p class="text-sm text-slate-500 dark:text-slate-400">
					Results will appear after the run completes. This page refreshes automatically.
				</p>
			{/if}
			{#if runProgressPct != null}
				<div class="mt-6 max-w-xs mx-auto">
					<div class="h-2 rounded-full bg-slate-200 dark:bg-gray-700 overflow-hidden">
						<div class="h-full bg-primary transition-all" style="width: {runProgressPct}%"></div>
					</div>
					<p class="text-xs text-slate-500 mt-2">{runProgressPct}% complete</p>
				</div>
			{/if}
		</div>
	{:else if benchmark}
		{#if exampleRun}
			<p class="card mb-6 p-4 text-sm">Saved example results. Cost and latency are unavailable for this copy.</p>
		{/if}
		<div class="mb-4 flex border-b border-slate-200 dark:border-gray-700">
			{#each [{ id: "overview", label: "Overview" }, { id: "errors", label: "Errors" }, { id: "records", label: "Records" }] as tab (tab.id)}
				<button
					class="px-4 py-2.5 text-sm font-medium border-b-2 -mb-px {activeTab === tab.id ? 'border-primary text-primary' : 'border-transparent text-slate-500'}"
					onclick={() => (activeTab = tab.id as typeof activeTab)}
				>
					{tab.label}
				</button>
			{/each}
		</div>

		{#if activeTab === "overview"}
			<div class="space-y-6">
				{#if visibleProposal}
					<RecommendationApprovalPanel
						{orgId}
						{benchmarkId}
						proposal={visibleProposal.proposal}
						modelName={visibleProposal.modelName}
						tierLabel={approvedModelTierLabel(visibleProposal.proposal.tier)}
						onreviewed={(result) => {
							if (result.benchmark) {
								benchmark = result.benchmark as Benchmark;
								projectHasSavedModel = Boolean(benchmark.approvedModel);
								projectDriftWatch = benchmark.driftWatch;
							}
						}}
					/>
				{/if}

				{#if recommendationsByModel.size > 0}
					<section class="space-y-3" aria-labelledby="benchmark-recommendations-heading">
						<div>
							<h2 id="benchmark-recommendations-heading" class="text-base font-semibold">Model recommendations</h2>
							<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
								{linkedProjectId ? "Select a model to submit it for approval. Once approved it becomes your monitoring baseline." : "Select a model to record your decision."}
							</p>
						</div>
						<div class="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
							{#each recommendationsByModel as [modelId, tiers] (modelId)}
								{@const savedTier = benchmark.approvedModel?.tier ?? benchmark.recommendations?.selectedTier}
								{@const rec = tiers.find((item) => modelId === selectedModelId && item.tier === savedTier)
									?? tiers.find((item) => item.tier === "balanced") ?? tiers[0]}
								{@const monthly = rec.projectedMonthlyCostUsd ?? rec.projectedMonthlyCost}
								<div class="card flex min-w-0 flex-col p-4">
									<div class="flex flex-wrap gap-1.5">
										{#each tiers as { tier } (tier)}
											<span class="badge {tier === 'performance' ? 'badge--info' : tier === 'budget' ? 'badge--success' : 'badge--neutral'}">{tierLabels[tier]}</span>
										{/each}
										{#if linkedProjectId && pendingProposal?.modelId === modelId}
											<span class="badge badge--warning">Awaiting approval</span>
										{:else if modelId === selectedModelId && (!linkedProjectId || benchmark.approvedModel?.modelId === modelId)}
											<span class="badge badge--info">{linkedProjectId ? "Monitoring baseline" : "Selected"}</span>
										{/if}
									</div>
									<h3 class="mt-2 wrap-anywhere text-base font-semibold">{rec.modelName}</h3>
									<dl class="my-3 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-sm tabular-nums">
										{#if !exampleRun && rec.observedTestRunCostUsd != null}
											<dt class="text-slate-600 dark:text-slate-400">Run cost</dt><dd class="text-right">${rec.observedTestRunCostUsd.toFixed(6)}</dd>
										{/if}
										{#if !exampleRun && modelRollups[modelId]}
											<dt class="text-slate-600 dark:text-slate-400">Mean latency</dt><dd class="text-right">{modelRollups[modelId].avgLatency} ms</dd>
										{/if}
										{#if monthly != null}
											<dt class="text-slate-600 dark:text-slate-400">Projected monthly</dt><dd class="text-right">${monthly.toFixed(2)}</dd>
										{/if}
										{#if rec.projectedCostPerRequestUsd != null}
											<dt class="text-slate-600 dark:text-slate-400">Projected per request</dt><dd class="text-right">${rec.projectedCostPerRequestUsd.toFixed(6)}</dd>
										{/if}
										{#if rec.projectedAnnualCostUsd != null}
											<dt class="text-slate-600 dark:text-slate-400">Projected annual</dt><dd class="text-right">${rec.projectedAnnualCostUsd.toFixed(2)}</dd>
										{/if}
									</dl>
									<button
										type="button"
										class="btn btn--secondary mt-auto self-start"
										aria-label={`${modelId === selectedModelId ? "Update reason for" : "Select this model:"} ${rec.modelName}`}
										onclick={() => (selectingTier = rec.tier)}
									>
										{modelId === selectedModelId ? "Update reason" : "Select this model"}
									</button>
								</div>
							{/each}
						</div>
						{#if missingProjections && !exampleRun}
							{#if projectId && planningEnabled}
								<a class="inline-block text-sm font-medium text-brand-700 underline dark:text-brand-300" href={`${FIND_ROUTES.projectSettings(projectId)}#workload-planning`}>
									Set up workload to estimate production costs
								</a>
							{:else}
								<p class="text-sm text-slate-600 dark:text-slate-400">Production cost estimates require workload planning.</p>
							{/if}
						{/if}
					</section>
				{/if}

				<div class="card overflow-hidden">
					<div class="card-header">
						<div class="flex flex-wrap items-center justify-between gap-3">
							<div>
								<div class="flex items-center gap-2">
									<h2 class="text-base font-semibold text-slate-900 dark:text-white">Model Comparison</h2>
									<button
										type="button"
										class="inline-flex h-6 w-6 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:text-slate-400 dark:hover:bg-gray-800 dark:hover:text-slate-200"
										aria-label="Help for Model Comparison"
										aria-expanded={comparisonHelpOpen}
										aria-controls="model-comparison-help"
										onclick={() => (comparisonHelpOpen = !comparisonHelpOpen)}
									>
										<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
											<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
										</svg>
									</button>
								</div>
								{#if uniqueInputCount > 0}
									<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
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
							<label class="w-full text-sm text-slate-600 sm:w-auto dark:text-slate-300">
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
						<div
							id="model-comparison-help"
							hidden={!comparisonHelpOpen}
							class="mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700 dark:border-gray-700 dark:bg-gray-900 dark:text-slate-300"
						>
							<h3 class="font-semibold text-slate-900 dark:text-white">How to read this comparison</h3>
							<p>Each row summarizes one model’s results on the dataset used for this run.</p>
							<ul class="list-disc space-y-2 pl-5">
								{#if routingRun}
									<li>
										<strong>Routing results.</strong> Correct queue and Both checks passed are counts out of all ticket attempts.
										Both checks passed means the model got the topic and queue right. Invalid output counts responses the
										evaluator couldn’t use. Failed calls count attempts that produced no scored response.
									</li>
								{:else}
									<li>
										<strong>Rank and scores.</strong> Rank orders models by the run’s quality scoring rules.
										Each metric column shows that model’s average score.
										{#if comparisonMetrics.includes("accuracy")}
											Accuracy measures how closely answers match what’s expected.
										{/if}
										{#if comparisonMetrics.includes("formatCompliance")}
											Format compliance measures how well responses follow the required format.
										{/if}
									</li>
									<li>
										<strong>Score uncertainty.</strong> The ± value beside the first metric shows its approximate 95% margin
										of error. The sample size is shown as <em>n</em>. A wide margin or small sample makes small score differences harder to interpret.
									</li>
								{/if}
								<li>
									<strong>Compare against.</strong> Choose a model to see how the others compare. A result of +2 pp means the model
									performed 2 percentage points better on that metric. This choice only affects the differences shown here.
								</li>
								<li><strong>Run cost and mean latency.</strong> Run cost is the total for the model in this run. Mean latency is the average response time.</li>
							</ul>
							{#if recommendations.length > 0}
								<p>
									<strong>Model recommendations.</strong> Highest score in this run uses the run’s quality scores. Lowest cost
									uses total run cost. Best value favors the most quality per dollar.
									{#if linkedProjectId}Selecting a model saves it as your monitoring baseline.{/if}
								</p>
							{/if}
							<p>Open <strong>Records</strong> to inspect individual inputs, outputs, and scores. Open <strong>Errors</strong> to see low-scoring records.</p>
						</div>
						{#if routingRun}
							<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">Routing counts include each ticket attempt. Failed calls are shown separately from invalid output.</p>
						{/if}
						{#if pendingModelIds.length > 0}
							<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
								Scores are from models that completed a run on this dataset.
							</p>
						{/if}
					</div>
					<p class="px-4 pt-2 text-xs text-slate-600 sm:hidden dark:text-slate-400">Scroll the table to see more metrics.</p>
					<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users need to scroll the table.) -->
					<div class="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600" role="region" aria-label="Model comparison scores" tabindex="0">
						<table class="benchmark-comparison">
							<thead>
								<tr>
									<th scope="col" class="benchmark-comparison-model text-left">Model</th>
									{#if !routingRun}<th scope="col" class="text-right">Rank</th>{/if}
									{#each comparisonMetrics as metric (metric)}
										<th scope="col" class="text-right">{comparisonMetricLabel(metric)}{#if !routingRun && metric === primaryMetric}<span class="block text-xs font-normal">95% CI</span>{/if}</th>
									{/each}
									{#if routingRun}
										<th scope="col" class="text-right">Failed calls</th>
									{/if}
									<th scope="col" class="text-right">Run cost</th>
									<th scope="col" class="text-right">Mean latency</th>
								</tr>
							</thead>
							<tbody>
								{#each comparisonRows as result (result.modelId)}
									{@const rollup = rollupFor(result.modelId)}
									{@const primaryStats = primaryStatsByModel.get(result.modelId)}
									{@const routing = routingCounts.get(result.modelId)}
									<tr>
										<th scope="row" class="benchmark-comparison-model text-left font-normal">
											<p class="font-medium text-slate-900 dark:text-white">{modelName(result.modelId)}</p>
											<p class="card-meta mt-0.5 wrap-anywhere">{modelDetail(result.modelId)}</p>
											{#if result.modelId === baselineModelId}
												<span class="badge badge--info mt-1">Comparison baseline</span>
											{/if}
										</th>
										{#if !routingRun}<td class="text-right">{result.selfJudged || result.rank === 0 ? "Self-judged" : `#${result.rank}`}</td>{/if}
										{#each comparisonMetrics as metric (metric)}
											{@const delta = comparisonDelta(result.modelId, metric)}
											<td class="text-right font-mono {scoreClass(result.scores[metric] ?? 0, metric)}">
												{#if routingRun && metric === "routing_valid_output"}
													{resultsComplete ? routing?.invalid ?? 0 : "—"}
												{:else if routingRun && (metric === "routing_ticket_pass" || metric === "routing_queue_match")}
													{resultsComplete ? `${(metric === "routing_ticket_pass" ? routing?.pass : routing?.queue) ?? 0} / ${plannedRoutingCalls ?? routing?.scored ?? 0}` : "—"}
												{:else}
															{result.scores[metric] === undefined ? "—" : formatScore(result.scores[metric])}
												{/if}
												{#if delta != null}
													<span class={delta < 0 ? "ml-1 text-red-700 dark:text-red-400" : "ml-1 text-green-700 dark:text-green-400"}>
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
										<td class="text-right">{exampleRun || !modelRollups[result.modelId] ? "—" : `$${rollup.totalCost.toFixed(4)}`}</td>
										<td class="text-right">{exampleRun || !modelRollups[result.modelId] ? "—" : `${rollup.avgLatency}ms`}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</div>

				<FieldAccuracyGrid
					models={sortedModelResults.map((row) => ({ modelId: row.modelId, name: modelName(row.modelId), scores: row.scores ?? {} }))}
				/>

				{#if pendingModelIds.length > 0}
					<div class="card overflow-hidden">
						<div class="card-header">
							<h2 class="text-sm font-semibold text-slate-900 dark:text-white">
								Not evaluated
							</h2>
							<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
								These models were added to the benchmark and have not been run against the
								dataset. A completed run is required before they receive scores or can be
								selected for this benchmark.
							</p>
						</div>
						<ul class="divide-y divide-slate-100 dark:divide-gray-800">
							{#each pendingModelIds as modelId (modelId)}
								<li class="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
									<div class="min-w-0">
										<p class="font-medium text-slate-900 dark:text-white">
											{modelName(modelId)}
										</p>
										<p class="text-xs text-slate-500 dark:text-slate-400">
											{modelDetail(modelId)}
										</p>
										<p class="text-xs text-slate-500 dark:text-slate-400">
											{providerName(modelId)}
										</p>
									</div>
									<span class="badge badge--warning">No dataset run</span>
								</li>
							{/each}
						</ul>
						{#if projectId && benchmark.definitionId}
							<div class="border-t border-slate-200 px-6 py-4 dark:border-gray-700">
								<a
									class="btn btn--secondary text-sm inline-flex"
									href={FIND_ROUTES.projectBenchmarkDetail(
										projectId,
										benchmark.definitionId,
									)}
								>
									Re-run benchmark
								</a>
							</div>
						{/if}
					</div>
				{/if}

				{#if collectionModelIds.length > 0}
					{@const chosenModelId = collectionModelIds.includes(collectionModelId)
						? collectionModelId
						: collectionModelIds[0]}
					<form
						class="card flex flex-wrap items-center gap-2 p-4"
						onsubmit={(event) => {
							event.preventDefault();
							void addModelToCollection();
						}}
					>
						<p class="text-sm text-slate-600 dark:text-slate-300">
							Add to a collection
						</p>
						<label class="sr-only" for="collection-model">Model</label>
						<select
							id="collection-model"
							class="max-w-64 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-900"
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
						{#if activeTeamId}
							<label class="sr-only" for="eval-collection">Collection</label>
							<select
								id="eval-collection"
								bind:value={collectionId}
								class="max-w-56 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-900"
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
							<label class="sr-only" for="eval-new-collection-name">New collection</label>
							<input
								id="eval-new-collection-name"
								bind:value={newCollectionName}
								placeholder="New collection"
								class="w-40 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-900"
								oninput={() => {
									collectionNote = null;
									collectionError = null;
								}}
							/>
							<button aria-busy={collectionBusy}
								type="submit"
								class="btn text-sm"
								disabled={collectionBusy || (!collectionId && !newCollectionName.trim())}
							>
								{collectionBusy ? "Adding…" : "Add"}
							</button>
						{:else}
							<p class="text-sm text-slate-500 dark:text-slate-400">
								Select a team in the header to add models to a collection.
							</p>
						{/if}
						{#if collectionNote}
							<p class="text-xs text-slate-500 dark:text-slate-400">{collectionNote}</p>
						{/if}
						{#if collectionError}
							<p class="text-sm text-danger">{collectionError}</p>
						{/if}
					</form>
				{/if}

				{#if linkedProjectId && benchmark.approvedModel && benchmark.datasetId && benchmark.datasetVersion && !benchmark.canonicalDataset}
					<div class="card p-4">
						<p class="text-sm font-medium text-slate-900 dark:text-white mb-1">
							Reuse this run’s dataset for drift re-benchmark
						</p>
						<p class="text-sm text-slate-600 dark:text-slate-400 mb-3">
							This run used dataset version {benchmark.datasetVersion}. Link that version as the
							canonical dataset so drift re-benchmark can use it automatically.
						</p>
						<button aria-busy={canonicalLinkBusy}
							type="button"
							class="btn btn--secondary text-sm"
							disabled={canonicalLinkBusy}
							onclick={linkRunDataset}
						>
							{canonicalLinkBusy ? "Linking…" : "Link run dataset"}
						</button>
						{#if canonicalLinkError}
							<p role="alert" class="mt-2 text-sm text-red-600 dark:text-red-400">{canonicalLinkError}</p>
						{/if}
					</div>
				{/if}
				<DriftWatchPanel
					{orgId}
					{benchmarkId}
					{projectId}
					hasSavedModel={projectHasSavedModel}
					driftWatch={projectDriftWatch}
					emptyMessage={pendingProposal
						? "You can watch this model for changes once it is approved."
						: "Pick a model above and get it approved. Then you can watch it for changes."}
					savedModel={driftSavedModel}
					onupdated={(watch) => {
						projectDriftWatch = watch;
						projectHasSavedModel = true;
					}}
				/>
				{#if benchmark.recommendation || benchmark.approvedModel}
					<BenchmarkDecisionRecord
						{orgId}
						{benchmarkId}
						showComments={!visibleProposal}
						version={`${benchmark.recommendation?.status ?? ""}:${benchmark.recommendation?.reviewedAt ?? ""}:${benchmark.approvedModel?.acceptedAt ?? ""}`}
					/>
				{/if}
			</div>
		{:else if activeTab === "errors"}
			<section class="card" aria-labelledby="benchmark-errors-heading">
				<div class="card-header">
					<h2 id="benchmark-errors-heading" class="text-base font-semibold">Low-scoring results</h2>
					{#if lowScoreFindings.length > 0}
						<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">Open a record to review the output and evaluator evidence.</p>
					{/if}
				</div>
				<div class="card-body space-y-2">
					{#each lowScoreFindings as finding (`${finding.result._id}-${finding.metric}`)}
						<div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 dark:border-gray-700">
							<div class="min-w-0">
								<p class="text-sm font-medium wrap-anywhere">{inputPreview(finding.result.input)}</p>
								<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
									{modelName(finding.result.modelId)} · {comparisonMetricLabel(finding.metric)}
									<span class="font-medium text-red-700 dark:text-red-400">{formatScore(finding.value)}</span>
								</p>
							</div>
							<button type="button" class="btn btn--secondary text-sm" onclick={() => viewRecord(finding.result)}>
								View record
							</button>
						</div>
					{:else}
						<p class="text-sm text-slate-600 dark:text-slate-400">No low-scoring records in the loaded results.</p>
					{/each}
				</div>
			</section>
		{:else if activeTab === "records"}
			<div class="space-y-3">
				<div class="card p-4">
					<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
						<label class="text-xs text-slate-600 dark:text-slate-300">Model
							<select class="form-input mt-1 w-full text-sm" value={caseFilters.modelId} onchange={(event) => updateCaseFilters({ modelId: event.currentTarget.value })}>
								<option value="all">All models</option>
								{#each sortedModelResults as model (model.modelId)}
									<option value={model.modelId}>{modelName(model.modelId)}</option>
								{/each}
							</select>
						</label>
						<label class="text-xs text-slate-600 dark:text-slate-300">Tag
							<select class="form-input mt-1 w-full text-sm" value={caseFilters.tag} onchange={(event) => updateCaseFilters({ tag: event.currentTarget.value })}>
								<option value="all">All tags</option>
								{#each availableTags as tag (tag)}<option value={tag}>{tag}</option>{/each}
							</select>
						</label>
						<label class="text-xs text-slate-600 dark:text-slate-300">Status
							<select class="form-input mt-1 w-full text-sm" value={caseFilters.status} onchange={(event) => updateCaseFilters({ status: event.currentTarget.value })}>
								<option value="all">All statuses</option>
								{#each resultStatuses as status (status)}<option value={status}>{status}</option>{/each}
							</select>
						</label>
						<label class="text-xs text-slate-600 dark:text-slate-300">Minimum average score
							<input class="form-input mt-1 w-full text-sm" type="number" min="0" max="1" step="0.05" value={caseFilters.minScore ?? ""} oninput={(event) => updateCaseFilters({ minScore: event.currentTarget.value === "" ? null : Number(event.currentTarget.value) })} />
						</label>
					</div>
					<p class="mt-3 text-sm text-slate-600 dark:text-slate-400">
						{recordGroups.length} matching {recordGroups.length === 1 ? "example" : "examples"} ·
						{filteredCases.length} model {filteredCases.length === 1 ? "execution" : "executions"}
					</p>
				</div>
				{#if visibleCases.length > 0}
					<ul class="card divide-y divide-(--card-border)" aria-label="Benchmark records">
						{#each visibleCases as { sampleIndex, executions } (sampleIndex)}
							{@const sample = executions[0]}
							{@const expanded = expandedSample === sampleIndex}
							<li>
								<button
									type="button"
									class="card-body benchmark-record-toggle"
									aria-expanded={expanded}
									onclick={() => {
										expandedSample = expanded ? null : sampleIndex;
										inspectedResultId = null;
									}}
								>
									<div class="min-w-0">
										<p class="card-meta font-medium">Example {sampleIndex + 1} · {executions.length} {executions.length === 1 ? "execution" : "executions"}</p>
										<p class="mt-1 line-clamp-2 wrap-anywhere">{inputPreview(sample.input)}</p>
									</div>
									<span class="font-semibold text-brand-700 dark:text-brand-300">{expanded ? "Hide" : "Show"}</span>
								</button>
								{#if expanded}
									<div class="border-t border-(--card-border) p-4">
										<BenchmarkCaseDetail
											input={sample.input}
											expectedOutput={sample.expectedOutput}
											routing={routingRun}
											inspectedOutputId={inspectedResultId ? `benchmark-result-${inspectedResultId}` : null}
											outputs={executions.map((item) => ({
												id: `benchmark-result-${item._id}`,
												label: `${modelName(item.modelId)} · Attempt ${item.runIndex + 1}`,
												output: item.actualOutput,
												scores: routingRun ? item.scores : undefined,
											}))}
										>
											{#snippet executionDetails(index)}
												{@const item = executions[index]}
												{@const kind = taskKindFor(item)}
												{@const evidence = item.evaluatorEvidence ?? item.metadata.evaluatorEvidence}
												{@const checklist = criteriaChecklist(evidence)}
												<div class="mt-3 space-y-3 border-t border-(--card-border) pt-3">
													<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
														<span class="badge badge--neutral capitalize">{resultStatus(item)}</span>
														{#each Object.entries(item.scores) as [metric, score] (metric)}
															{#if !routingRun || !Object.hasOwn(TICKET_ROUTING_METRICS, metric)}
																			<span>{comparisonMetricLabel(metric)} <strong class={scoreClass(score, metric)}>{formatScore(score)}</strong></span>
															{/if}
														{/each}
													</div>
													{#if !exampleRun}
														<ResponseUsage latencyMs={item.metadata.latencyMs} usage={usageFromStoredMetrics(item.metadata)} estimatedCostUsd={item.metadata.cost} />
													{/if}
													{#if kind === "rag" || kind === "agent"}
														<details>
															<summary class="text-sm font-medium">{kind === "rag" ? "Retrieved context and citations" : "Agent trajectory"}</summary>
															<pre class="mt-2 max-h-72 overflow-auto rounded bg-slate-50 p-2 text-xs dark:bg-gray-800/50">{JSON.stringify(kind === "rag" ? { contexts: item.metadata.contexts, citations: item.metadata.citations } : item.metadata.trajectory ?? item.metadata.steps ?? [], null, 2)}</pre>
														</details>
													{/if}
													{#if checklist?.scored}
														<section aria-label="Criteria met" class="space-y-1">
															<p class="text-sm font-medium">Meets {checklist.met} of {checklist.total} criteria</p>
															<ul class="space-y-1">
																{#each checklist.verdicts as verdict, index (index)}
																	<li class="flex items-start gap-2 text-sm">
																		<span aria-hidden="true" class={verdict.met ? "text-emerald-700 dark:text-emerald-300" : "text-danger"}>{verdict.met ? "✓" : "✗"}</span>
																		<span>
																			<span class="sr-only">{verdict.met ? "Met:" : "Not met:"}</span>
																			{verdict.criterion}
																			{#if verdict.reason}<span class="block text-xs text-slate-500 dark:text-slate-400">{verdict.reason}</span>{/if}
																		</span>
																	</li>
																{/each}
															</ul>
														</section>
													{:else if checklist}
														<p class="text-sm text-slate-500 dark:text-slate-400">Criteria not checked: {checklist.reason}.</p>
													{/if}
													{#if evidence}
														<details>
															<summary class="text-sm font-medium">Evaluator evidence</summary>
															<pre class="mt-2 max-h-72 overflow-auto rounded bg-slate-50 p-2 text-xs dark:bg-gray-800/50">{JSON.stringify(evidence, null, 2)}</pre>
														</details>
													{/if}
												</div>
											{/snippet}
										</BenchmarkCaseDetail>
									</div>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
				{#if filteredCases.length === 0}<div class="card p-8 text-center text-sm text-slate-500">No executions match these filters.</div>{/if}
				{#if totalCasePages > 1}
					<div class="flex items-center justify-between text-sm"><button class="btn btn--secondary" disabled={casePage === 0} onclick={() => (casePage -= 1)}>Previous</button><span>Page {Math.min(casePage + 1, totalCasePages)} of {totalCasePages}</span><button class="btn btn--secondary" disabled={casePage >= totalCasePages - 1} onclick={() => (casePage += 1)}>Next</button></div>
				{/if}
			</div>
		{/if}
	{/if}
</div>

{#if selection}
	<RecordDecisionModal
		modelName={selection.modelName}
		{linkedProjectId}
		onclose={() => (selectingTier = null)}
		onconfirm={(reason) => selectRecommendation(selection.tier, reason)}
	/>
{/if}
