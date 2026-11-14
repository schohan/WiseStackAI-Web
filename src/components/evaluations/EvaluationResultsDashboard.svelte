<script lang="ts">
	import FindModelsJourneyBanner from "../find/FindModelsJourneyBanner.svelte";
	import DriftWatchPanel from "../find/DriftWatchPanel.svelte";
	import RecordDecisionModal from "./RecordDecisionModal.svelte";
	import ResponseUsage from "../shared/ResponseUsage.svelte";
	import { usageFromStoredMetrics } from "../../lib/provider-usage";
	import { FIND_ROUTES, datasetsHref } from "../../lib/find";
	import {
		createEvaluationRun,
		fetchEvaluationDefinition,
		listEvaluationRuns,
	} from "../../lib/find/evaluation-api";
	import { unevaluatedModelIds } from "../../lib/find/unevaluated-evaluation-models";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import {
		addModelsToCollection,
		createModelCollection,
		listModelCollections,
		updateModelCollection,
		type ModelCollectionSummary,
	} from "../../lib/registry/model-collection-api";
	import type {
		WorkspaceDriftWatch,
		WorkspaceEvaluation,
		WorkspaceEvaluationRun,
	} from "../../lib/find/types";
	import {
		championTierLabel,
		formatWorkspaceHomeDate,
	} from "../../lib/find/workspace-home";
	import {
		EVALUATION_INTERNAL_FAILURE_MESSAGE,
		isInsufficientCreditsFailure,
	} from "../../lib/features/evaluations/workflows/runs/evaluation-failure-message";
	import {
		progressPercent,
		startEvaluationRunPolling,
	} from "../../lib/evaluation-poll";
	import {
		distinctServedModel,
		runModelDetail,
		runModelTitle,
		type RunModelSnapshot,
	} from "../../lib/modules/platform-models/run-model";
	import {
		filterResults,
		modelMetricStats,
		paginate,
		regressionDelta,
		resultStatus,
		resultTags,
		taskKindFor,
		type CaseFilters,
		type ProductionEvaluationResult,
	} from "./production-evaluation-analysis";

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
		presetName: string;
		generatedAt: string;
		recommendations: Recommendation[];
		selectedTier?: Recommendation["tier"];
		selectedAt?: string;
		overrideReason?: string;
		metadata: { totalModelsConsidered: number; modelsExcluded: number };
	}

	interface Evaluation {
		_id: string;
		name: string;
		description?: string;
		scenarioId?: string;
		presetId?: string;
		acceptedForPresetId?: string;
		triggeredByDriftAlertId?: string;
		datasetId: string;
		datasetVersion: number;
		definitionId?: string;
		modelIds: string[];
		modelSnapshots?: Array<RunModelSnapshot & { modelId: string }>;
		shortlistedModelIds?: string[];
		runMode?: "full" | "sample";
		evaluationPreset?: "performance" | "cost" | "balanced";
		config: { metrics: string[]; runsPerSample: number; temperature?: number };
		status: "queued" | "running" | "completed" | "failed" | "cancelled";
		errorMessage?: string;
		progress?: { completed: number; total: number };
		startedAt?: string;
		completedAt?: string;
		summary?: { modelResults: ModelResult[] };
		recommendations?: RecommendationSet;
		championSelection?: {
			modelId: string;
			tier: string;
			acceptedAt: string;
		};
		driftWatch?: WorkspaceDriftWatch;
		createdAt: string;
	}

	interface EvaluationResult extends ProductionEvaluationResult {
		_id: string;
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
		evaluationId: string;
		workspaceId?: string;
		activeTeamId?: string;
		/** When true, omit shell-level chrome (breadcrumb, padding) — parent layout provides it. */
		embedded?: boolean;
		onback: () => void;
	}

	let {
		orgId,
		evaluationId,
		workspaceId = "",
		activeTeamId = "",
		embedded = false,
		onback,
	}: Props = $props();

	let workspaceName = $state<string | undefined>(undefined);
	let workspaceDriftWatch = $state<WorkspaceDriftWatch | undefined>(undefined);
	let workspaceHasSavedModel = $state(false);

	let evaluation = $state<Evaluation | null>(null);
	let results = $state<EvaluationResult[]>([]);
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
	let parentDefinition = $state<WorkspaceEvaluation | null>(null);
	let siblingRuns = $state<WorkspaceEvaluationRun[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let activeTab = $state<"overview" | "errors" | "records">("overview");
	let expandedCaseId = $state<string | null>(null);
	let baselineModelId = $state("");
	let caseFilters = $state<CaseFilters>({ modelId: "all", tag: "all", status: "all", minScore: null });
	let casePage = $state(0);
	let traceByResultId = $state<Record<string, unknown[] | null>>({});
	let loadingTraceId = $state<string | null>(null);
	let traceEndpointAvailable = $state(true);
	let selectingTier = $state<Recommendation["tier"] | null>(null);
	let canonicalLinkHint = $state<{
		datasetId: string;
		datasetVersion: number;
	} | null>(null);
	let rerunBusy = $state(false);
	let rerunError = $state<string | null>(null);

	const rerunDefinitionId = $derived(evaluation?.definitionId ?? "");
	const canRerun = $derived(
		Boolean(rerunDefinitionId) && parentDefinition?.status !== "archived",
	);

	const tierLabels: Record<Recommendation["tier"], string> = {
		performance: "Best Performance",
		budget: "Best Cost Efficiency",
		balanced: "Recommended",
	};

	const evaluatedModelIdSet = $derived.by(() => {
		const ids = new Set<string>();
		for (const result of results) ids.add(result.modelId);
		for (const row of evaluation?.summary?.modelResults ?? []) ids.add(row.modelId);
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
					...(evaluation?.shortlistedModelIds ?? []),
					...(evaluation?.modelIds ?? []),
				];
		return unevaluatedModelIds(assigned, evaluatedModelIdSet);
	});

	const sortedModelResults = $derived(
		evaluation?.summary?.modelResults
			? [...evaluation.summary.modelResults]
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
		(evaluation?.recommendations?.recommendations ?? []).filter(
			(rec) => !pendingModelIds.includes(rec.modelId),
		),
	);

	const bestOverall = $derived(
		recommendations.find((rec) => rec.tier === "performance") ?? null,
	);
	const cheapest = $derived(
		recommendations.find((rec) => rec.tier === "budget") ?? null,
	);
	const balanced = $derived(
		recommendations.find((rec) => rec.tier === "balanced") ?? null,
	);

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
	const casePageSize = 20;
	const totalCasePages = $derived(Math.max(1, Math.ceil(filteredCases.length / casePageSize)));
	const visibleCases = $derived(paginate(filteredCases, Math.min(casePage, totalCasePages - 1), casePageSize));

	$effect(() => {
		if (!baselineModelId && sortedModelResults[0]?.modelId) {
			baselineModelId = sortedModelResults[0].modelId;
		}
	});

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

	async function rerunEvaluation() {
		if (!rerunDefinitionId) return;
		rerunBusy = true;
		rerunError = null;
		try {
			const run = await createEvaluationRun(orgId, rerunDefinitionId, {
				trigger: "manual_rerun",
			});
			const workspace = workspaceId || evaluation?.presetId;
			if (workspace && run._id) {
				window.location.href = FIND_ROUTES.workspaceEvaluationRunResults(
					workspace,
					rerunDefinitionId,
					run._id,
				);
				return;
			}
			window.location.href = `/app/evaluations/${run._id}`;
		} catch (err) {
			rerunError = err instanceof Error ? err.message : "Could not start a new run";
			rerunBusy = false;
		}
	}

	async function fetchDashboard() {
		loading = true;
		error = null;
		try {
			const [evalRes, firstResultsRes, modelsRes] = await Promise.all([
				fetch(`/api/orgs/${orgId}/evaluations/${evaluationId}`),
				fetch(`/api/orgs/${orgId}/evaluations/${evaluationId}/results?limit=500`),
				fetch("/api/models?status=active&limit=200"),
			]);

			if (!evalRes.ok) {
				const data = (await evalRes.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to load evaluation");
			}

			evaluation = (await evalRes.json()) as Evaluation;

			if (firstResultsRes.ok) {
				const firstPage = (await firstResultsRes.json()) as {
					results: EvaluationResult[];
					total?: number;
					limit?: number;
				};
				const pageSize = firstPage.limit ?? 500;
				const pages = [firstPage.results];
				const total = firstPage.total ?? firstPage.results.length;
				for (let skip = firstPage.results.length; skip < total; skip += pageSize) {
					const response = await fetch(
						`/api/orgs/${orgId}/evaluations/${evaluationId}/results?skip=${skip}&limit=${pageSize}`,
					);
					if (!response.ok) break;
					const page = (await response.json()) as { results?: EvaluationResult[] };
					pages.push(page.results ?? []);
					if (!page.results?.length) break;
				}
				results = pages.flat();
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

			const definitionId = evaluation.definitionId;
			if (definitionId) {
				try {
					const [definition, runs] = await Promise.all([
						fetchEvaluationDefinition(orgId, definitionId),
						listEvaluationRuns(orgId, definitionId),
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

	function formatScore(value: number, metric = ""): string {
		const score = metric === "hallucinationRate" ? value : value;
		return `${(score * 100).toFixed(1)}%`;
	}

	function scoreClass(value: number, metric: string): string {
		const effective = effectiveScore(metric, value);
		if (effective >= 0.8) return "text-green-600 dark:text-green-400";
		if (effective >= 0.65) return "text-yellow-600 dark:text-yellow-400";
		return "text-red-600 dark:text-red-400";
	}

	function snapshotFor(modelId: string) {
		return evaluation?.modelSnapshots?.find((item) => item.modelId === modelId);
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
	}

	async function loadTrace(result: EvaluationResult) {
		const resultId = result._id;
		if (!traceEndpointAvailable || traceByResultId[resultId] !== undefined) return;
		loadingTraceId = resultId;
		try {
			const response = await fetch(
				`/api/orgs/${orgId}/evaluations/${evaluationId}/traces?modelId=${encodeURIComponent(result.modelId)}&metadataKey=resultId&metadataValue=${encodeURIComponent(resultId)}`,
			);
			if (response.status === 404 || response.status === 405) {
				traceEndpointAvailable = false;
				traceByResultId = { ...traceByResultId, [resultId]: null };
				return;
			}
			if (!response.ok) throw new Error("Trace unavailable");
			const data = (await response.json()) as { traces?: unknown[]; events?: unknown[]; trace?: unknown[] };
			traceByResultId = { ...traceByResultId, [resultId]: data.traces ?? data.events ?? data.trace ?? [] };
		} catch {
			traceByResultId = { ...traceByResultId, [resultId]: null };
		} finally {
			loadingTraceId = null;
		}
	}

	const linkedPresetId = $derived(evaluation?.presetId ?? workspaceId ?? "");

	$effect(() => {
		if (!workspaceId || embedded) return;
		fetchWorkspace(orgId, workspaceId)
			.then(({ workspace: ws }) => {
				workspaceName = ws.name;
			})
			.catch(() => {
				workspaceName = undefined;
			});
	});

	const driftSavedModel = $derived.by(() => {
		if (!evaluation) return undefined;
		const champion = evaluation.championSelection;
		if (champion) {
			const match = evaluation.recommendations?.recommendations.find(
				(rec) => rec.modelId === champion.modelId,
			);
			const savedOn = formatWorkspaceHomeDate(champion.acceptedAt);
			return {
				tierLabel: championTierLabel(champion.tier),
				modelName: match?.modelName ?? null,
				savedAtLabel: savedOn || null,
			};
		}
		const tier = evaluation.recommendations?.selectedTier;
		if (!tier) return undefined;
		const match = evaluation.recommendations?.recommendations.find((rec) => rec.tier === tier);
		const selectedAt = evaluation.recommendations?.selectedAt;
		const savedOn = selectedAt ? formatWorkspaceHomeDate(selectedAt) : "";
		return {
			tierLabel: championTierLabel(tier),
			modelName: match?.modelName ?? null,
			savedAtLabel: savedOn || null,
		};
	});

	$effect(() => {
		if (!evaluation) return;
		workspaceDriftWatch = evaluation.driftWatch;
		workspaceHasSavedModel = Boolean(evaluation.championSelection);
	});

	async function selectRecommendation(tier: Recommendation["tier"], reason: string) {
		if (linkedPresetId) {
			const res = await fetch(
				`/api/orgs/${orgId}/evaluations/${evaluationId}/accept-champion`,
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
				evaluation?: Evaluation;
				suggestLinkCanonicalDataset?: boolean;
				linkCanonicalDatasetHint?: { datasetId: string; datasetVersion: number };
			};
			if (!res.ok) {
				throw new Error(
					selectionError(data, "Failed to accept validated selection"),
				);
			}
			if (data.evaluation) {
				evaluation = data.evaluation as Evaluation;
			}
			workspaceHasSavedModel = true;
			if (data.evaluation) {
				const ev = data.evaluation as Record<string, unknown>;
				workspaceDriftWatch = ev.driftWatch as typeof workspaceDriftWatch;
			}
			if (data.suggestLinkCanonicalDataset && data.linkCanonicalDatasetHint) {
				canonicalLinkHint = {
					datasetId: data.linkCanonicalDatasetHint.datasetId,
					datasetVersion: data.linkCanonicalDatasetHint.datasetVersion,
				};
			} else {
				canonicalLinkHint = null;
			}
			return;
		}

		const res = await fetch(
			`/api/orgs/${orgId}/evaluations/${evaluationId}/recommendations/select`,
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
		if (evaluation) {
			evaluation = { ...evaluation, recommendations: updated };
		}
		canonicalLinkHint = null;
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
		evaluationId;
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
		evaluation != null && (evaluation.status === "queued" || evaluation.status === "running"),
	);

	$effect(() => {
		if (!shouldPollRun) return;
		const stop = startEvaluationRunPolling(orgId, evaluationId, (updated) => {
			if (!evaluation) return;
			evaluation = {
				...evaluation,
				status: updated.status as Evaluation["status"],
				progress:
					updated.progress &&
					typeof (updated.progress as { completed: number }).completed === "number"
						? {
								completed: (updated.progress as { completed: number }).completed,
								total: (updated.progress as { total: number }).total,
							}
						: evaluation.progress,
				startedAt: updated.startedAt ? String(updated.startedAt) : evaluation.startedAt,
			};
			if (updated.status === "completed" || updated.status === "failed" || updated.status === "cancelled") {
				void fetchDashboard();
			}
		});
		return stop;
	});

	const runProgressPct = $derived(
		evaluation?.progress
			? progressPercent(evaluation.progress as { completed: number; total: number })
			: null,
	);
</script>

<div class={embedded ? undefined : "max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6"}>
	{#if !embedded}
		<FindModelsJourneyBanner workspaceId={workspaceId || undefined} workspaceName={workspaceName} />
	{/if}

	<div class="flex items-center gap-3 mb-6">
		<button
			class="btn btn--ghost p-1.5 {embedded ? '-ml-1.5' : ''}"
			onclick={onback}
			aria-label={embedded ? "Back to evaluation" : "Back to evaluations"}
		>
			<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
			</svg>
		</button>
		<div class="min-w-0">
			<h1 class="text-2xl font-bold text-slate-900 dark:text-white {embedded ? 'truncate' : ''}">
				{evaluation?.name ?? (embedded ? "Run results" : "Evaluation Results")}
			</h1>
			{#if evaluation}
				<p class="text-sm text-slate-500 dark:text-slate-400 {embedded ? 'mt-0.5' : 'mt-1'}">
					{evaluation.scenarioId ?? "Custom scenario"}{embedded ? " · " : " - "}Dataset v{evaluation.datasetVersion}
				</p>
			{/if}
		</div>
	</div>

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
	{:else if evaluation && evaluation.status !== "completed"}
		<div class="card p-12 text-center">
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white mb-2 capitalize">
				Evaluation {evaluation.status}
			</h2>
			{#if evaluation.status === "failed"}
				{@const failureMessage = evaluation.errorMessage?.trim() || EVALUATION_INTERNAL_FAILURE_MESSAGE}
				<p class="text-sm text-danger">{failureMessage}</p>
				{#if isInsufficientCreditsFailure(failureMessage)}
					<a href="/app/settings/billing" class="mt-3 inline-block text-sm font-medium text-primary hover:underline">
						Add credits
					</a>
				{/if}
				{#if canRerun}
					<div class="mt-4">
						<button
							type="button"
							class="btn btn--primary text-sm"
							disabled={rerunBusy}
							onclick={rerunEvaluation}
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
	{:else if evaluation}
		{#if canonicalLinkHint}
			<div
				class="card p-4 mb-6 border-amber-200 dark:border-amber-900/50 bg-amber-50/80 dark:bg-amber-900/20"
			>
				<p class="text-sm font-medium text-slate-900 dark:text-white mb-1">
					Link a canonical validation dataset
				</p>
				<p class="text-sm text-slate-600 dark:text-slate-400 mb-3">
					This workspace does not have a canonical golden dataset yet. Upload or link dataset version
					{canonicalLinkHint.datasetVersion} in your dataset library so drift re-evaluation can use it
					automatically.
				</p>
				<a
					class="btn btn--secondary text-sm inline-flex"
					href={datasetsHref(
						workspaceId
							? FIND_ROUTES.workspaceEvaluationResults(workspaceId, evaluationId)
							: undefined,
					)}
				>
					Manage datasets
				</a>
			</div>
		{/if}
		<div class="grid gap-4 sm:grid-cols-3 mb-6">
			<div class="card p-5">
				<p class="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wide">Best Overall</p>
				<p class="mt-2 text-lg font-semibold text-slate-900 dark:text-white">{bestOverall?.modelName ?? "-"}</p>
			</div>
			<div class="card p-5">
				<p class="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wide">Cheapest</p>
				<p class="mt-2 text-lg font-semibold text-slate-900 dark:text-white">{cheapest?.modelName ?? "-"}</p>
			</div>
			<div class="card p-5">
				<p class="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wide">Balanced</p>
				<p class="mt-2 text-lg font-semibold text-slate-900 dark:text-white">{balanced?.modelName ?? "-"}</p>
			</div>
		</div>

		<div class="flex border-b border-slate-200 dark:border-gray-700 mb-6">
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
				<div class="card overflow-hidden">
					<div class="card-header">
						<div class="flex flex-wrap items-center justify-between gap-3">
							<div>
								<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Model Comparison</h2>
								<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
									Regression deltas compare mean scores to the selected production baseline.
								</p>
							</div>
							<label class="text-xs text-slate-600 dark:text-slate-300">
								Baseline
								<select
									class="form-input ml-2 w-auto text-xs"
									value={baselineModelId}
									onchange={(event) => (baselineModelId = event.currentTarget.value)}
								>
									{#each sortedModelResults as result (result.modelId)}
										<option value={result.modelId}>{modelName(result.modelId)}</option>
									{/each}
								</select>
							</label>
						</div>
						{#if pendingModelIds.length > 0}
							<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
								Scores are from models that completed a run on this dataset.
							</p>
						{/if}
					</div>
					<div class="overflow-x-auto">
						<table class="w-full text-sm">
							<thead>
								<tr class="border-b border-slate-200 dark:border-gray-700">
									<th class="text-left px-4 py-3">Rank</th>
									<th class="text-left px-4 py-3">Model</th>
									{#each evaluation.config.metrics as metric (metric)}
										<th class="text-right px-4 py-3">{metric}</th>
									{/each}
									<th class="text-right px-4 py-3">Variance (95% CI)</th>
									<th class="text-right px-4 py-3">Cost</th>
									<th class="text-right px-4 py-3">Latency</th>
								</tr>
							</thead>
							<tbody>
								{#each sortedModelResults as result (result.modelId)}
									{@const rollup = rollupFor(result.modelId)}
									{@const primaryStats = modelMetricStats(results, result.modelId, evaluation.config.metrics[0] ?? "")}
									<tr class="border-b border-slate-100 dark:border-gray-800">
										<td class="px-4 py-3">{result.selfJudged || result.rank === 0 ? "self-judged" : `#${result.rank}`}</td>
										<td class="px-4 py-3">
											<p class="font-medium text-slate-900 dark:text-white">{modelName(result.modelId)}</p>
											<p class="text-xs text-slate-500 dark:text-slate-400">{modelDetail(result.modelId)}</p>
											<p class="text-xs text-slate-500 dark:text-slate-400">{providerName(result.modelId)}</p>
										</td>
										{#each evaluation.config.metrics as metric (metric)}
											{@const delta = regressionDelta(results, result.modelId, baselineModelId, metric)}
											<td class="px-4 py-3 text-right font-mono {scoreClass(result.scores[metric] ?? 0, metric)}">
												{formatScore(result.scores[metric] ?? 0, metric)}
												{#if delta != null}
													<span class={delta < 0 ? "ml-1 text-red-600" : "ml-1 text-green-600"}>
														({delta >= 0 ? "+" : ""}{(delta * 100).toFixed(1)}pp)
													</span>
												{/if}
											</td>
										{/each}
										<td class="px-4 py-3 text-right text-xs text-slate-500">
											{primaryStats ? `±${(primaryStats.confidence95 * 100).toFixed(1)}pp · n=${primaryStats.count}` : "—"}
										</td>
										<td class="px-4 py-3 text-right">${rollup.totalCost.toFixed(4)}</td>
										<td class="px-4 py-3 text-right">{rollup.avgLatency}ms</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</div>

				{#if pendingModelIds.length > 0}
					<div class="card overflow-hidden">
						<div class="card-header">
							<h2 class="text-sm font-semibold text-slate-900 dark:text-white">
								Not evaluated
							</h2>
							<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
								These models were added to the evaluation and have not been run against the
								dataset. A completed run is required before they receive scores or can be
								selected for this evaluation.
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
						{#if workspaceId && evaluation.definitionId}
							<div class="border-t border-slate-200 px-6 py-4 dark:border-gray-700">
								<a
									class="btn btn--secondary text-sm inline-flex"
									href={FIND_ROUTES.workspaceEvaluationDetail(
										workspaceId,
										evaluation.definitionId,
									)}
								>
									Re-run evaluation
								</a>
							</div>
						{/if}
					</div>
				{/if}

				{#snippet recommendationCards()}
					<div class="grid gap-4 lg:grid-cols-3">
						{#each recommendations as rec (rec.tier)}
							<div class="card p-5">
								<div class="flex items-center justify-between mb-3">
									<span class="badge {rec.tier === 'performance' ? 'badge--info' : rec.tier === 'budget' ? 'badge--success' : 'badge--warning'}">{tierLabels[rec.tier]}</span>
									{#if evaluation.recommendations?.selectedTier === rec.tier}
										<span class="text-xs font-medium text-green-600 dark:text-green-400">Selected</span>
									{/if}
								</div>
								<h3 class="text-base font-semibold text-slate-900 dark:text-white">{rec.modelName}</h3>
								<p class="text-xs text-slate-500 dark:text-slate-400 mb-3">{rec.providerName}</p>
								<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">{rec.rationale}</p>
								<div class="text-sm space-y-1 mb-4">
									<div class="flex justify-between"><span>Observed test run</span><span>{rec.observedTestRunCostUsd == null ? "—" : `$${rec.observedTestRunCostUsd.toFixed(6)}`}</span></div>
									<div class="flex justify-between"><span>Projected monthly</span><span>{rec.projectedMonthlyCostUsd == null ? "Workload required" : `$${rec.projectedMonthlyCostUsd.toFixed(2)}`}</span></div>
									<div class="flex justify-between"><span>Projected / request</span><span>{rec.projectedCostPerRequestUsd == null ? "—" : `$${rec.projectedCostPerRequestUsd.toFixed(6)}`}</span></div>
									<div class="flex justify-between"><span>Projected annual</span><span>{rec.projectedAnnualCostUsd == null ? "—" : `$${rec.projectedAnnualCostUsd.toFixed(2)}`}</span></div>
									<div class="flex justify-between"><span>p50 latency</span><span>{rec.latencyEstimates.p50 ?? "-"}ms</span></div>
								</div>
								<button
									class="btn {linkedPresetId ? 'btn--primary' : 'btn--secondary'} w-full text-sm"
									onclick={() => (selectingTier = rec.tier)}
								>
									{evaluation.recommendations?.selectedTier === rec.tier
										? "Update reason"
										: "Select this model"}
								</button>
							</div>
						{/each}
					</div>
				{/snippet}

				{#if workspaceId}
					<div class="card space-y-4 border-primary/30 bg-primary/5 p-4 dark:bg-primary/10">
						<div>
							<p class="text-sm font-medium text-slate-900 dark:text-white mb-1">
								Select a model for this evaluation
							</p>
							<p class="text-sm text-slate-600 dark:text-slate-400">
								Pick a tier below. That model is what drift monitoring watches, and the choice is
								kept in decision history.
								{#if pendingModelIds.length > 0}
									Only models scored on the dataset can be selected.
								{/if}
							</p>
						</div>
						{#if recommendations.length > 0}
							{@render recommendationCards()}
						{/if}
					</div>
				{:else if recommendations.length > 0}
					{@render recommendationCards()}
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
							<button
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

				<DriftWatchPanel
					{orgId}
					{evaluationId}
					hasSavedModel={workspaceHasSavedModel ||
						Boolean(evaluation.recommendations?.selectedTier)}
					driftWatch={workspaceDriftWatch}
					emptyMessage="Select a model above. That model becomes the baseline for drift alerts."
					savedModel={driftSavedModel}
					onupdated={(watch) => {
						workspaceDriftWatch = watch;
						workspaceHasSavedModel = true;
					}}
				/>
			</div>
		{:else if activeTab === "errors"}
			<div class="grid gap-6 lg:grid-cols-2">
				<div class="card">
					<div class="card-header">
						<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Error Breakdown</h2>
					</div>
					<div class="card-body space-y-3">
						{#if lowScoreFindings.length === 0}
							<p class="text-sm text-slate-500 dark:text-slate-400">No low-score records in the loaded sample.</p>
						{:else}
							{#each lowScoreFindings as finding (`${finding.result._id}-${finding.metric}`)}
								<div class="rounded-lg border border-slate-200 dark:border-gray-700 p-3">
									<p class="text-sm font-medium text-slate-900 dark:text-white">
										{modelName(finding.result.modelId)} - {finding.metric}
									</p>
									<p class="text-xs text-red-600 dark:text-red-400 mt-1">
										Score: {formatScore(finding.value, finding.metric)}
									</p>
									<p class="text-sm text-slate-600 dark:text-slate-400 mt-2 line-clamp-2">{finding.result.input}</p>
								</div>
							{/each}
						{/if}
					</div>
				</div>
				<div class="card">
					<div class="card-header">
						<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Cost vs Accuracy</h2>
					</div>
					<div class="card-body space-y-3">
						{#each sortedModelResults as result (result.modelId)}
							{@const firstMetric = evaluation.config.metrics[0] ?? "accuracy"}
							{@const rollup = rollupFor(result.modelId)}
							<div>
								<div class="flex justify-between text-sm mb-1">
									<span>{modelName(result.modelId)}</span>
									<span>${rollup.totalCost.toFixed(4)} / {formatScore(result.scores[firstMetric] ?? 0, firstMetric)}</span>
								</div>
								<div class="h-2 rounded bg-slate-100 dark:bg-gray-800">
									<div class="h-2 rounded bg-primary" style={`width: ${Math.round(effectiveScore(firstMetric, result.scores[firstMetric] ?? 0) * 100)}%`}></div>
								</div>
							</div>
						{/each}
					</div>
				</div>
			</div>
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
					<p class="mt-3 text-xs text-slate-500">{filteredCases.length} matching executions · optional tags and statuses appear when supplied by the evaluator.</p>
				</div>
				{#each visibleCases as item (item._id)}
					<div class="card">
						<button class="w-full p-4 text-left flex items-center justify-between" onclick={() => (expandedCaseId = expandedCaseId === item._id ? null : item._id)}>
							<div>
								<p class="text-xs font-medium text-slate-500 dark:text-slate-400">Record {item.sampleIndex + 1} · {modelName(item.modelId)} · Run {item.runIndex + 1}</p>
								<p class="text-sm text-slate-900 dark:text-white line-clamp-1">{item.input}</p>
							</div>
							<span class="text-slate-400">{expandedCaseId === item._id ? "Hide" : "Show"}</span>
						</button>
						{#if expandedCaseId === item._id}
							<div class="border-t border-slate-200 dark:border-gray-700 p-4 space-y-4">
								<div class="grid gap-3 lg:grid-cols-2">
									<div>
										<p class="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Input</p>
										<p class="text-sm bg-slate-50 dark:bg-gray-800/50 rounded p-3 whitespace-pre-wrap">{item.input}</p>
									</div>
									<div>
										<p class="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Expected</p>
										<p class="text-sm bg-slate-50 dark:bg-gray-800/50 rounded p-3 whitespace-pre-wrap">{item.expectedOutput}</p>
									</div>
								</div>
								<div class="rounded-lg border border-slate-200 dark:border-gray-700 p-3">
									<div class="flex justify-between gap-3 mb-2 text-xs">
										<span class="font-medium text-slate-700 dark:text-slate-300">{taskKindFor(item)} case · {resultStatus(item)}</span>
										<span class="text-slate-500">{item.metadata.latencyMs}ms - ${item.metadata.cost.toFixed(4)}</span>
									</div>
									<p class="text-sm bg-slate-50 dark:bg-gray-800/50 rounded p-3 whitespace-pre-wrap mb-2">{item.actualOutput}</p>
									<ResponseUsage latencyMs={item.metadata.latencyMs} usage={usageFromStoredMetrics(item.metadata)} estimatedCostUsd={item.metadata.cost} />
									<div class="flex flex-wrap gap-2 mt-2">
										{#each Object.entries(item.scores) as [metric, score] (metric)}
											<span class="text-xs font-mono {scoreClass(score, metric)}">{metric}: {formatScore(score, metric)}</span>
										{/each}
									</div>
								</div>
								{#if taskKindFor(item) === "rag"}
									<div class="rounded-lg bg-slate-50 p-3 text-sm dark:bg-gray-800/50">
										<p class="font-medium">RAG evidence</p>
										<p class="mt-1 text-slate-600 dark:text-slate-300">Contexts and citations are shown when the evaluator provides them.</p>
										<pre class="mt-2 overflow-auto text-xs">{JSON.stringify({ contexts: item.metadata.contexts, citations: item.metadata.citations }, null, 2)}</pre>
									</div>
								{:else if taskKindFor(item) === "structured"}
									<div class="rounded-lg bg-slate-50 p-3 text-sm dark:bg-gray-800/50">
										<p class="font-medium">Structured output comparison</p>
										<div class="mt-2 grid gap-2 lg:grid-cols-2"><pre class="overflow-auto text-xs">Expected: {item.expectedOutput}</pre><pre class="overflow-auto text-xs">Actual: {item.actualOutput}</pre></div>
									</div>
								{:else if taskKindFor(item) === "agent"}
									<div class="rounded-lg bg-slate-50 p-3 text-sm dark:bg-gray-800/50">
										<p class="font-medium">Agent trajectory</p>
										<pre class="mt-2 overflow-auto text-xs">{JSON.stringify(item.metadata.trajectory ?? item.metadata.steps ?? [], null, 2)}</pre>
									</div>
								{/if}
								{#if item.evaluatorEvidence ?? item.metadata.evaluatorEvidence}
									<div class="rounded-lg border border-primary/30 p-3 text-sm">
										<p class="font-medium">Evaluator evidence</p>
										<pre class="mt-2 overflow-auto text-xs">{JSON.stringify(item.evaluatorEvidence ?? item.metadata.evaluatorEvidence, null, 2)}</pre>
									</div>
								{/if}
								{#if traceEndpointAvailable}
									<div>
										<button class="btn btn--secondary text-xs" onclick={() => loadTrace(item)} disabled={loadingTraceId === item._id}>{loadingTraceId === item._id ? "Loading trace…" : "Load trace timeline"}</button>
										{#if traceByResultId[item._id]}
											<ol class="mt-3 space-y-2 border-l border-slate-200 pl-4 text-xs">{#each traceByResultId[item._id] ?? [] as event, index (index)}<li>{JSON.stringify(event)}</li>{/each}</ol>
										{/if}
									</div>
								{/if}
							</div>
						{/if}
					</div>
				{/each}
				{#if filteredCases.length === 0}<div class="card p-8 text-center text-sm text-slate-500">No executions match these filters.</div>{/if}
				{#if filteredCases.length > casePageSize}
					<div class="flex items-center justify-between text-sm"><button class="btn btn--secondary" disabled={casePage === 0} onclick={() => (casePage -= 1)}>Previous</button><span>Page {Math.min(casePage + 1, totalCasePages)} of {totalCasePages}</span><button class="btn btn--secondary" disabled={casePage >= totalCasePages - 1} onclick={() => (casePage += 1)}>Next</button></div>
				{/if}
			</div>
		{/if}
	{/if}
</div>

{#if selectingTier}
	<RecordDecisionModal
		tier={selectingTier}
		tierLabel={tierLabels[selectingTier]}
		{linkedPresetId}
		onclose={() => (selectingTier = null)}
		onconfirm={(reason) => selectRecommendation(selectingTier!, reason)}
	/>
{/if}
