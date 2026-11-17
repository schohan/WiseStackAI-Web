<script lang="ts">
	import FindModelsWorkspaceLayout from "../find/FindModelsWorkspaceLayout.svelte";
	import WorkspaceTabPanel from "../find/WorkspaceTabPanel.svelte";
	import MatchFlowNav from "../shared/MatchFlowNav.svelte";
	import EvaluationModelShortlistEditor from "../find/EvaluationModelShortlistEditor.svelte";
	import GeneratedOutput from "../shared/GeneratedOutput.svelte";
	import ResponseUsage from "../shared/ResponseUsage.svelte";
	import { FIND_ROUTES, type PresetMatchResult } from "../../lib/find";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import { fetchActiveInferenceModelsForSelection } from "../../lib/find/inference-model-selection";
	import type { RegistryModelForMatch } from "../../lib/find/scenario-model-match";
	import {
		addModelMatcherJudgment,
		cancelModelMatcher,
		deleteModelMatcher,
		fetchModelMatcher,
		rerunModelMatcher,
		setModelMatcherArchived,
		fetchModelMatcherEstimateByCount,
		setModelMatcherWinner,
		type ModelMatcherJudgment,
		type ModelMatcherRecord,
		type ModelMatcherSnapshotModel,
	} from "../../lib/model-matcher-api";
	import {
		listMatcherRuns,
		recordedWinner,
		winnerChoiceKey,
		winnerIsOnCurrentRun,
		winnerKeyFrom,
	} from "../../lib/model-matcher-runs";
	import { startModelMatcherPolling } from "../../lib/model-matcher-poll";
	import {
		addModelsToCollection,
		createModelCollection,
		listModelCollections,
		type ModelCollectionSummary,
	} from "../../lib/registry/model-collection-api";
	import type { ScenarioWorkspace } from "../../lib/find";
	import {
		MATCHER_ELO_MIN_VOTES,
		countDecisiveVotes,
		nextUnratedChallenger,
		rankModelsFromJudgments,
		type LeaderboardSource,
	} from "../../lib/features/model-matcher/workflows/matcher/matcher-preference-ranking";

	interface Props {
		orgId: string;
		workspaceId: string;
		trialId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		canRunModelMatcher?: boolean;
	}

	let {
		orgId,
		workspaceId,
		trialId,
		activeTeamId,
		activeTeamName,
		canRunModelMatcher = false,
	}: Props = $props();

	type ViewMode = "compare" | "gallery";
	type FocusPane = "none" | "left" | "right";
	type StarValue = 1 | 2 | 3 | 4 | 5;

	let workspace = $state<ScenarioWorkspace | null>(null);
	let trial = $state<ModelMatcherRecord | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let winnerKey = $state("");
	let allModels = $state<RegistryModelForMatch[]>([]);
	let modelsLoading = $state(false);
	let selectedModelIds = $state<Set<string>>(new Set());
	let extraInferenceByCatalogId = $state<Map<string, string>>(new Map());
	let retainedInferenceIds = $state<string[]>([]);
	let modelsDirty = $state(false);
	type FlowStep = "prompt" | "models" | "results";
	let flowStep = $state<FlowStep>("results");
	let flowNavEl = $state<HTMLElement | null>(null);
	let rerunEstimate = $state<{
		creditsEstimated: number;
		balance: number;
		sufficient: boolean;
	} | null>(null);
	let collections = $state<ModelCollectionSummary[]>([]);
	let collectionId = $state("");
	let newCollectionName = $state("");
	let collectionNote = $state<string | null>(null);
	let collectionBusy = $state(false);
	let winnerBusy = $state(false);
	let busy = $state(false);

	let viewMode = $state<ViewMode>("compare");
	let syncScroll = $state(true);
	let blindMode = $state(false);
	let namesRevealed = $state(true);
	let promptExpanded = $state(false);
	let promptDraft = $state("");
	let promptSynced = $state("");
	let focusPane = $state<FocusPane>("none");
	let leftId = $state("");
	let rightId = $state("");
	let leftStars = $state<StarValue | 0>(0);
	let rightStars = $state<StarValue | 0>(0);
	let leaderboardSource = $state<LeaderboardSource>("human");
	let panesInitialized = $state(false);

	let leftPaneEl = $state<HTMLElement | null>(null);
	let rightPaneEl = $state<HTMLElement | null>(null);
	let syncingScroll = false;
	let copiedSide = $state<"left" | "right" | null>(null);
	let copiedTimer: ReturnType<typeof setTimeout> | undefined;

	const active = $derived(
		trial ? trial.status === "queued" || trial.status === "running" : false,
	);

	const canEditPrompt = $derived(
		Boolean(
			canRunModelMatcher &&
				trial &&
				(trial.status === "failed" ||
					trial.status === "cancelled" ||
					trial.status === "completed"),
		),
	);

	const runModelIds = $derived.by(() => {
		if (!trial) return [];
		if (!modelsDirty && allModels.length === 0) {
			return trial.models.map((model) => model.inferenceId);
		}
		const ids: string[] = [];
		const seen = new Set<string>();
		for (const catalogId of selectedModelIds) {
			const fromCatalog = allModels.find((model) => model._id === catalogId)?.identifier;
			const inferenceId = fromCatalog ?? extraInferenceByCatalogId.get(catalogId);
			if (!inferenceId || seen.has(inferenceId)) continue;
			seen.add(inferenceId);
			ids.push(inferenceId);
		}
		for (const inferenceId of retainedInferenceIds) {
			if (seen.has(inferenceId)) continue;
			seen.add(inferenceId);
			ids.push(inferenceId);
		}
		return ids;
	});

	const modelsChanged = $derived.by(() => {
		if (!trial) return false;
		const current = trial.models.map((model) => model.inferenceId);
		if (current.length !== runModelIds.length) return true;
		return current.some((id, index) => id !== runModelIds[index]);
	});

	const runViews = $derived(trial ? listMatcherRuns(trial) : []);
	const earlierRuns = $derived(runViews.filter((run) => !run.isCurrent));
	const savedWinner = $derived(trial ? recordedWinner(trial) : null);

	const judgments = $derived((trial?.judgments ?? []) as ModelMatcherJudgment[]);

	function successfulFrom(record: ModelMatcherRecord) {
		return record.models.filter((model) => {
			const out = record.outputs.find((o) => o.inferenceId === model.inferenceId);
			return Boolean(out?.text) && !out?.error;
		});
	}

	function syncPanes(record: ModelMatcherRecord) {
		if (panesInitialized || record.status !== "completed") return;
		const ok = successfulFrom(record);
		if (ok.length === 0) return;
		pickInitialPanes(ok);
		panesInitialized = true;
		if (blindMode) namesRevealed = false;
	}

	const successfulModels = $derived(trial ? successfulFrom(trial) : []);

	const rankRows = $derived(
		rankModelsFromJudgments(
			successfulModels.map((m) => ({
				inferenceId: m.inferenceId,
				displayName: m.displayName,
			})),
			judgments,
			leaderboardSource,
		),
	);

	const decisiveVotes = $derived(countDecisiveVotes(judgments, leaderboardSource));
	const hasJudgeVotes = $derived(judgments.some((j) => j.rater === "llm_judge"));
	const hasHumanVotes = $derived(judgments.some((j) => j.rater === "user"));

	const champId = $derived(rankRows[0]?.inferenceId ?? successfulModels[0]?.inferenceId ?? "");

	const pairProgress = $derived.by(() => {
		if (!champId || successfulModels.length < 2) {
			return { rated: 0, total: 0 };
		}
		const total = successfulModels.length - 1;
		let rated = 0;
		for (const model of successfulModels) {
			if (model.inferenceId === champId) continue;
			const paired = judgments.some(
				(j) =>
					j.rater === "user" &&
					((j.leftInferenceId === champId && j.rightInferenceId === model.inferenceId) ||
						(j.rightInferenceId === champId && j.leftInferenceId === model.inferenceId)),
			);
			if (paired) rated += 1;
		}
		return { rated, total };
	});

	const showModelNames = $derived(!blindMode || namesRevealed);

	const leftModel = $derived(successfulModels.find((m) => m.inferenceId === leftId) ?? null);
	const rightModel = $derived(successfulModels.find((m) => m.inferenceId === rightId) ?? null);

	function outputFor(inferenceId: string) {
		return trial?.outputs.find((o) => o.inferenceId === inferenceId);
	}

	function truncatePreview(text: string, maxLines = 6): string {
		const lines = text.split("\n");
		if (lines.length <= maxLines && text.length <= 480) return text;
		const clipped = lines.slice(0, maxLines).join("\n");
		return clipped.length > 480 ? `${clipped.slice(0, 480)}…` : `${clipped}\n…`;
	}

	function pickInitialPanes(models: ModelMatcherSnapshotModel[]) {
		if (models.length === 0) {
			leftId = "";
			rightId = "";
			return;
		}
		leftId = models[0].inferenceId;
		rightId = models[1]?.inferenceId ?? "";
	}

	function goToStep(next: FlowStep) {
		flowStep = next;
		if (next !== "results") return;
		queueMicrotask(() => {
			flowNavEl?.scrollIntoView({ block: "start", behavior: "smooth" });
		});
	}

	const flowSteps = $derived.by(() => {
		if (!trial) return [];
		const modelCount = canEditPrompt ? runModelIds.length : trial.models.length;
		let resultsDetail = "Review outputs";
		if (trial.status === "queued") resultsDetail = "Queued";
		else if (trial.status === "running") {
			resultsDetail = trial.progress?.total
				? `${trial.progress.completed} of ${trial.progress.total} models`
				: "Running";
		} else if (trial.status === "failed") resultsDetail = "Run failed";
		else if (trial.status === "cancelled") resultsDetail = "Cancelled";
		else if (successfulModels.length === 0) resultsDetail = "No outputs yet";
		return [
			{
				id: "prompt",
				label: "Prompt",
				detail: promptDraft.trim() ? "Included in the next run" : "Add a prompt",
			},
			{
				id: "models",
				label: "Models",
				detail: modelCount === 1 ? "1 model" : `${modelCount} models`,
			},
			{ id: "results", label: "Results", detail: resultsDetail },
		];
	});

	function advanceToNextPair() {
		if (!trial || successfulModels.length < 2) return;
		const sourceJudgments = judgments.filter((j) => j.rater === "user");
		const currentChamp =
			rankModelsFromJudgments(
				successfulModels.map((m) => ({
					inferenceId: m.inferenceId,
					displayName: m.displayName,
				})),
				sourceJudgments,
				"human",
			)[0]?.inferenceId ?? successfulModels[0].inferenceId;
		const challenger = nextUnratedChallenger(
			successfulModels.map((m) => ({
				inferenceId: m.inferenceId,
				displayName: m.displayName,
			})),
			currentChamp,
			sourceJudgments,
			"human",
		);
		leftId = currentChamp;
		rightId = challenger ?? successfulModels.find((m) => m.inferenceId !== currentChamp)?.inferenceId ?? currentChamp;
		if (blindMode) namesRevealed = false;
		leftStars = 0;
		rightStars = 0;
		focusPane = "none";
	}

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ workspace: ws }, t] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				fetchModelMatcher(orgId, trialId),
			]);
			workspace = ws;
			trial = t;
			if (promptDraft === promptSynced) promptDraft = t.prompt;
			promptSynced = t.prompt;
			winnerKey = winnerKeyFrom(t);
			syncPanes(t);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load match";
		} finally {
			loading = false;
		}
	}

	function seedModelSelection(record: ModelMatcherRecord, models: RegistryModelForMatch[]) {
		const ids = new Set<string>();
		const retained: string[] = [];
		for (const model of record.models) {
			const catalog = models.find((item) => item.identifier === model.inferenceId);
			if (catalog) ids.add(catalog._id);
			else retained.push(model.inferenceId);
		}
		selectedModelIds = ids;
		retainedInferenceIds = retained;
		extraInferenceByCatalogId = new Map();
	}

	function addModel(modelId: string) {
		modelsDirty = true;
		const next = new Set(selectedModelIds);
		next.add(modelId);
		selectedModelIds = next;
	}

	function removeModel(modelId: string) {
		modelsDirty = true;
		const next = new Set(selectedModelIds);
		next.delete(modelId);
		selectedModelIds = next;
		if (extraInferenceByCatalogId.has(modelId)) {
			const extras = new Map(extraInferenceByCatalogId);
			extras.delete(modelId);
			extraInferenceByCatalogId = extras;
		}
	}

	function clearModelSelection() {
		modelsDirty = true;
		selectedModelIds = new Set();
		retainedInferenceIds = [];
		extraInferenceByCatalogId = new Map();
	}

	function mergeModelSelection(modelIds: string[]) {
		modelsDirty = true;
		const next = new Set(selectedModelIds);
		for (const id of modelIds) next.add(id);
		selectedModelIds = next;
	}

	function handleCollectionRowsChange(rows: PresetMatchResult[]) {
		const next = new Map(extraInferenceByCatalogId);
		for (const row of rows) {
			if (row.inferenceId) next.set(row.modelId, row.inferenceId);
		}
		extraInferenceByCatalogId = next;
	}

	$effect(() => {
		void load();
	});

	$effect(() => {
		if (!canRunModelMatcher) return;
		let cancelled = false;
		modelsLoading = true;
		void fetchActiveInferenceModelsForSelection()
			.then((models) => {
				if (!cancelled) allModels = models;
			})
			.catch(() => {
				if (!cancelled) allModels = [];
			})
			.finally(() => {
				if (!cancelled) modelsLoading = false;
			});
		return () => {
			cancelled = true;
		};
	});

	$effect(() => {
		if (!canRunModelMatcher || !activeTeamId) return;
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

	$effect(() => {
		if (!trial || modelsDirty || allModels.length === 0) return;
		seedModelSelection(trial, allModels);
	});

	$effect(() => {
		const count = runModelIds.length;
		if (!canEditPrompt || count === 0) {
			rerunEstimate = null;
			return;
		}
		let cancelled = false;
		void fetchModelMatcherEstimateByCount(orgId, count)
			.then((estimate) => {
				if (!cancelled && count === runModelIds.length) {
					rerunEstimate = {
						creditsEstimated: estimate.creditsEstimated,
						balance: estimate.balance,
						sufficient: estimate.sufficient,
					};
				}
			})
			.catch(() => {
				if (!cancelled && count === runModelIds.length) rerunEstimate = null;
			});
		return () => {
			cancelled = true;
		};
	});

	$effect(() => {
		if (!active) return;
		const stop = startModelMatcherPolling(orgId, trialId, (next) => {
			const record = next as ModelMatcherRecord;
			trial = record;
			syncPanes(record);
		});
		return () => stop();
	});

	function onPaneScroll(side: "left" | "right") {
		if (!syncScroll || syncingScroll) return;
		const source = side === "left" ? leftPaneEl : rightPaneEl;
		const target = side === "left" ? rightPaneEl : leftPaneEl;
		if (!source || !target) return;
		syncingScroll = true;
		target.scrollTop = source.scrollTop;
		requestAnimationFrame(() => {
			syncingScroll = false;
		});
	}

	async function onArchive() {
		if (!canRunModelMatcher || !trial) return;
		busy = true;
		error = null;
		try {
			trial = await setModelMatcherArchived(orgId, trialId, !trial.archivedAt);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not update this match";
		} finally {
			busy = false;
		}
	}

	async function onDelete() {
		if (!canRunModelMatcher || !trial) return;
		const running = trial.status === "queued" || trial.status === "running";
		const message = running
			? "Delete this match? The run will be cancelled and the match will be permanently removed."
			: "Delete this match? This permanently removes the prompt, outputs, and recorded selection.";
		if (!confirm(message)) return;
		busy = true;
		error = null;
		try {
			await deleteModelMatcher(orgId, trialId);
			window.location.href = FIND_ROUTES.workspaceModelMatcher(workspaceId);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not delete this match";
			busy = false;
		}
	}

	async function onRerun() {
		if (!canRunModelMatcher || !trial) return;
		const prompt = promptDraft.trim();
		if (!prompt || runModelIds.length === 0) return;
		goToStep("results");
		busy = true;
		error = null;
		try {
			const next = await rerunModelMatcher(orgId, trialId, {
				prompt,
				...(modelsChanged ? { inferenceIds: runModelIds } : {}),
			});
			promptDraft = next.prompt;
			promptSynced = next.prompt;
			panesInitialized = false;
			leftId = "";
			rightId = "";
			leftStars = 0;
			rightStars = 0;
			focusPane = "none";
			flowStep = "results";
			modelsDirty = false;
			winnerKey = winnerKeyFrom(next);
			trial = next;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not run this match";
		} finally {
			busy = false;
		}
	}

	async function onCancel() {
		if (!canRunModelMatcher) return;
		busy = true;
		try {
			trial = await cancelModelMatcher(orgId, trialId);
		} catch (err) {
			error = err instanceof Error ? err.message : "Cancel failed";
		} finally {
			busy = false;
		}
	}

	async function onVote(preference: "left" | "right" | "tie" | "both_poor") {
		if (!canRunModelMatcher || !trial || !leftId || !rightId || leftId === rightId) return;
		busy = true;
		error = null;
		try {
			const stars =
				leftStars || rightStars
					? {
							...(leftStars ? { left: leftStars as StarValue } : {}),
							...(rightStars ? { right: rightStars as StarValue } : {}),
						}
					: undefined;
			trial = await addModelMatcherJudgment(orgId, trialId, {
				leftInferenceId: leftId,
				rightInferenceId: rightId,
				preference,
				stars,
				rater: "user",
			});
			namesRevealed = true;
			const top = rankModelsFromJudgments(
				successfulModels.map((m) => ({
					inferenceId: m.inferenceId,
					displayName: m.displayName,
				})),
				trial.judgments ?? [],
				"human",
			)[0];
			if (top && !winnerKey) {
				winnerKey = winnerChoiceKey(trial.currentRunId || "current", top.inferenceId);
			}
			advanceToNextPair();
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to save judgment";
		} finally {
			busy = false;
		}
	}

	async function recordWinner(inferenceId: string, runId?: string) {
		if (!canRunModelMatcher || !inferenceId || winnerBusy) return;
		winnerBusy = true;
		error = null;
		collectionNote = null;
		try {
			const result = await setModelMatcherWinner(
				orgId,
				trialId,
				inferenceId,
				undefined,
				runId,
			);
			trial = result.trial;
			winnerKey = winnerKeyFrom(result.trial);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save the winner";
		} finally {
			winnerBusy = false;
		}
	}

	async function addWinnerToCollection() {
		const winner = savedWinner;
		if (!winner || collectionBusy) return;
		const name = newCollectionName.trim();
		const named = name
			? collections.find((item) => item.name.trim().toLowerCase() === name.toLowerCase())
			: undefined;
		const targetId = named?._id ?? (name ? "" : collectionId);
		if (!name && !targetId) return;
		const inferenceId = winner.model.inferenceId;
		const catalogId = allModels.find((model) => model.identifier === inferenceId)?._id;
		const modelIds = catalogId ? [catalogId] : undefined;
		collectionBusy = true;
		collectionNote = null;
		error = null;
		try {
			if (name && !named) {
				const created = await createModelCollection(orgId, {
					name,
					inferenceIds: [inferenceId],
					modelIds,
					visibility: "team",
				});
				collections = [...collections.filter((item) => item._id !== created._id), created].sort(
					(a, b) => a.name.localeCompare(b.name),
				);
				collectionId = created._id;
				newCollectionName = "";
				collectionNote = `Added to ${created.name}.`;
			} else if (targetId) {
				const existing = collections.find((item) => item._id === targetId);
				if (existing?.inferenceIds.includes(inferenceId)) {
					collectionNote = `Already in ${existing.name}.`;
					collectionId = targetId;
					newCollectionName = "";
				} else {
					const updated = await addModelsToCollection(orgId, targetId, [inferenceId], modelIds);
					collections = collections.map((item) => (item._id === updated._id ? updated : item));
					collectionId = updated._id;
					newCollectionName = "";
					collectionNote = `Added to ${updated.name}.`;
				}
			}
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not add this model to a collection";
		} finally {
			collectionBusy = false;
		}
	}

	function openInCompare(inferenceId: string) {
		viewMode = "compare";
		focusPane = "none";
		if (!leftId || leftId === inferenceId) {
			leftId = inferenceId;
			rightId = successfulModels.find((m) => m.inferenceId !== inferenceId)?.inferenceId ?? "";
		} else {
			rightId = inferenceId;
		}
		if (blindMode) namesRevealed = false;
	}

	function modelLabel(model: ModelMatcherSnapshotModel | null, side: "A" | "B"): string {
		if (!model) return `Select model ${side}`;
		if (!showModelNames) return `Model ${side}`;
		return model.displayName;
	}

	async function copyText(text: string, side?: "left" | "right") {
		try {
			await navigator.clipboard.writeText(text);
		} catch {
			return;
		}
		if (!side) return;
		copiedSide = side;
		clearTimeout(copiedTimer);
		copiedTimer = setTimeout(() => {
			if (copiedSide === side) copiedSide = null;
		}, 1600);
	}

	function usd(value: number | null | undefined, digits = 4): string {
		return value == null ? "—" : `$${value.toFixed(digits)}`;
	}

	function setStar(side: "left" | "right", value: StarValue) {
		if (side === "left") {
			leftStars = leftStars === value ? 0 : value;
		} else {
			rightStars = rightStars === value ? 0 : value;
		}
	}

	function formatRunWhen(iso?: string): string {
		if (!iso) return "";
		return new Date(iso).toLocaleString(undefined, {
			month: "short",
			day: "numeric",
			hour: "numeric",
			minute: "2-digit",
		});
	}

	function preferenceSummary(row: {
		wins: number;
		losses: number;
		ties: number;
		games: number;
	}): string {
		const compared = row.wins + row.losses + row.ties;
		if (row.games === 0 || compared === 0) return "—";
		const summary = `${row.wins} of ${compared} preferred`;
		return row.ties > 0 ? `${summary} · ${row.ties} tied` : summary;
	}

	function scoreLabel(row: { elo: number; games: number }): string {
		return row.games === 0 ? "—" : String(row.elo);
	}

	const breadcrumbTrail = $derived([
		{ label: "Model Matcher", href: FIND_ROUTES.workspaceModelMatcher(workspaceId) },
		{ label: "Match results" },
	]);

	const matchTitle = $derived.by(() => {
		if (!trial) return "Match results";
		const trimmed = trial.prompt.trim().replace(/\s+/g, " ");
		if (!trimmed) return "Match results";
		return trimmed.length > 80 ? `${trimmed.slice(0, 80)}…` : trimmed;
	});
</script>

{#snippet compareActions(side: "left" | "right", text: string | undefined)}
	<div class="flex items-center gap-3">
		<button
			type="button"
			class="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100"
			aria-pressed={focusPane === side}
			onclick={() => (focusPane = focusPane === side ? "none" : side)}
		>
			{focusPane === side ? "Show both" : "Expand"}
		</button>
		<span class="relative inline-flex">
			<button
				type="button"
				class="text-xs font-medium text-slate-500 hover:text-slate-800 disabled:opacity-40 dark:text-slate-400 dark:hover:text-slate-100"
				onclick={() => text && copyText(text, side)}
				disabled={!text}
				aria-describedby={copiedSide === side ? `copied-${side}` : undefined}
			>
				{copiedSide === side ? "Copied" : "Copy"}
			</button>
			{#if copiedSide === side}
				<span
					id="copied-{side}"
					role="status"
					class="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-medium text-white shadow-md dark:bg-white dark:text-slate-900"
				>
					Text copied
					<span
						class="absolute left-1/2 top-full -translate-x-1/2 border-4 border-transparent border-t-slate-900 dark:border-t-white"
					></span>
				</span>
			{/if}
		</span>
	</div>
{/snippet}

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspace?.name}
	workspaceDescription={workspace?.description}
	{breadcrumbTrail}
>
	<WorkspaceTabPanel>
		<div class="mb-4">
			<a
				href={FIND_ROUTES.workspaceModelMatcher(workspaceId)}
				class="text-sm text-primary hover:underline"
			>
				← All matches
			</a>
		</div>

		{#if loading}
			<p class="text-sm text-slate-500">Loading…</p>
		{:else if error && !trial}
			<div class="card p-4 text-sm text-red-600">{error}</div>
		{:else if trial}
			<div class="flex flex-wrap items-start justify-between gap-3 mb-4">
				<div class="min-w-0">
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white" title={trial.prompt}>
						{matchTitle}
					</h2>
					<p class="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
						{trial.status.charAt(0).toUpperCase() + trial.status.slice(1)} · {trial.categoryId.replace(/-/g, " ")}{#if runViews.length > 1} · Run {runViews.length}{/if}
					</p>
				</div>
				{#if canRunModelMatcher}
					<div class="flex flex-wrap gap-2">
						{#if active}
							<button type="button" class="btn btn--secondary text-sm" onclick={onCancel} disabled={busy}>
								Cancel
							</button>
						{/if}
						<button type="button" class="btn btn--secondary text-sm" onclick={onArchive} disabled={busy}>
							{trial.archivedAt ? "Restore" : "Archive"}
						</button>
						<button type="button" class="btn btn--danger text-sm" onclick={onDelete} disabled={busy}>
							Delete
						</button>
					</div>
				{/if}
			</div>

			{#if trial.archivedAt}
				<div class="mb-4 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 shadow-card dark:border-gray-700 dark:bg-gray-900 dark:text-slate-200">
					This match is archived and hidden from the active list.
				</div>
			{/if}

			{#if flowSteps.length > 0}
				<div class="mb-4 flex flex-wrap items-center gap-3 scroll-mt-4" bind:this={flowNavEl}>
					<MatchFlowNav
						steps={flowSteps}
						current={flowStep}
						label="Match flow"
						onselect={(id) => {
							if (id === "prompt" || id === "models" || id === "results") goToStep(id);
						}}
					/>
					{#if flowStep === "results" && canEditPrompt}
						<button
							type="button"
							class="btn btn--primary text-sm"
							onclick={onRerun}
							disabled={busy || !promptDraft.trim() || runModelIds.length === 0}
						>
							{busy ? "Starting…" : "Run again"}
						</button>
					{/if}
				</div>
			{/if}

			{#if canEditPrompt}
				<div class="mb-6 {flowStep === 'results' ? 'hidden' : ''}">
					<EvaluationModelShortlistEditor
						{orgId}
						activeTeamId={activeTeamId ?? ""}
						{allModels}
						loading={modelsLoading}
						shortlistedIds={selectedModelIds}
						showRangeFilters
						layout="workflow"
						showStepNav={false}
						step={flowStep === "prompt" ? "prompt" : "models"}
						onStepChange={(next) => (flowStep = next)}
						promptPreview={promptDraft}
						onAdd={addModel}
						onRemove={removeModel}
						onClear={clearModelSelection}
						onMergeSelection={mergeModelSelection}
						onExtraRowsChange={handleCollectionRowsChange}
						selectionHint="Click a model to add or remove it from the next run."
					>
						{#snippet leading()}
							<section class="card" aria-label="Prompt text">
								<div class="card-body">
									<div class="flex items-center justify-between gap-2">
										<label class="form-label" for="match-prompt-draft">Prompt</label>
										<button
											type="button"
											class="btn text-xs"
											onclick={() => copyText(promptDraft)}
										>
											Copy
										</button>
									</div>
									<textarea
										id="match-prompt-draft"
										bind:value={promptDraft}
										rows="5"
										class="form-input mt-1.5 resize-y"
									></textarea>
									{#if trial.context}
										<p class="form-label mt-4">Context</p>
										<p class="mt-1.5 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">
											{trial.context}
										</p>
									{/if}
									{#if trial.promptProvenance}
										<p class="mt-2 text-xs text-slate-500">{trial.promptProvenance}</p>
									{/if}
								</div>
							</section>
						{/snippet}
						{#snippet asideFooter()}
							{#if !promptDraft.trim()}
								<p class="text-xs text-slate-500">Enter a prompt to run again.</p>
							{:else if runModelIds.length === 0}
								<p class="text-xs text-slate-500">Select at least one model.</p>
							{:else if rerunEstimate}
								<p class="text-xs text-slate-500">
									{rerunEstimate.creditsEstimated}
									{rerunEstimate.creditsEstimated === 1 ? "credit" : "credits"} · balance {rerunEstimate.balance}
									{#if !rerunEstimate.sufficient}
										<span class="text-red-600"> · not enough credits</span>
									{/if}
								</p>
							{/if}
							<button
								type="button"
								class="btn btn--primary text-sm w-full"
								onclick={onRerun}
								disabled={busy || !promptDraft.trim() || runModelIds.length === 0}
							>
								{busy ? "Starting…" : "Run again"}
							</button>
						{/snippet}
					</EvaluationModelShortlistEditor>
				</div>
			{:else if flowStep === "prompt"}
			<div class="mb-4 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-card dark:border-gray-700 dark:bg-gray-900">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<p class="font-medium text-slate-900 dark:text-white">Prompt</p>
					<div class="flex gap-2">
						<button
							type="button"
							class="btn text-xs"
							onclick={() => (promptExpanded = !promptExpanded)}
						>
							{promptExpanded ? "Collapse" : "Expand"}
						</button>
						<button
							type="button"
							class="btn text-xs"
							onclick={() => copyText(trial.prompt)}
						>
							Copy
						</button>
					</div>
				</div>
				{#if promptExpanded}
					<p class="mt-1 whitespace-pre-wrap text-slate-700 dark:text-slate-200">{trial.prompt}</p>
					{#if trial.context}
						<p class="mt-3 font-medium text-slate-900 dark:text-white">Context</p>
						<p class="mt-1 whitespace-pre-wrap text-slate-700 dark:text-slate-200">{trial.context}</p>
					{/if}
				{:else}
					<p class="mt-1 line-clamp-2 whitespace-pre-wrap text-slate-700 dark:text-slate-200">
						{trial.prompt}
					</p>
				{/if}
				{#if trial.promptProvenance}
					<p class="mt-2 text-xs text-slate-600 dark:text-slate-300">{trial.promptProvenance}</p>
				{/if}
				{#if trial.progress?.total}
					<p class="mt-3 text-xs text-slate-600 dark:text-slate-300">
						Progress {trial.progress.completed}/{trial.progress.total}
					</p>
				{/if}
			</div>
			{:else if flowStep === "models"}
				<div class="mb-4 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-card dark:border-gray-700 dark:bg-gray-900">
					<p class="font-medium text-slate-900 dark:text-white">Models in this run</p>
					{#if trial.models.length === 0}
						<p class="mt-2 text-slate-600 dark:text-slate-300">No models were recorded.</p>
					{:else}
						<ul class="mt-2 space-y-1">
							{#each trial.models as model (model.inferenceId)}
								<li class="text-slate-700 dark:text-slate-200">
									{model.displayName}
									<span class="text-slate-500 dark:text-slate-400">· {model.inferenceId}</span>
								</li>
							{/each}
						</ul>
					{/if}
					<p class="mt-3 text-xs text-slate-500 dark:text-slate-400">
						Model selection can be changed after this run finishes.
					</p>
				</div>
			{/if}

			{#if error}
				<p class="mb-3 text-sm text-red-600" role="alert">
					{error}
					{#if error.includes("Insufficient credits")}
						<a href="/app/settings/billing" class="ml-1 font-medium text-primary hover:underline">
							Add credits
						</a>
					{/if}
				</p>
			{:else if trial.errorMessage}
				<p class="mb-3 text-sm text-amber-700 dark:text-amber-300">
					{trial.errorMessage}
					{#if trial.errorMessage.includes("Insufficient credits")}
						<a href="/app/settings/billing" class="ml-1 font-medium text-primary hover:underline">
							Add credits
						</a>
					{/if}
				</p>
			{/if}

			<div class={flowStep === "results" ? "" : "hidden"}>
			{#if canEditPrompt && rerunEstimate && !rerunEstimate.sufficient}
				<p class="mb-3 text-xs text-red-600">Not enough credits to run again.</p>
			{/if}

			{#if trial.runner === "mock"}
				<p class="mb-3 text-xs text-slate-500">Sample output. No provider was called.</p>
			{/if}

			{#if trial.planningScenario}
				<p class="mb-3 text-xs text-slate-600 dark:text-slate-300">
					Projected with <span class="font-medium">{trial.planningScenario.name}</span>.
				</p>
			{/if}

			{#if trial.status !== "completed" || successfulModels.length === 0}
				<div class="grid gap-3 md:grid-cols-2">
					{#each trial.models as model}
						{@const out = outputFor(model.inferenceId)}
						<article
							class="rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-gray-700 dark:bg-gray-900"
						>
							<header class="flex items-baseline justify-between gap-2 mb-2">
								<h3 class="font-medium text-sm">{model.rank}. {model.displayName}</h3>
								<span class="text-xs text-slate-600 dark:text-slate-300">{model.finalScore.toFixed(1)}</span>
							</header>
							{#if out?.error}
								<p class="text-sm text-red-600">{out.error}</p>
							{:else if trial.status === "failed" || trial.status === "cancelled"}
								<p class="text-sm text-slate-600 dark:text-slate-300">Did not run</p>
							{:else}
								<p class="text-sm text-slate-600 dark:text-slate-300">Waiting for output…</p>
							{/if}
						</article>
					{/each}
				</div>
			{:else}
				{#if successfulModels.length > 1}
				<div class="mb-3 flex flex-wrap items-center gap-2 text-sm">
					<div
						class="inline-flex rounded-md border border-slate-200 dark:border-gray-700 p-0.5"
						role="group"
						aria-label="Results view mode"
					>
						<button
							type="button"
							class="rounded px-3 py-1.5 text-xs font-medium {viewMode === 'compare'
								? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
								: 'text-slate-600 dark:text-slate-300'}"
							onclick={() => (viewMode = "compare")}
						>
							Compare
						</button>
						<button
							type="button"
							class="rounded px-3 py-1.5 text-xs font-medium {viewMode === 'gallery'
								? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
								: 'text-slate-600 dark:text-slate-300'}"
							onclick={() => (viewMode = "gallery")}
						>
							Gallery
						</button>
					</div>
					{#if viewMode === "compare"}
						<label class="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
							<input type="checkbox" bind:checked={syncScroll} class="rounded border-slate-300" />
							Sync scroll
						</label>
						<label class="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
							<input
								type="checkbox"
								checked={blindMode}
								onchange={(e) => {
									blindMode = e.currentTarget.checked;
									namesRevealed = !blindMode;
								}}
								class="rounded border-slate-300"
							/>
							Blind
						</label>
					{/if}
				</div>
				{/if}

				{#if viewMode === "gallery" && successfulModels.length > 1}
					<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
						{#each successfulModels as model}
							{@const out = outputFor(model.inferenceId)}
							{@const row = rankRows.find((r) => r.inferenceId === model.inferenceId)}
							<article
								class="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-gray-700 dark:bg-gray-900"
							>
								<header class="flex items-baseline justify-between gap-2 mb-2">
									<h3 class="font-medium text-sm">{model.displayName}</h3>
									<span class="text-xs text-slate-600 dark:text-slate-300">
										{#if row?.meanStars != null}
											★ {row.meanStars.toFixed(1)}
										{:else}
											{model.finalScore.toFixed(1)}
										{/if}
									</span>
								</header>
								{#if out?.assets?.length}
									<div class="mb-3">
										<GeneratedOutput assets={out.assets} />
									</div>
								{/if}
								<p
									class="line-clamp-6 flex-1 whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-100"
								>
									{truncatePreview(out?.text ?? "")}
								</p>
								{#if out?.usage || out?.latencyMs != null || out?.tokenCount != null}
									<div class="mt-3">
										<ResponseUsage
											latencyMs={out?.latencyMs}
											usage={out?.usage}
											tokenCount={out?.tokenCount}
										/>
									</div>
								{/if}
								{#if out?.observedTestRunCostUsd != null || out?.costProjection}
									<div class="mt-2 space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
										<p>Observed run {usd(out.observedTestRunCostUsd, 6)}</p>
										{#if out.costProjection}
											<p>
												Projected {usd(out.costProjection.projectedCostPerRequestUsd, 6)}/request ·
												{usd(out.costProjection.projectedMonthlyCostUsd, 2)}/month ·
												{usd(out.costProjection.projectedAnnualCostUsd, 2)}/year
											</p>
										{/if}
										{#if out.tokenCostAssumption}<p>{out.tokenCostAssumption}</p>{/if}
									</div>
								{/if}
								<button
									type="button"
									class="btn text-xs mt-3 self-start"
									onclick={() => openInCompare(model.inferenceId)}
								>
									Open in Compare
								</button>
							</article>
						{/each}
					</div>
				{:else}
					{@const leftOut = leftId ? outputFor(leftId) : undefined}
					{@const rightOut = rightId ? outputFor(rightId) : undefined}
					<div
						class="grid gap-3 {focusPane === 'none' && rightId
							? 'lg:grid-cols-2'
							: ''} mb-3"
					>
						{#if focusPane !== "right"}
							<section
								class="flex min-h-0 flex-col rounded-xl border border-slate-200 bg-white shadow-card dark:border-gray-700 dark:bg-gray-900 {focusPane ===
								'left'
									? 'lg:col-span-2'
									: ''}"
							>
								<header
									class="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-gray-700"
								>
									<div class="flex min-w-0 items-center gap-2">
										{#if rightId}
											<span class="text-xs font-medium text-slate-400">A</span>
										{/if}
										{#if showModelNames && successfulModels.length > 1}
											<select
												class="max-w-56 truncate bg-transparent text-sm font-semibold text-slate-900 dark:text-white"
												bind:value={leftId}
												aria-label="Model A"
											>
												{#each successfulModels as model}
													<option value={model.inferenceId} disabled={model.inferenceId === rightId}>
														{model.displayName}
													</option>
												{/each}
											</select>
										{:else}
											<h3 class="truncate text-sm font-semibold text-slate-900 dark:text-white">
												{showModelNames ? (leftModel?.displayName ?? "Response") : modelLabel(leftModel, "A")}
											</h3>
										{/if}
									</div>
									<p class="shrink-0 text-xs text-slate-500 dark:text-slate-400">
										{#if leftOut?.latencyMs != null}{leftOut.latencyMs} ms{/if}
										{#if leftOut?.tokenCount != null}
											<span>{leftOut?.latencyMs != null ? " · " : ""}{leftOut.tokenCount} tokens</span>
										{/if}
									</p>
								</header>
								<div
									bind:this={leftPaneEl}
									class="{rightId
										? 'h-[min(32vh,20rem)]'
										: 'max-h-[min(32vh,20rem)]'} min-h-24 overflow-y-auto whitespace-pre-wrap p-3 text-sm text-slate-800 dark:text-slate-100"
									onscroll={() => onPaneScroll("left")}
								>
									{#if leftOut?.assets?.length}
										<GeneratedOutput assets={leftOut.assets} />
									{/if}
									{leftOut?.text || (leftOut?.assets?.length ? "" : "No output")}
								</div>
								<footer class="flex justify-end border-t border-slate-200 px-4 py-2 dark:border-gray-700">
									{@render compareActions("left", leftOut?.text)}
								</footer>
							</section>
						{/if}

						{#if focusPane !== "left" && rightId}
							<section
								class="flex min-h-0 flex-col rounded-xl border border-slate-200 bg-white shadow-card dark:border-gray-700 dark:bg-gray-900 {focusPane ===
								'right'
									? 'lg:col-span-2'
									: ''}"
							>
								<header
									class="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-gray-700"
								>
									<div class="flex min-w-0 items-center gap-2">
										<span class="text-xs font-medium text-slate-400">B</span>
										{#if showModelNames}
											<select
												class="max-w-56 truncate bg-transparent text-sm font-semibold text-slate-900 dark:text-white"
												bind:value={rightId}
												aria-label="Model B"
											>
												{#each successfulModels as model}
													<option value={model.inferenceId} disabled={model.inferenceId === leftId}>
														{model.displayName}
													</option>
												{/each}
											</select>
										{:else}
											<span class="truncate text-sm font-semibold">{modelLabel(rightModel, "B")}</span>
										{/if}
									</div>
									<p class="shrink-0 text-xs text-slate-500 dark:text-slate-400">
										{#if rightOut?.latencyMs != null}{rightOut.latencyMs} ms{/if}
										{#if rightOut?.tokenCount != null}
											<span>{rightOut?.latencyMs != null ? " · " : ""}{rightOut.tokenCount} tokens</span>
										{/if}
									</p>
								</header>
								<div
									bind:this={rightPaneEl}
									class="h-[min(32vh,20rem)] min-h-24 overflow-y-auto whitespace-pre-wrap p-3 text-sm text-slate-800 dark:text-slate-100"
									onscroll={() => onPaneScroll("right")}
								>
									{#if rightOut?.assets?.length}
										<GeneratedOutput assets={rightOut.assets} />
									{/if}
									{rightOut?.text || (rightOut?.assets?.length ? "" : "No output")}
								</div>
								<footer class="flex justify-end border-t border-slate-200 px-4 py-2 dark:border-gray-700">
									{@render compareActions("right", rightOut?.text)}
								</footer>
							</section>
						{/if}
					</div>

					{#if trial.status === "completed" && canRunModelMatcher && leftId && rightId && leftId !== rightId}
						<div
							class="sticky bottom-2 z-10 rounded-lg border border-slate-200 dark:border-gray-700 bg-white/95 dark:bg-gray-900/95 backdrop-blur p-3 mb-4 shadow-sm"
						>
							<div class="flex flex-wrap justify-center gap-2">
								<button
									type="button"
									class="btn btn--primary text-sm"
									disabled={busy}
									onclick={() => void onVote("left")}
								>
									A is better
								</button>
								<button
									type="button"
									class="btn text-sm"
									disabled={busy}
									onclick={() => void onVote("tie")}
								>
									Tie
								</button>
								<button
									type="button"
									class="btn btn--primary text-sm"
									disabled={busy}
									onclick={() => void onVote("right")}
								>
									B is better
								</button>
								<button
									type="button"
									class="btn text-sm"
									disabled={busy}
									onclick={() => void onVote("both_poor")}
								>
									Both poor
								</button>
							</div>
							<p class="mt-2 text-center text-xs text-slate-600 dark:text-slate-300">
								{#if pairProgress.total > 0}
									Progress: {pairProgress.rated} / {pairProgress.total} comparisons with the highest-scoring model
									{#if pairProgress.rated < pairProgress.total}
										· the next pair opens after you record a preference
									{/if}
								{:else}
									Compare responses to build model scores
								{/if}
							</p>
						</div>
					{/if}
				{/if}

				{#if trial.status === "completed" && rankRows.length > 0}
					{@const hasScores = rankRows.some((row) => row.games > 0)}
					<section
						class="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card dark:border-gray-700 dark:bg-gray-900"
					>
						<div
							class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-gray-700"
						>
							<div class="min-w-0">
								<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Model scores</h3>
								<p class="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
									{#if hasScores}
										{#if decisiveVotes < MATCHER_ELO_MIN_VOTES}
											Preliminary ranking from {decisiveVotes}
											{decisiveVotes === 1 ? "comparison" : "comparisons"}.
										{:else}
											Ranking from {decisiveVotes} comparisons.
										{/if}
									{:else}
										No comparisons yet. Choose a winner from the responses.
									{/if}
								</p>
							</div>
							{#if hasScores && hasJudgeVotes}
								<div
									class="inline-flex rounded-md border border-slate-200 p-0.5 dark:border-gray-700"
									role="group"
									aria-label="Score source"
								>
									<button
										type="button"
										class="rounded px-2 py-1 text-xs font-medium {leaderboardSource === 'human'
											? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
											: 'text-slate-600 dark:text-slate-300'}"
										onclick={() => (leaderboardSource = "human")}
									>
										Reviewer
									</button>
									<button
										type="button"
										class="rounded px-2 py-1 text-xs font-medium {leaderboardSource === 'llm_judge'
											? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
											: 'text-slate-600 dark:text-slate-300'}"
										onclick={() => (leaderboardSource = "llm_judge")}
									>
										Judge
									</button>
									{#if hasHumanVotes}
										<button
											type="button"
											class="rounded px-2 py-1 text-xs font-medium {leaderboardSource === 'both'
												? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
												: 'text-slate-600 dark:text-slate-300'}"
											onclick={() => (leaderboardSource = "both")}
										>
											Combined
										</button>
									{/if}
								</div>
							{/if}
						</div>

						{#if hasScores}
							<div class="overflow-x-auto">
								<table class="w-full text-sm text-left">
									<thead>
										<tr class="border-b border-slate-200 text-xs font-medium text-slate-600 dark:border-gray-700 dark:text-slate-300">
											<th scope="col" class="px-4 py-2.5 font-medium">Rank</th>
											<th scope="col" class="px-4 py-2.5 font-medium">Model</th>
											<th scope="col" class="px-4 py-2.5 text-right font-medium">Score</th>
											<th scope="col" class="px-4 py-2.5 font-medium">Comparisons</th>
											<th scope="col" class="px-4 py-2.5 text-right font-medium">Latency</th>
											<th scope="col" class="px-4 py-2.5 text-right font-medium"><span class="sr-only">Winner</span></th>
										</tr>
									</thead>
									<tbody>
										{#each rankRows as row, i}
											{@const out = outputFor(row.inferenceId)}
											{@const recorded =
												winnerIsOnCurrentRun(trial) && trial.winnerInferenceId === row.inferenceId}
											<tr
												class="border-slate-200 dark:border-gray-700 {i < rankRows.length - 1
													? 'border-b'
													: ''}"
											>
												<td class="px-4 py-3 tabular-nums text-slate-600 dark:text-slate-300">{i + 1}</td>
												<td class="px-4 py-3 font-medium text-slate-900 dark:text-white">
													{row.displayName}
												</td>
												<td class="px-4 py-3 text-right tabular-nums font-medium text-slate-900 dark:text-white">
													{scoreLabel(row)}
												</td>
												<td class="px-4 py-3 text-slate-600 dark:text-slate-300">
													{preferenceSummary(row)}
												</td>
												<td class="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-300">
													{out?.latencyMs != null ? `${out.latencyMs} ms` : "—"}
												</td>
												<td class="px-4 py-3 text-right">
													{#if recorded}
														<span class="text-xs font-medium text-emerald-700 dark:text-emerald-400">Winner</span>
													{:else if canRunModelMatcher}
														<button
															type="button"
															class="text-xs font-medium text-primary hover:underline disabled:opacity-50"
															disabled={winnerBusy}
															onclick={() => recordWinner(row.inferenceId)}
														>
															Use
														</button>
													{/if}
												</td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
						{:else}
							<ul>
								{#each rankRows as row, i}
									{@const out = outputFor(row.inferenceId)}
									{@const recorded =
										winnerIsOnCurrentRun(trial) && trial.winnerInferenceId === row.inferenceId}
									<li
										class="flex items-center justify-between gap-3 px-4 py-3 {i < rankRows.length - 1
											? 'border-b border-slate-200 dark:border-gray-700'
											: ''}"
									>
										<div class="min-w-0">
											<p class="truncate text-sm font-medium text-slate-900 dark:text-white">
												{row.displayName}
											</p>
											<p class="text-xs tabular-nums text-slate-500 dark:text-slate-400">
												{out?.latencyMs != null ? `${out.latencyMs} ms` : "Latency —"}
											</p>
										</div>
										{#if recorded}
											<span class="text-xs font-medium text-emerald-700 dark:text-emerald-400">Winner</span>
										{:else if canRunModelMatcher}
											<button
												type="button"
												class="text-xs font-medium text-primary hover:underline disabled:opacity-50"
												disabled={winnerBusy}
												onclick={() => recordWinner(row.inferenceId)}
											>
												Use
											</button>
										{/if}
									</li>
								{/each}
							</ul>
						{/if}
						{#if canRunModelMatcher && savedWinner}
							<form
								class="flex flex-wrap items-center gap-2 border-t border-slate-200 px-4 py-3 dark:border-gray-700"
								onsubmit={(event) => {
									event.preventDefault();
									void addWinnerToCollection();
								}}
							>
								<p class="text-sm text-slate-600 dark:text-slate-300">
									Add {savedWinner.model.displayName} to a collection
								</p>
								<label class="sr-only" for="winner-collection">Collection</label>
								<select
									id="winner-collection"
									bind:value={collectionId}
									class="max-w-56 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-900"
								>
									<option value="">Choose a collection</option>
									{#each collections as collection (collection._id)}
										<option value={collection._id}>{collection.name}</option>
									{/each}
								</select>
								<label class="sr-only" for="new-collection-name">New collection</label>
								<input
									id="new-collection-name"
									bind:value={newCollectionName}
									placeholder="New collection"
									class="w-40 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-900"
								/>
								<button
									type="submit"
									class="btn text-sm"
									disabled={collectionBusy || (!collectionId && !newCollectionName.trim())}
								>
									Add
								</button>
								{#if collectionNote}
									<p class="text-xs text-slate-500 dark:text-slate-400">{collectionNote}</p>
								{/if}
							</form>
						{/if}
					</section>
				{/if}
			{/if}

			{#if earlierRuns.length > 0}
				<section class="mt-4 space-y-3">
					<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Earlier runs</h3>
					{#each earlierRuns as run (run.id)}
						<article
							class="rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-gray-700 dark:bg-gray-900"
						>
							<header class="flex flex-wrap items-baseline justify-between gap-2">
								<h4 class="text-sm font-medium text-slate-900 dark:text-white">
									Run {run.number}
									<span class="font-normal text-slate-600 dark:text-slate-300">· {run.status}</span>
								</h4>
								{#if formatRunWhen(run.completedAt ?? run.createdAt)}
									<p class="text-xs text-slate-600 dark:text-slate-300">
										{formatRunWhen(run.completedAt ?? run.createdAt)}
									</p>
								{/if}
							</header>
							<p class="mt-1 text-xs text-slate-600 dark:text-slate-300">
								Models: {run.models.map((model) => model.displayName).join(", ") || "None recorded"}
							</p>
							{#if run.prompt.trim() !== trial.prompt.trim()}
								<p class="mt-2 line-clamp-3 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">
									{run.prompt}
								</p>
							{/if}
							{#if run.errorMessage}
								<p class="mt-2 text-sm text-amber-700 dark:text-amber-300">{run.errorMessage}</p>
							{/if}
							<div class="mt-3 space-y-2">
								{#each run.models as model (model.inferenceId)}
									{@const out = run.outputs.find((row) => row.inferenceId === model.inferenceId)}
									{@const succeeded = Boolean(out?.text) && !out?.error}
									<details class="rounded-lg border border-slate-200 dark:border-gray-700">
										<summary class="px-3 py-2 text-sm font-medium text-slate-900 dark:text-white">
											{model.displayName}
											<span class="font-normal text-slate-500 dark:text-slate-400">
												{model.inferenceId}
											</span>
											{#if savedWinner?.run.id === run.id && savedWinner.model.inferenceId === model.inferenceId}
												<span class="ml-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
													Recorded winner
												</span>
											{/if}
										</summary>
										<div class="space-y-2 px-3 pb-3">
											{#if out?.error}
												<p class="text-sm text-red-600">{out.error}</p>
											{:else if out?.text}
												<p class="whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-100">
													{out.text}
												</p>
											{:else}
												<p class="text-sm text-slate-600 dark:text-slate-300">No response recorded.</p>
											{/if}
											{#if succeeded && canRunModelMatcher}
												<button
													type="button"
													class="text-xs font-medium text-primary hover:underline disabled:opacity-50"
													disabled={winnerBusy || (savedWinner?.run.id === run.id && savedWinner.model.inferenceId === model.inferenceId)}
													onclick={() => recordWinner(model.inferenceId, run.isCurrent ? undefined : run.id)}
												>
													{savedWinner?.run.id === run.id && savedWinner.model.inferenceId === model.inferenceId
														? "Winner"
														: "Use as winner"}
												</button>
											{/if}
										</div>
									</details>
								{/each}
							</div>
						</article>
					{/each}
				</section>
			{/if}

			</div>
		{/if}
	</WorkspaceTabPanel>
</FindModelsWorkspaceLayout>
