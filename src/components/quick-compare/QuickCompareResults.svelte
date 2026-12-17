<script lang="ts">
	import { tick } from "svelte";
	import SaveAsTestCase from "./SaveAsTestCase.svelte";
	import FindModelsProjectLayout from "../find/FindModelsProjectLayout.svelte";
	import ProjectTabPanel from "../find/ProjectTabPanel.svelte";
	import MatchFlowNav from "../shared/MatchFlowNav.svelte";
	import BenchmarkModelShortlistEditor from "../find/BenchmarkModelShortlistEditor.svelte";
	import GeneratedOutput from "../shared/GeneratedOutput.svelte";
	import ResponseUsage from "../shared/ResponseUsage.svelte";
	import type { AttachedFile } from "../datasets/CaseFileInput.svelte";
	import AttachmentsInput from "./AttachmentsInput.svelte";
	import ChoiceWatchPanel from "../drift/ChoiceWatchPanel.svelte";
	import ApproveChoice from "../find/ApproveChoice.svelte";
	import { choiceNameProblem, choiceNoteProblem, CHOICE_NAME_MAX, CHOICE_NOTE_MAX, DEFAULT_ATTACHMENT_LIMITS, type AttachmentLimits } from "../../lib/quick-compare-rules";
	import { modelReadsImages } from "../../lib/model-image-input";
	import { FIND_ROUTES, type ProjectMatchResult } from "../../lib/find";
	import { createDraftBenchmark, listProjectBenchmarks } from "../../lib/features/benchmarks/ui/benchmark-api";
	import { matchDisplayTitle } from "../../lib/find/project-home";
	import { fetchProject } from "../../lib/find/project-api";
	import { fetchActiveInferenceModelsForSelection } from "../../lib/find/inference-model-selection";
	import type { RegistryModelForMatch } from "../../lib/find/scenario-model-match";
	import {
		addQuickCompareJudgment,
		cancelQuickCompare,
		deleteQuickCompare,
		fetchQuickCompare,
		rerunQuickCompare,
		setQuickCompareArchived,
		fetchQuickCompareEstimateByCount,
		setQuickCompareWinner,
		type QuickCompareJudgment,
		type QuickCompareRecord,
		type QuickCompareSnapshotModel,
	} from "../../lib/quick-compare-api";
	import {
		listQuickCompareRuns,
		recordedWinner,
		parseWinnerChoice,
		successfulRunModels,
		winnerChoiceKey,
		winnerKeyFrom,
	} from "../../lib/quick-compare-runs";
	import { watchQuickCompare } from "../../lib/quick-compare-poll";
	import {
		addModelsToCollection,
		createModelCollection,
		listModelCollections,
		type ModelCollectionSummary,
	} from "../../lib/registry/model-collection-api";
	import type { Project } from "../../lib/find";
	import { scenarioLabel } from "../../lib/find/scenario-label";
	import {
		QUICK_COMPARE_ELO_MIN_VOTES,
		countDecisiveVotes,
		nextUnratedChallenger,
		rankModelsFromJudgments,
		type LeaderboardSource,
	} from "../../lib/features/quick-compare/workflows/quick-compare/quick-compare-preference-ranking";

	interface Props {
		orgId: string;
		projectId: string;
		trialId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		canRunQuickCompare?: boolean;
		canCreateBenchmark?: boolean;
		/** Most files, and total size, one comparison may attach (system configuration). */
		attachmentLimits?: AttachmentLimits;
	}

	let {
		orgId,
		projectId,
		trialId,
		activeTeamId,
		activeTeamName,
		canRunQuickCompare = false,
		canCreateBenchmark = false,
		attachmentLimits = DEFAULT_ATTACHMENT_LIMITS,
	}: Props = $props();

	type ViewMode = "compare" | "gallery";
	type FocusPane = "none" | "left" | "right";
	type StarValue = 1 | 2 | 3 | 4 | 5;

	let project = $state<Project | null>(null);
	let trial = $state<QuickCompareRecord | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let bestMatchChoice = $state("");
	let choiceName = $state("");
	let choiceNote = $state("");
	let choiceTouched = $state(false);
	let bestMatchDialog = $state<HTMLDialogElement | null>(null);
	let collectionDialog = $state<HTMLDialogElement | null>(null);
	let voteSaved = $state(false);
	let mobilePane = $state<"left" | "right">("left");
	let creatingBenchmark = $state(false);
	let benchmarkError = $state<string | null>(null);
	let comparisonEl = $state<HTMLElement | null>(null);
	let nextStepsHeading = $state<HTMLHeadingElement | null>(null);
	let allModels = $state<RegistryModelForMatch[]>([]);
	let modelsLoading = $state(false);
	let selectedModelIds = $state<Set<string>>(new Set());
	let extraInferenceByCatalogId = $state<Map<string, string>>(new Map());
	let retainedInferenceIds = $state<string[]>([]);
	let modelsDirty = $state(false);
	type FlowStep = "prompt" | "models" | "results";
	let flowStep = $state<FlowStep>("results");
	let resultsHeader = $state<HTMLElement | null>(null);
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
	let promptDraft = $state("");
	let promptSynced = $state("");
	/** Files for the next run. Seeded from the trial. */
	let attachmentDraft = $state<AttachedFile[]>([]);
	let attachmentNote = $state<string | null>(null);
	let focusPane = $state<FocusPane>("none");
	let leftId = $state("");
	let rightId = $state("");
	let leftStars = $state<StarValue | 0>(0);
	let rightStars = $state<StarValue | 0>(0);
	let selectedScoreSource = $state<LeaderboardSource | null>(null);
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
			canRunQuickCompare &&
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

	const attachmentChanged = $derived(
		(trial?.attachments ?? []).map((file) => file.fileId).join() !== attachmentDraft.map((file) => file.fileId).join(),
	);

	/** Attaching files keeps only selected models that read images, and says what was dropped. */
	function setAttachmentDraft(files: AttachedFile[]) {
		attachmentDraft = files;
		attachmentNote = null;
		if (files.length === 0) return;
		const dropped = allModels.filter((model) => selectedModelIds.has(model._id) && !modelReadsImages(model));
		if (dropped.length === 0) return;
		modelsDirty = true;
		const next = new Set(selectedModelIds);
		for (const model of dropped) next.delete(model._id);
		selectedModelIds = next;
		attachmentNote = `Removed ${dropped.map((model) => model.displayName ?? model.identifier).join(", ")}: ${dropped.length === 1 ? "it can't" : "they can't"} read images.`;
	}

	const runViews = $derived(trial ? listQuickCompareRuns(trial) : []);
	const hasRepeatedComparisons = $derived(runViews.filter((run) => run.status === "completed").length > 1);
	// Newest first: runViews is chronological, so reverse it for the history list.
	const earlierRuns = $derived(runViews.filter((run) => !run.isCurrent).reverse());
	const savedWinner = $derived(trial ? recordedWinner(trial) : null);
	const selectableRuns = $derived(
		[...runViews].reverse()
			.filter((run) => run.status === "completed")
			.map((run) => ({ ...run, eligibleModels: successfulRunModels(run) }))
			.filter((run) => run.eligibleModels.length > 0),
	);

	const judgments = $derived((trial?.judgments ?? []) as QuickCompareJudgment[]);

	function successfulFrom(record: QuickCompareRecord) {
		return record.models.filter((model) => {
			const out = record.outputs.find((o) => o.inferenceId === model.inferenceId);
			return Boolean(out?.text) && !out?.error;
		});
	}

	function syncPanes(record: QuickCompareRecord) {
		if (panesInitialized || record.status !== "completed") return;
		const ok = successfulFrom(record);
		if (ok.length === 0) return;
		pickInitialPanes(ok);
		panesInitialized = true;
		if (blindMode) namesRevealed = false;
	}

	const successfulModels = $derived(trial ? successfulFrom(trial) : []);
	/** The preferred output when one is recorded, else the first answer, to start a saved case from. */
	const suggestedCaseAnswer = $derived.by(() => {
		if (!trial) return "";
		const preferred = trial.winnerInferenceId
			? trial.outputs.find((output) => output.inferenceId === trial?.winnerInferenceId)?.text
			: undefined;
		return preferred ?? trial.outputs.find((output) => output.text && !output.error)?.text ?? "";
	});

	const hasJudgeVotes = $derived(judgments.some((j) => j.rater === "llm_judge"));
	const hasHumanVotes = $derived(judgments.some((j) => j.rater === "user"));
	const leaderboardSource = $derived(selectedScoreSource ?? (hasJudgeVotes && !hasHumanVotes ? "llm_judge" : "human"));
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

	const rankedCandidates = $derived(rankRows.filter((row) => row.games > 0));
	const topRanked = $derived(decisiveVotes > 0 ? rankedCandidates[0] : undefined);
	const reviewerRows = $derived(
		rankModelsFromJudgments(successfulModels, judgments, "human"),
	);
	const champId = $derived(reviewerRows[0]?.inferenceId ?? "");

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

	function pickInitialPanes(models: QuickCompareSnapshotModel[]) {
		if (models.length === 0) {
			leftId = "";
			rightId = "";
			return;
		}
		const byRank = [...models].sort((left, right) => left.rank - right.rank);
		const leader = byRank.find((model) => model.inferenceId === topRanked?.inferenceId) ?? byRank[0];
		leftId = leader.inferenceId;
		rightId = rankedCandidates.find((model) => model.inferenceId !== leftId &&
			byRank.some((candidate) => candidate.inferenceId === model.inferenceId))?.inferenceId
			?? byRank.find((model) => model.inferenceId !== leftId)?.inferenceId ?? "";
		mobilePane = "left";
	}

	function goToStep(next: FlowStep) {
		flowStep = next;
		if (next !== "results") return;
		queueMicrotask(() => {
			resultsHeader?.scrollIntoView({ block: "start", behavior: "smooth" });
		});
	}

	const flowSteps = $derived([
		{ id: "prompt", label: "Prompt", detail: promptDraft.trim() ? "Included in the next run" : "Add a prompt" },
		{ id: "models", label: "Models", detail: runModelIds.length === 1 ? "1 model" : `${runModelIds.length} models` },
	]);

	function advanceToNextPair() {
		if (!trial || successfulModels.length < 2) return;
		const sourceJudgments = judgments.filter((j) => j.rater === "user");
		const currentChamp = champId;
		voteSaved = false;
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
			const [{ project: ws }, t] = await Promise.all([
				fetchProject(orgId, projectId),
				fetchQuickCompare(orgId, trialId),
			]);
			project = ws;
			trial = t;
			if (promptDraft === promptSynced) promptDraft = t.prompt;
			promptSynced = t.prompt;
			attachmentDraft = t.attachments ?? [];
			syncPanes(t);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load the comparison";
		} finally {
			loading = false;
		}
	}

	function seedModelSelection(record: QuickCompareRecord, models: RegistryModelForMatch[]) {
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

	function handleCollectionRowsChange(rows: ProjectMatchResult[]) {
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
		if (!canRunQuickCompare) return;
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
		if (!canRunQuickCompare || !activeTeamId) return;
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
		void fetchQuickCompareEstimateByCount(orgId, count)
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
		const stop = watchQuickCompare(orgId, trialId, (next) => {
			const record = next as QuickCompareRecord;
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
		if (!canRunQuickCompare || !trial || busy || winnerBusy) return;
		busy = true;
		error = null;
		try {
			trial = await setQuickCompareArchived(orgId, trialId, !trial.archivedAt);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not update this comparison";
		} finally {
			busy = false;
		}
	}

	async function onDelete() {
		if (!canRunQuickCompare || !trial || busy || winnerBusy) return;
		const running = trial.status === "queued" || trial.status === "running";
		const message = running
			? "Delete this comparison? The run will be cancelled and the comparison will be permanently removed."
			: "Delete this comparison? This permanently removes the prompt, outputs, and model choice.";
		if (!confirm(message)) return;
		busy = true;
		error = null;
		try {
			await deleteQuickCompare(orgId, trialId);
			window.location.href = FIND_ROUTES.projectQuickCompare(projectId);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not delete this comparison";
			busy = false;
		}
	}

	async function onRerun() {
		if (!canRunQuickCompare || !trial || busy || winnerBusy) return;
		const prompt = promptDraft.trim();
		if (!prompt || runModelIds.length === 0) return;
		busy = true;
		error = null;
		try {
			const next = await rerunQuickCompare(orgId, trialId, {
				prompt,
				...(modelsChanged ? { inferenceIds: runModelIds } : {}),
				...(attachmentChanged ? { attachmentFileIds: attachmentDraft.map((file) => file.fileId) } : {}),
			});
			promptDraft = next.prompt;
			promptSynced = next.prompt;
			attachmentDraft = next.attachments ?? [];
			attachmentNote = null;
			panesInitialized = false;
			selectedScoreSource = null;
			voteSaved = false;
			viewMode = "compare";
			leftId = "";
			rightId = "";
			leftStars = 0;
			rightStars = 0;
			focusPane = "none";
			modelsDirty = false;
			trial = next;
			goToStep("results");
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not run this comparison";
		} finally {
			busy = false;
		}
	}

	async function onCancel() {
		if (!canRunQuickCompare) return;
		busy = true;
		try {
			trial = await cancelQuickCompare(orgId, trialId);
		} catch (err) {
			error = err instanceof Error ? err.message : "Cancel failed";
		} finally {
			busy = false;
		}
	}

	async function onVote(preference: "left" | "right" | "tie" | "both_poor") {
		if (!canRunQuickCompare || !trial || !leftId || !rightId || leftId === rightId || busy || winnerBusy) return;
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
			trial = await addQuickCompareJudgment(orgId, trialId, {
				leftInferenceId: leftId,
				rightInferenceId: rightId,
				preference,
				stars,
				rater: "user",
			});
			namesRevealed = true;
			voteSaved = true;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save your comparison vote";
		} finally {
			busy = false;
		}
	}

	function openBestMatchPicker() {
		if (!trial) return;
		error = null;
		bestMatchChoice = winnerKeyFrom(trial);
		choiceName = trial.choice?.name ?? trial.name ?? "";
		choiceNote = trial.choice?.note ?? "";
		choiceTouched = false;
		bestMatchDialog?.showModal();
	}

	/** Why the choice can't be saved yet, or null. */
	const choiceBlocker = $derived(
		!bestMatchChoice ? "Pick the model you chose." : (choiceNameProblem(choiceName) ?? choiceNoteProblem(choiceNote)),
	);

	async function saveBestMatchChoice() {
		choiceTouched = true;
		if (choiceBlocker) {
			document.getElementById(bestMatchChoice ? "choice-name" : "best-match-choice")?.focus();
			return;
		}
		const choice = parseWinnerChoice(bestMatchChoice);
		if (!choice) return;
		const run = runViews.find((run) => run.id === choice.runId);
		if (!run) return;
		if (await recordWinner(choice.inferenceId, { name: choiceName.trim(), note: choiceNote.trim() || undefined }, run.isCurrent ? undefined : run.id)) {
			bestMatchDialog?.close();
		}
	}

	async function recordWinner(inferenceId: string, named: { name: string; note?: string }, runId?: string) {
		if (!canRunQuickCompare || !inferenceId || winnerBusy || collectionBusy || busy || !showModelNames) return;
		winnerBusy = true;
		error = null;
		collectionNote = null;
		try {
			const result = await setQuickCompareWinner(
				orgId,
				trialId,
				inferenceId,
				named,
				undefined,
				runId,
			);
			trial = result.trial;
			return true;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save the model choice";
		} finally {
			winnerBusy = false;
		}
	}

	async function addWinnerToCollection() {
		const winner = savedWinner;
		if (!winner || collectionBusy || winnerBusy) return;
		error = null;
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

	function resetPairReview() {
		voteSaved = false;
		leftStars = 0;
		rightStars = 0;
	}

	async function openInCompare(inferenceId: string) {
		viewMode = "compare";
		resetPairReview();
		focusPane = "none";
		if (!leftId || leftId === inferenceId) {
			leftId = inferenceId;
			rightId = successfulModels.find((m) => m.inferenceId !== inferenceId)?.inferenceId ?? "";
		} else {
			rightId = inferenceId;
		}
		mobilePane = leftId === inferenceId ? "left" : "right";
		if (blindMode) namesRevealed = false;
		await tick();
		comparisonEl?.scrollIntoView({ block: "start" });
		comparisonEl?.focus({ preventScroll: true });
	}

	async function openNextSteps() {
		await tick();
		nextStepsHeading?.focus();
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

	const matchesLink = $derived({ label: "Comparisons", href: FIND_ROUTES.projectQuickCompare(projectId) });
	const breadcrumbTrail = $derived([
		matchesLink,
		{ label: "Comparison" },
	]);

	const matchTitle = $derived(trial ? trial.name?.trim() || matchDisplayTitle(trial.prompt) : "Comparison");
	const canSaveCase = $derived(canCreateBenchmark && trial?.status === "completed" && flowStep === "results");
	const canCreateBenchmarkDraft = $derived(
		canCreateBenchmark && !!activeTeamId && trial?.status === "completed" && flowStep === "results",
	);
	const hasNextSteps = $derived(Boolean(savedWinner || (canRunQuickCompare && selectableRuns.length > 0) || canSaveCase));
	/** A benchmark draft already started from this comparison, to continue instead of starting another. */
	let existingDraftId = $state<string | null>(null);
	/** Where this comparison's model choice stands when it was submitted for approval without a benchmark. */
	let approval = $state<{ status: "in_review" | "changes_requested" | "approved"; modelName: string } | null>(null);
	/** Bumped after "Approve this choice" submits, to read the approval again. */
	let approvalReload = $state(0);

	$effect(() => {
		const matchId = trial?._id;
		approvalReload;
		existingDraftId = null;
		approval = null;
		if (!canCreateBenchmarkDraft || !matchId) return;
		let cancelled = false;
		void listProjectBenchmarks(orgId, projectId)
			.then((benchmarks) => {
				if (cancelled) return;
				existingDraftId = benchmarks.find((benchmark) =>
					benchmark.status === "draft" && benchmark.sourceMatch?.matchId === matchId)?._id ?? null;
				// The approval of this comparison's choice; it names the model it approved.
				const decision = benchmarks.find((benchmark) =>
					benchmark.kind === "decision" && !benchmark.approvedModel?.supersededAt &&
					(benchmark.approvedModel?.withoutBenchmark ?? benchmark.recommendation?.withoutBenchmark)?.quickCompareId === matchId);
				const pick = decision?.approvedModel?.withoutBenchmark ?? decision?.recommendation?.withoutBenchmark;
				if (decision && pick) {
					approval = {
						status: decision.approvedModel ? "approved" : decision.recommendation?.status === "changes_requested" ? "changes_requested" : "in_review",
						modelName: pick.modelName,
					};
				}
			})
			.catch(() => {
				// Creating a new draft, or submitting the choice, still works.
			});
		return () => { cancelled = true; };
	});

	async function createBenchmarkFromMatch() {
		if (!trial || !activeTeamId || !canCreateBenchmarkDraft || creatingBenchmark) return;
		creatingBenchmark = true;
		benchmarkError = null;
		try {
			const draft = await createDraftBenchmark(orgId, {
				projectId: projectId,
				teamId: activeTeamId,
				// Named after what the model is for, when the comparison has a named choice.
				name: trial.choice?.name.trim() || trial.name?.trim() || matchDisplayTitle(trial.prompt),
				// A comparison on General leaves the scenario for the wizard's first step.
				scenarioId: trial.scenarioId ?? undefined,
				sourceMatchId: trial._id,
			});
			window.location.href = FIND_ROUTES.projectBenchmarkNew(projectId, { benchmarkId: draft._id });
		} catch (err) {
			benchmarkError = err instanceof Error ? err.message : "Could not create the benchmark draft";
			creatingBenchmark = false;
		}
	}
</script>

{#snippet benchmarkAction(label = "Create benchmark", hint = "Test this prompt and these models with a labeled dataset.")}
	<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
		{#if existingDraftId}
			<a class="btn btn--secondary btn--sm" href={FIND_ROUTES.projectBenchmarkNew(projectId, { benchmarkId: existingDraftId })}>Continue benchmark setup</a>
			<p class="text-sm text-slate-600 dark:text-slate-400">You started a benchmark from this comparison.</p>
		{:else}
			<button aria-busy={creatingBenchmark} type="button" class="btn btn--secondary btn--sm" disabled={creatingBenchmark} onclick={createBenchmarkFromMatch}>
				{creatingBenchmark ? "Creating draft…" : label}
			</button>
			<p class="text-sm text-slate-600 dark:text-slate-400">{hint}</p>
		{/if}
	</div>
	{#if benchmarkError}
		<p class="text-sm text-red-600 dark:text-red-400" role="alert">{benchmarkError}</p>
	{/if}
{/snippet}

{#snippet compareActions(side: "left" | "right", text: string | undefined)}
	<div class="flex flex-wrap items-center gap-1">
		{#if rightId}
			<button
				type="button"
				class="btn btn--ghost btn--sm"
				onclick={() => (focusPane = focusPane === side ? "none" : side)}
			>
				{focusPane === side ? "Back to comparison" : "Expand"}
			</button>
		{/if}
		<span class="relative inline-flex">
			<button
				type="button"
				class="btn btn--ghost btn--sm"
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

{#snippet responseHeader(side: "A" | "B", model: QuickCompareSnapshotModel | null, out: ReturnType<typeof outputFor>)}
	<header class="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-slate-200 px-4 py-2.5 dark:border-gray-700">
		<div class="flex min-w-0 flex-1 items-center gap-2.5">
			{#if rightId}
				<span class="inline-grid size-6 shrink-0 place-items-center rounded-md bg-slate-100 text-xs font-semibold text-slate-700 dark:bg-gray-800 dark:text-slate-200">{side}</span>
			{/if}
			{#if showModelNames && successfulModels.length > 2}
				<select
					class="min-w-0 max-w-full truncate bg-transparent text-sm font-semibold text-slate-900 dark:text-white"
					value={model?.inferenceId}
					onchange={(event) => {
						if (side === "A") leftId = event.currentTarget.value;
						else rightId = event.currentTarget.value;
						resetPairReview();
					}}
					aria-label="Model {side}"
				>
					{#each successfulModels as candidate (candidate.inferenceId)}
						<option value={candidate.inferenceId} disabled={candidate.inferenceId === (side === "A" ? rightId : leftId)}>
							{candidate.displayName}
						</option>
					{/each}
				</select>
			{:else}
				<h3 class="min-w-0 wrap-anywhere text-sm font-semibold text-slate-900 dark:text-white">
					{showModelNames ? (model?.displayName ?? "Response") : "Hidden model"}
				</h3>
			{/if}
		</div>
		{#if showModelNames && (out?.latencyMs != null || out?.tokenCount != null)}
			<p class="shrink-0 text-xs text-slate-600 dark:text-slate-400">
				{#if out.latencyMs != null}{out.latencyMs} ms{/if}
				{#if out.tokenCount != null}{out.latencyMs != null ? " · " : ""}{out.tokenCount} tokens{/if}
			</p>
		{/if}
	</header>
{/snippet}

<FindModelsProjectLayout
	{orgId}
	{projectId}
	{activeTeamId}
	{activeTeamName}
	projectName={project?.name}
	projectDescription={project?.description}
	{breadcrumbTrail}
	mobileBackLink={matchesLink}
>
	<ProjectTabPanel>
		{#if loading}
			<p class="text-sm text-slate-500">Loading…</p>
		{:else if error && !trial}
			<div class="card p-4 text-sm text-red-600">{error}</div>
		{:else if trial}
			<header class="scroll-mt-20 {flowStep === 'results' && hasNextSteps ? 'mb-3' : 'mb-5 border-b border-slate-200 pb-5 dark:border-gray-800'}" bind:this={resultsHeader}>
				<div class="flex items-start justify-between gap-3">
					<h1 class="min-w-0 max-w-3xl wrap-anywhere text-xl leading-tight font-semibold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
						{matchTitle}
					</h1>
					{#if canRunQuickCompare}
						<div class="flex shrink-0 items-center gap-2">
							{#if active}
								<button type="button" class="btn btn--secondary text-sm" onclick={onCancel} disabled={busy}>
									Cancel
								</button>
							{/if}
							{#if flowStep === "results" && canEditPrompt}
								<button type="button" class="btn btn--secondary btn--sm hidden sm:inline-flex" disabled={busy || winnerBusy} onclick={() => goToStep("prompt")}>Edit and rerun</button>
							{/if}
							<details class="relative">
								<summary class="btn btn--ghost btn--icon cursor-pointer list-none" aria-label="More actions">
									<svg class="size-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
										<circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" />
									</svg>
								</summary>
								<div class="absolute end-0 z-20 mt-1 grid w-44 gap-1 rounded-lg border border-slate-200 bg-white p-2 shadow-lg dark:border-gray-700 dark:bg-gray-900">
									{#if flowStep === "results" && canEditPrompt}
										<button type="button" class="btn btn--ghost btn--sm justify-start sm:hidden" disabled={busy || winnerBusy} onclick={(event) => {
											event.currentTarget.closest("details")?.removeAttribute("open");
											goToStep("prompt");
										}}>Edit and rerun</button>
									{/if}
									<button type="button" class="btn btn--ghost btn--sm justify-start" onclick={onArchive} disabled={busy || winnerBusy}>
										{trial.archivedAt ? "Restore" : "Archive"}
									</button>
									<button type="button" class="btn btn--ghost btn--sm justify-start text-danger" onclick={onDelete} disabled={busy || winnerBusy}>Delete</button>
								</div>
							</details>
						</div>
					{/if}
				</div>
				<div class="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
					{#if trial.status !== "completed" || flowStep !== "results"}
						<p class="text-slate-600 dark:text-slate-300">{trial.status.charAt(0).toUpperCase() + trial.status.slice(1)} · {scenarioLabel(trial.scenarioId)}</p>
					{/if}
					{#if runViews.length > 1 || trial.runner === "mock"}
						<p class="text-xs text-slate-600 dark:text-slate-400">
							{runViews.length > 1 ? `Run ${runViews.length}` : ""}{runViews.length > 1 && trial.runner === "mock" ? " · " : ""}{trial.runner === "mock" ? "Sample output" : ""}
						</p>
					{/if}
					{#if flowStep === "results"}
						<details class="min-w-0 max-w-full open:basis-full">
							<summary class="link w-fit font-medium">Prompt details</summary>
							<div class="mt-3 max-w-3xl rounded-lg border border-slate-200 p-4 dark:border-gray-700">
								{#if trial.status === "completed"}
									<p class="mb-2 text-xs text-slate-600 dark:text-slate-400">Completed · {scenarioLabel(trial.scenarioId)}</p>
								{/if}
								<p class="wrap-anywhere whitespace-pre-wrap">{trial.prompt}</p>
								{#if trial.attachments?.length}
									<p class="mt-3 font-medium">Attached {trial.attachments.length === 1 ? "file" : `files (${trial.attachments.length})`}</p>
									<ul class="mt-1 flex flex-wrap gap-2">
										{#each trial.attachments as file (file.fileId)}
											{@const fileUrl = `/api/orgs/${orgId}/datasets/files/${file.fileId}`}
											<li>
												{#if file.mimeType.startsWith("image/")}
													<a href={fileUrl} target="_blank" rel="noopener" title={file.name}>
														<img src={fileUrl} alt="Attached: {file.name}" class="max-h-40 rounded border border-slate-200 dark:border-gray-700" />
													</a>
												{:else}
													<a href={fileUrl} target="_blank" rel="noopener" class="link">{file.name}</a>
												{/if}
											</li>
										{/each}
									</ul>
								{/if}
								{#if trial.context}
									<p class="mt-3 font-medium">Context</p>
									<p class="wrap-anywhere whitespace-pre-wrap">{trial.context}</p>
								{/if}
								{#if trial.promptProvenance}<p class="mt-2 text-xs text-slate-600 dark:text-slate-400">{trial.promptProvenance}</p>{/if}
								{#if trial.planningScenario}<p class="mt-2 text-xs text-slate-600 dark:text-slate-400">Projected with {trial.planningScenario.name}.</p>{/if}
								{#if trial.runner === "mock"}<p class="mt-2 text-xs text-slate-600 dark:text-slate-400">No provider was called.</p>{/if}
								<button type="button" class="btn btn--sm mt-2" onclick={() => trial && copyText(trial.prompt)}>Copy prompt</button>
							</div>
						</details>
					{/if}
				</div>
			</header>

			{#if trial.archivedAt}
				<div class="mb-4 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 shadow-card dark:border-gray-700 dark:bg-gray-900 dark:text-slate-200">
					This comparison is archived and hidden from the active list.
				</div>
			{/if}

			{#if canEditPrompt && flowStep !== "results"}
				<div class="mb-4 flex flex-wrap items-center gap-3">
					<MatchFlowNav
						steps={flowSteps}
						current={flowStep}
						label="Edit next run"
						onselect={(id) => {
							if (id === "prompt" || id === "models") goToStep(id);
						}}
					/>
					<button type="button" class="btn text-sm" onclick={() => goToStep("results")}>Back to results</button>
				</div>
			{/if}

			{#if canEditPrompt}
				<div class="mb-6 {flowStep === 'results' ? 'hidden' : ''}">
					<BenchmarkModelShortlistEditor
						{orgId}
						activeTeamId={activeTeamId ?? ""}
						{allModels}
						loading={modelsLoading}
						shortlistedIds={selectedModelIds}
						showRangeFilters
						requireImageInput={attachmentDraft.length > 0}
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
											class="btn btn--sm"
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
									<div class="mt-4">
										<AttachmentsInput
											{orgId}
											teamId={activeTeamId ?? null}
											value={attachmentDraft}
											limits={attachmentLimits}
											onchange={setAttachmentDraft}
											disabled={busy}
											hint="Attaching files limits the catalog to models that read images."
										/>
										{#if attachmentNote}<p role="status" class="mt-2 text-xs text-slate-600 dark:text-slate-300">{attachmentNote}</p>{/if}
									</div>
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
							<button aria-busy={busy}
								type="button"
								class="btn btn--primary text-sm w-full"
								onclick={onRerun}
								disabled={busy || !promptDraft.trim() || runModelIds.length === 0}
							>
								{busy ? "Starting…" : "Run again"}
							</button>
						{/snippet}
					</BenchmarkModelShortlistEditor>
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
			{#if canRunQuickCompare}
				<dialog bind:this={bestMatchDialog} aria-labelledby="choose-best-match-title" class="m-auto w-[min(28rem,calc(100%_-_2rem))] rounded-xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-black/50 dark:border-gray-700 dark:bg-gray-900 dark:text-white">
					<h3 id="choose-best-match-title" class="font-semibold">{savedWinner ? "Change model choice" : "Choose a model"}</h3>
					<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">Name the choice after what you will use the model for. Drift checks and watches show this name.</p>
					<form class="mt-3 grid gap-3" novalidate onsubmit={(event) => { event.preventDefault(); void saveBestMatchChoice(); }}>
						<div>
							<label class="form-label" for="choice-name">Name <span aria-hidden="true" class="text-danger">*</span></label>
							<input
								id="choice-name"
								class="form-input mt-1.5"
								bind:value={choiceName}
								maxlength={CHOICE_NAME_MAX}
								required
								placeholder="e.g. Support apology emails"
								aria-invalid={choiceTouched && Boolean(choiceNameProblem(choiceName))}
							/>
						</div>
						<label class="form-label" for="best-match-choice">Model <span aria-hidden="true" class="text-danger">*</span></label>
						<select id="best-match-choice" class="form-input" bind:value={bestMatchChoice} required>
							<option value="">Choose a model</option>
							{#each selectableRuns as run (run.id)}
								<optgroup label={`Run ${run.number}${run.isCurrent ? " (current)" : ""}`}>
									{#each run.eligibleModels as model (model.inferenceId)}
										<option value={winnerChoiceKey(run.id, model.inferenceId)}>{model.displayName}</option>
									{/each}
								</optgroup>
							{/each}
						</select>
						<div>
							<label class="form-label" for="choice-note">Note <span class="font-normal text-slate-500 dark:text-slate-400">(optional)</span></label>
							<textarea id="choice-note" class="form-input mt-1.5 resize-y" rows="2" maxlength={CHOICE_NOTE_MAX} bind:value={choiceNote} placeholder="Why this model, e.g. warmest tone at the lowest cost"></textarea>
						</div>
						{#if error}<p role="alert" class="text-sm text-red-600">{error}</p>{/if}
						{#if choiceBlocker && (choiceTouched || bestMatchChoice)}<p class="text-sm text-slate-600 dark:text-slate-400" role="status">{choiceBlocker}</p>{/if}
						<div class="flex justify-end gap-2">
							<button type="button" class="btn" onclick={() => bestMatchDialog?.close()}>Cancel</button>
							<button aria-busy={winnerBusy} type="submit" class="btn btn--primary" disabled={winnerBusy}>{winnerBusy ? "Saving…" : "Save model choice"}</button>
						</div>
					</form>
				</dialog>
				<dialog bind:this={collectionDialog} aria-labelledby="add-best-match-title" class="m-auto w-[min(28rem,calc(100%_-_2rem))] rounded-xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-black/50 dark:border-gray-700 dark:bg-gray-900 dark:text-white">
					<h3 id="add-best-match-title" class="font-semibold">Add {savedWinner?.model.displayName} to a collection</h3>
					<form class="mt-3 grid gap-3" onsubmit={(event) => { event.preventDefault(); void addWinnerToCollection(); }}>
						<label class="form-label" for="best-match-collection">Existing collection</label>
						<select id="best-match-collection" class="form-input" bind:value={collectionId}>
							<option value="">Choose a collection</option>
							{#each collections as collection (collection._id)}
								<option value={collection._id}>{collection.name}</option>
							{/each}
						</select>
						<label class="form-label" for="new-collection-name">Or create a collection</label>
						<input id="new-collection-name" class="form-input" bind:value={newCollectionName} placeholder="Collection name" />
						{#if collectionNote}<p role="status" class="text-sm text-slate-600 dark:text-slate-300">{collectionNote}</p>{/if}
						{#if error}<p role="alert" class="text-sm text-red-600">{error}</p>{/if}
						<div class="flex justify-end gap-2">
							<button type="button" class="btn" onclick={() => collectionDialog?.close()}>Close</button>
							<button aria-busy={collectionBusy} type="submit" class="btn btn--primary" disabled={collectionBusy || (!collectionId && !newCollectionName.trim())}>
								{collectionBusy ? "Adding…" : "Add to collection"}
							</button>
						</div>
					</form>
				</dialog>
			{/if}

			<div id="quick-compare-review">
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
							{:else if trial.status === "completed"}
								<p class="text-sm text-slate-600 dark:text-slate-300">No response recorded.</p>
							{:else}
								<p class="text-sm text-slate-600 dark:text-slate-300">Waiting for output…</p>
							{/if}
						</article>
					{/each}
				</div>
			{:else}
				<section class="scroll-mt-20" aria-label="Model responses" tabindex="-1" bind:this={comparisonEl}>
					{#if successfulModels.length > 1}
						<div class="mb-4 flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
							<button
								type="button"
								class="link min-h-9 text-sm font-medium"
								onclick={() => {
									if (!showModelNames) {
										namesRevealed = true;
									} else {
										viewMode = viewMode === "compare" ? "gallery" : "compare";
										focusPane = "none";
									}
								}}
							>
								{!showModelNames ? "Reveal model names" : viewMode === "compare" ? "All responses" : "Back to comparison"}
							</button>
							{#if viewMode === "compare"}
								<details class="relative ml-auto">
									<summary class="btn btn--ghost btn--sm list-none">
										{blindMode ? "Review options · Blind review on" : "Review options"}
										<svg class="size-3" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true"><path d="m4 6 4 4 4-4" stroke-linecap="round" stroke-linejoin="round" /></svg>
									</summary>
									<div class="absolute end-0 z-20 mt-1 grid w-44 gap-1 rounded-lg border border-slate-200 bg-white p-2 shadow-lg dark:border-gray-700 dark:bg-gray-900">
										<label class="hidden min-h-9 items-center gap-2 px-2 text-sm lg:flex">
											<input type="checkbox" bind:checked={syncScroll} class="rounded border-slate-300" />
											Sync scroll
										</label>
										<label class="flex min-h-9 items-center gap-2 px-2 text-sm">
											<input
												type="checkbox"
												checked={blindMode}
												onchange={(event) => {
													blindMode = event.currentTarget.checked;
													namesRevealed = !blindMode;
													focusPane = "none";
													voteSaved = false;
												}}
												class="rounded border-slate-300"
											/>
											Blind review
										</label>
									</div>
								</details>
							{/if}
						</div>
					{/if}

					{#if viewMode === "gallery" && showModelNames && successfulModels.length > 1}
						<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
							{#each successfulModels as model}
								{@const out = outputFor(model.inferenceId)}
								{@const row = rankRows.find((r) => r.inferenceId === model.inferenceId)}
								<article
									class="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-gray-700 dark:bg-gray-900"
								>
									<header class="mb-2 flex items-baseline justify-between gap-2">
										<h3 class="min-w-0 wrap-anywhere text-sm font-medium">{model.displayName}</h3>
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
										class="line-clamp-6 flex-1 wrap-anywhere whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-100"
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
										class="btn btn--sm mt-3 self-start"
										aria-label={`Compare ${model.displayName}`}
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
						{#if leftId && rightId && focusPane === "none"}
							<div class="mb-3 flex gap-4 border-b border-slate-200 lg:hidden dark:border-gray-800" role="group" aria-label="Response to read">
								<button type="button" class="min-h-11 border-b-2 border-transparent px-1 text-sm font-medium text-slate-600 aria-pressed:border-brand-600 aria-pressed:text-slate-900 dark:text-slate-400 dark:aria-pressed:border-brand-400 dark:aria-pressed:text-white" aria-pressed={mobilePane === "left"} onclick={() => (mobilePane = "left")}>Response A</button>
								<button type="button" class="min-h-11 border-b-2 border-transparent px-1 text-sm font-medium text-slate-600 aria-pressed:border-brand-600 aria-pressed:text-slate-900 dark:text-slate-400 dark:aria-pressed:border-brand-400 dark:aria-pressed:text-white" aria-pressed={mobilePane === "right"} onclick={() => (mobilePane = "right")}>Response B</button>
							</div>
						{/if}
						<div
							class="grid gap-3 {focusPane === 'none' && rightId
								? 'lg:grid-cols-2'
								: ''} mb-3"
						>
							{#if focusPane !== "right"}
								<section
									class="{focusPane === 'none' && rightId && mobilePane === 'right' ? 'hidden lg:flex' : 'flex'} min-h-0 flex-col rounded-xl border border-slate-200 bg-white shadow-card dark:border-gray-700 dark:bg-gray-900 {focusPane ===
									'left'
										? 'lg:col-span-2'
										: ''}"
								>
									{@render responseHeader("A", leftModel, leftOut)}
									<div
										bind:this={leftPaneEl}
										class="min-h-20 flex-1 overflow-y-auto wrap-anywhere whitespace-pre-wrap px-4 py-3 text-sm leading-relaxed text-slate-800 dark:text-slate-100 {focusPane === 'none' ? 'max-h-[min(38vh,22rem)]' : 'max-h-[60vh]'}"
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
									class="{focusPane === 'none' && mobilePane === 'left' ? 'hidden lg:flex' : 'flex'} min-h-0 flex-col rounded-xl border border-slate-200 bg-white shadow-card dark:border-gray-700 dark:bg-gray-900 {focusPane ===
									'right'
										? 'lg:col-span-2'
										: ''}"
								>
									{@render responseHeader("B", rightModel, rightOut)}
									<div
										bind:this={rightPaneEl}
										class="min-h-20 flex-1 overflow-y-auto wrap-anywhere whitespace-pre-wrap px-4 py-3 text-sm leading-relaxed text-slate-800 dark:text-slate-100 {focusPane === 'none' ? 'max-h-[min(38vh,22rem)]' : 'max-h-[60vh]'}"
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

						{#if trial.status === "completed" && canRunQuickCompare && leftId && rightId && leftId !== rightId && focusPane === "none"}
							<div
								class="z-10 mb-4 flex flex-col gap-3 rounded-lg border border-slate-200 bg-white/95 p-3 shadow-sm backdrop-blur sm:flex-row sm:flex-wrap sm:items-center sm:justify-between lg:sticky lg:bottom-2 dark:border-gray-700 dark:bg-gray-900/95"
							>
								<div>
									{#if !voteSaved}
										<h2 id="comparison-vote-title" class="text-sm font-semibold">Which response fits better?</h2>
									{/if}
									<p role="status" class="text-sm font-semibold">{voteSaved ? "Comparison vote saved" : ""}</p>
									{#if pairProgress.total > 1}
										<p class="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
											{pairProgress.rated} of {pairProgress.total} pairs reviewed
										</p>
									{/if}
								</div>
								{#if voteSaved}
									{#if pairProgress.rated < pairProgress.total}
										<button type="button" class="btn btn--primary text-sm" onclick={advanceToNextPair}>Next comparison</button>
									{:else if hasNextSteps && showModelNames}
										<button type="button" class="btn btn--primary text-sm" onclick={openNextSteps}>Review next steps</button>
									{/if}
								{:else}
									<div class="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" role="group" aria-labelledby="comparison-vote-title">
										<button
											type="button"
											class="btn btn--secondary text-sm"
											disabled={busy || winnerBusy}
											onclick={() => void onVote("left")}
										>
											A is better
										</button>
										<button
											type="button"
											class="btn btn--secondary text-sm"
											disabled={busy || winnerBusy}
											onclick={() => void onVote("right")}
										>
											B is better
										</button>
										<button
											type="button"
											class="btn text-sm"
											disabled={busy || winnerBusy}
											onclick={() => void onVote("tie")}
										>
											Tie
										</button>
										<button
											type="button"
											class="btn text-sm"
											disabled={busy || winnerBusy}
											onclick={() => void onVote("both_poor")}
										>
											Both poor
										</button>
									</div>
								{/if}
							</div>
						{/if}
					{/if}
				</section>

				{#if showModelNames && (rankedCandidates.length > 0 || hasJudgeVotes || hasHumanVotes)}
					<details
						class="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card dark:border-gray-700 dark:bg-gray-900"
					>
						<summary class="cursor-pointer px-4 py-3 text-sm font-semibold">{topRanked || hasRepeatedComparisons ? "Ranking details" : "Comparison votes"}</summary>
						<div
							class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-gray-700"
						>
							<div class="min-w-0">
								<p class="text-sm font-semibold">{leaderboardSource === "llm_judge" ? "Model judge" : leaderboardSource === "both" ? "Combined scores" : "Reviewer scores"}</p>
								<p class="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
									{#if topRanked}
										{decisiveVotes < QUICK_COMPARE_ELO_MIN_VOTES ? "Preliminary ranking" : "Current ranking"} ·
										{topRanked.displayName} leads · {decisiveVotes} {decisiveVotes === 1 ? "comparison" : "comparisons"}
									{:else if rankedCandidates.length > 0}
										{decisiveVotes} {decisiveVotes === 1 ? "comparison" : "comparisons"} for this prompt.
									{:else}
										No scored comparisons for this source.
									{/if}
								</p>
							</div>
							{#if hasJudgeVotes}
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
										onclick={() => (selectedScoreSource = "human")}
									>
										Reviewer
									</button>
									<button
										type="button"
										class="rounded px-2 py-1 text-xs font-medium {leaderboardSource === 'llm_judge'
											? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
											: 'text-slate-600 dark:text-slate-300'}"
										onclick={() => (selectedScoreSource = "llm_judge")}
									>
										Judge
									</button>
									{#if hasHumanVotes}
										<button
											type="button"
											class="rounded px-2 py-1 text-xs font-medium {leaderboardSource === 'both'
												? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
												: 'text-slate-600 dark:text-slate-300'}"
											onclick={() => (selectedScoreSource = "both")}
										>
											Combined
										</button>
									{/if}
								</div>
							{/if}
						</div>

						{#if rankedCandidates.length > 0}
							<div class="overflow-x-auto">
								<table class="w-full text-sm text-left">
									<thead>
										<tr class="border-b border-slate-200 text-xs font-medium text-slate-600 dark:border-gray-700 dark:text-slate-300">
											{#if hasRepeatedComparisons}<th scope="col" class="px-4 py-2.5 font-medium">Rank</th>{/if}
											<th scope="col" class="px-4 py-2.5 font-medium">Model</th>
											{#if hasRepeatedComparisons}<th scope="col" class="px-4 py-2.5 text-right font-medium">Score</th>{/if}
											<th scope="col" class="px-4 py-2.5 font-medium">Comparisons</th>
											<th scope="col" class="px-4 py-2.5 text-right font-medium">Latency</th>
										</tr>
									</thead>
									<tbody>
										{#each rankedCandidates as row, i (row.inferenceId)}
											{@const out = outputFor(row.inferenceId)}
											<tr
												class="border-slate-200 dark:border-gray-700 {i < rankedCandidates.length - 1
													? 'border-b'
													: ''}"
											>
											{#if hasRepeatedComparisons}<td class="px-4 py-3 tabular-nums text-slate-600 dark:text-slate-300">{i + 1}</td>{/if}
												<td class="px-4 py-3 font-medium text-slate-900 dark:text-white">
													{row.displayName}
												</td>
											{#if hasRepeatedComparisons}<td class="px-4 py-3 text-right tabular-nums font-medium text-slate-900 dark:text-white">
													{scoreLabel(row)}
											</td>{/if}
												<td class="px-4 py-3 text-slate-600 dark:text-slate-300">
													{preferenceSummary(row)}
												</td>
												<td class="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-300">
													{out?.latencyMs != null ? `${out.latencyMs} ms` : "—"}
												</td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
						{/if}
					</details>
				{/if}
			{/if}

			{#if hasNextSteps}
				<div id="quick-compare-next-steps" class="mt-6">
					{#if showModelNames}
						<div class="max-w-3xl space-y-5">
							<section class="rounded-xl border border-slate-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900 sm:p-5" aria-labelledby="best-match-title">
								<h2 id="best-match-title" class="mb-3 text-base font-semibold" tabindex="-1" bind:this={nextStepsHeading}>Model choice</h2>
								<div class="flex flex-wrap items-center justify-between gap-3">
									<div>
										{#if savedWinner}
											<p class="wrap-anywhere text-lg font-semibold">{trial.choice?.name ?? savedWinner.model.displayName}</p>
											<p class="text-sm text-slate-600 dark:text-slate-400">
												{trial.choice ? `${savedWinner.model.displayName} · ` : ""}Run {savedWinner.run.number}
											</p>
											{#if trial.choice?.note}<p class="mt-1 wrap-anywhere text-sm text-slate-700 dark:text-slate-300">{trial.choice.note}</p>{/if}
										{:else}
											<p class="text-sm text-slate-600 dark:text-slate-400">No model chosen yet.</p>
										{/if}
									</div>
									{#if canRunQuickCompare && selectableRuns.length > 0}
										<button type="button" class="btn {savedWinner ? 'btn--secondary' : 'btn--primary'}" disabled={winnerBusy || collectionBusy || busy} onclick={openBestMatchPicker}>
											{savedWinner ? "Change model choice" : "Choose a model"}
										</button>
									{/if}
								</div>
								{#if savedWinner && trial.choice && canCreateBenchmarkDraft}
									<div class="mt-4 space-y-3 border-t border-slate-200 pt-4 dark:border-gray-700">
										{@render benchmarkAction(
											"Benchmark this choice",
											trial.scenarioId
												? "Test the chosen model against the others on a labeled dataset. You pick the dataset next."
												: "Test the chosen model against the others on a labeled dataset. You pick a scenario and a dataset next.",
										)}
										{#if approval}
											<p class="text-sm text-slate-700 dark:text-slate-300" role="status">
												{approval.status === "approved"
													? `Approved without a benchmark: ${approval.modelName}.`
													: approval.status === "changes_requested"
														? `Changes requested on the approval of ${approval.modelName}.`
														: `${approval.modelName} is waiting for approval.`}
												<a class="link" href={FIND_ROUTES.projectBenchmarks(projectId)}>See approvals</a>
											</p>
										{:else}
											<ApproveChoice {orgId} {projectId} quickCompare={trial} onsubmitted={() => (approvalReload += 1)} />
										{/if}
									</div>
								{/if}
							</section>

							{#if savedWinner && trial.choice}
								<ChoiceWatchPanel {orgId} quickCompareId={trial._id} />
							{/if}

							{#if canSaveCase || (canRunQuickCompare && savedWinner)}
								<section class="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900 sm:p-5" aria-labelledby="next-steps-title">
									<h2 id="next-steps-title" class="text-base font-semibold">Use these results</h2>
									{#if canCreateBenchmarkDraft && !(savedWinner && trial.choice)}
										{@render benchmarkAction()}
									{/if}
									{#if canSaveCase}
										<SaveAsTestCase
											{orgId}
											{projectId}
											matchId={trial._id}
											suggestedAnswer={suggestedCaseAnswer}
											hasAttachment={Boolean(trial.attachments?.length)}
										/>
									{/if}
									{#if canRunQuickCompare && savedWinner}
										<button type="button" class="btn btn--secondary btn--sm" disabled={winnerBusy} onclick={() => { error = null; collectionNote = null; collectionDialog?.showModal(); }}>Add model to collection</button>
									{/if}
								</section>
							{/if}
						</div>
					{/if}
				</div>
			{/if}

			{#if showModelNames && earlierRuns.length > 0}
				<details class="mt-4 space-y-3 rounded-xl border border-slate-200 p-4 dark:border-gray-700">
					<summary class="cursor-pointer text-sm font-semibold">Run history ({earlierRuns.length})</summary>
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
									<details class="rounded-lg border border-slate-200 dark:border-gray-700">
										<summary class="px-3 py-2 text-sm font-medium text-slate-900 dark:text-white">
											{model.displayName}
											<span class="font-normal text-slate-500 dark:text-slate-400">
												{model.inferenceId}
											</span>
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
										</div>
									</details>
								{/each}
							</div>
						</article>
					{/each}
				</details>
			{/if}

			</div>


			</div>
		{/if}
	</ProjectTabPanel>
</FindModelsProjectLayout>
