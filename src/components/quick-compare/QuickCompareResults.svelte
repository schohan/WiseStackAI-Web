<script lang="ts">
	import { untrack } from "svelte";
	import FindModelsProjectLayout from "../find/FindModelsProjectLayout.svelte";
	import ProjectTabPanel from "../find/ProjectTabPanel.svelte";
	import MatchFlowNav from "../shared/MatchFlowNav.svelte";
	import BenchmarkModelShortlistEditor from "../find/BenchmarkModelShortlistEditor.svelte";
	import type { AttachedFile } from "../datasets/CaseFileInput.svelte";
	import AttachmentsInput from "./AttachmentsInput.svelte";
	import ConfirmDialog from "../ui/ConfirmDialog.svelte";
	import Tabs from "../ui/Tabs.svelte";
	import ComparisonHeader from "./ComparisonHeader.svelte";
	import ComparisonPromptPanel from "./ComparisonPromptPanel.svelte";
	import ComparisonReview from "./ComparisonReview.svelte";
	import ComparisonLeaderboard from "./ComparisonLeaderboard.svelte";
	import MustHavesLine from "./MustHavesLine.svelte";
	import ComparisonOutcome from "./ComparisonOutcome.svelte";
	import ComparisonDatasetTest from "./ComparisonDatasetTest.svelte";
	import SaveAsTestCase from "./SaveAsTestCase.svelte";
	import ChoiceWatchPanel from "../drift/ChoiceWatchPanel.svelte";
	import ScheduleLateNotice from "../drift/ScheduleLateNotice.svelte";
	import ComparisonRunHistory from "./ComparisonRunHistory.svelte";
	import {
		COMPARISON_TAB_LABELS,
		availableTabs,
		defaultTab,
		leaderboardRows,
		parseTabHash,
		resultsCsv,
		type ComparisonTab,
		type VotePreference,
	} from "../../lib/quick-compare-page";
	import { choiceNameProblem, choiceNoteProblem, CHOICE_NAME_MAX, CHOICE_NOTE_MAX, DEFAULT_ATTACHMENT_LIMITS, type AttachmentLimits } from "../../lib/quick-compare-rules";
	import { APPROVAL_BADGE, comparisonApprovals, watchOverdue } from "../../lib/comparison-outcome";
	import { checkMustHaves, meetsMustHaves } from "../../lib/must-haves";
	import { currentApprovalFor } from "../../lib/find/current-model";
	import { shownApproval } from "../../lib/find/comparison-list";
	import { comparisonTests, datasetScores } from "../../lib/comparison-dataset-test";
	import { listProjectBenchmarks } from "../../lib/features/benchmarks/ui/benchmark-api";
	import type { DriftScheduleView } from "../../lib/drift-schedule";
	import { watchAttention } from "../../lib/find/project-tab-views";
	import { fetchComparisonWatch, PromptWatchUnavailableError, type PromptWatchAccess, type PromptWatchView } from "../../lib/prompt-watch-api";
	import { modelReadsImages } from "../../lib/model-image-input";
	import { FIND_ROUTES, type ProjectBenchmark, type ProjectMatchResult } from "../../lib/find";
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
		setQuickCompareFinalist,
		setQuickCompareMustHaves,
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
		unansweredRunModels,
		winnerChoiceKey,
		winnerKeyFrom,
	} from "../../lib/quick-compare-runs";
	import CreditAction from "../shared/CreditAction.svelte";
	import { isInsufficientCreditsFailure } from "../../lib/features/benchmarks/workflows/runs/benchmark-failure-message";
	import { creditShortfallText, tightestLimitText } from "../../lib/features/billing/workflows/accounts/credit-limit-view";
	import { refreshCreditBalance, watchCreditBalance, type LiveCredits } from "../../lib/features/billing/workflows/accounts/credit-balance-events";
	import { watchQuickCompare } from "../../lib/quick-compare-poll";
	import {
		addModelsToCollection,
		createModelCollection,
		listModelCollections,
		type ModelCollectionSummary,
	} from "../../lib/registry/model-collection-api";
	import type { Project } from "../../lib/find";
	import {
		countDecisiveVotes,
		isSamePair,
		latestVotes,
		nextUnratedChallenger,
		rankModelsFromJudgments,
		type LeaderboardSource,
	} from "../../lib/features/quick-compare/workflows/quick-compare/quick-compare-preference-ranking";

	interface Props {
		/** The viewer, to tell their votes from their colleagues'. */
		userId: string;
		orgId: string;
		projectId: string;
		trialId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		canRunQuickCompare?: boolean;
		canCreateBenchmark?: boolean;
		/** Benchmarks are on for the organization: the page has a Dataset test tab. */
		datasetTests?: boolean;
		canReadBenchmarks?: boolean;
		canCreateDataset?: boolean;
		/** The judge this project's latest benchmark used. */
		lastJudgeModelId?: string | null;
		/** Most files, and total size, one comparison may attach (system configuration). */
		attachmentLimits?: AttachmentLimits;
	}

	let {
		userId,
		orgId,
		projectId,
		trialId,
		activeTeamId,
		activeTeamName,
		canRunQuickCompare = false,
		canCreateBenchmark = false,
		datasetTests = false,
		canReadBenchmarks = false,
		canCreateDataset = false,
		lastJudgeModelId = null,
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
	let saveCaseDialog = $state<HTMLDialogElement | null>(null);
	let savingCase = $state(false);
	let savingFinalist = $state(false);
	/** Counts dataset tests started or finished here, so the outcome card reads them again. */
	/** The project's dataset tests and approvals; null until read. */
	let projectTests = $state<ProjectBenchmark[] | null>(null);
	let testsFailed = $state(false);
	let testsSeq = 0;
	async function loadTests() {
		const seq = ++testsSeq;
		testsFailed = false;
		try {
			const list = canReadBenchmarks || canCreateBenchmark ? await listProjectBenchmarks(orgId, projectId) : [];
			if (seq === testsSeq) projectTests = list;
		} catch {
			if (seq === testsSeq) testsFailed = true;
		}
	}
	$effect(() => {
		orgId;
		projectId;
		untrack(() => void loadTests());
	});
	/** The Dataset test tab was opened; it then stays mounted, so a half-filled form survives a look at another tab. */
	let datasetOpened = $state(false);
	/** The watches on the model choice; null until read, or when the viewer can't see drift data. */
	let watching = $state<{ watch: PromptWatchView | null; access: PromptWatchAccess; schedule: DriftScheduleView | null } | null>(null);
	/** "hidden": the viewer may not see drift data. "unavailable": the Watch tab says why. */
	let watchState = $state<"loading" | "ready" | "unavailable" | "hidden">("loading");
	let deleteOpen = $state(false);
	let mobilePane = $state<"left" | "right">("left");
	let reviewRef = $state<ComparisonReview | null>(null);
	let tablistEl = $state<HTMLElement | null>(null);
	/** The tab the viewer is on; set to the default once the comparison has answers. */
	let selectedTab = $state<ComparisonTab | null>(null);
	/** A tab named in the URL when the page opened, e.g. a shared link to #results. */
	const hashTab = typeof window === "undefined" ? null : parseTabHash(window.location.hash);
	let allModels = $state<RegistryModelForMatch[]>([]);
	// svelte-ignore state_referenced_locally
	let modelsLoading = $state(canRunQuickCompare || canCreateBenchmark);
	let selectedModelIds = $state<Set<string>>(new Set());
	let extraInferenceByCatalogId = $state<Map<string, string>>(new Map());
	let retainedInferenceIds = $state<string[]>([]);
	let modelsDirty = $state(false);
	type FlowStep = "prompt" | "models" | "results";
	let flowStep = $state<FlowStep>("results");
	let resultsHeader = $state<HTMLElement | null>(null);
	let rerunEstimate = $state<{
		creditsEstimated: number;
	} | null>(null);
	let credits = $state<LiveCredits | null>(null);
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
		return successfulRunModels(record);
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
	/** Models with nothing to compare, once the run is over. */
	const unansweredModels = $derived(trial?.status === "completed" ? unansweredRunModels(trial) : []);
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
	/** The viewer's own votes steer what they review next; someone who can't vote follows everyone's. */
	const reviewVotes = $derived(
		latestVotes(judgments).filter((vote) => vote.rater === "user" && (!canRunQuickCompare || vote.createdBy === userId)),
	);
	const reviewerRows = $derived(
		rankModelsFromJudgments(successfulModels, reviewVotes, "human"),
	);
	/** The model the others are paired with: the leader among those voted on, since ties can rank an unseen one first. */
	const champId = $derived((reviewerRows.find((row) => row.games > 0) ?? reviewerRows[0])?.inferenceId ?? "");

	const pairProgress = $derived.by(() => {
		if (!champId || successfulModels.length < 2) {
			return { rated: 0, total: 0 };
		}
		const total = successfulModels.length - 1;
		let rated = 0;
		for (const model of successfulModels) {
			if (model.inferenceId === champId) continue;
			const paired = reviewVotes.some((vote) =>
				isSamePair(vote, { leftInferenceId: champId, rightInferenceId: model.inferenceId }));
			if (paired) rated += 1;
		}
		return { rated, total };
	});

	/** The viewer's vote on the pair on screen, as the sides are shown now. */
	const myVote = $derived.by((): VotePreference | null => {
		if (!canRunQuickCompare) return null;
		const vote = reviewVotes.find((item) => isSamePair(item, { leftInferenceId: leftId, rightInferenceId: rightId }));
		if (!vote) return null;
		if (vote.leftInferenceId === leftId || vote.preference === "tie" || vote.preference === "both_poor") return vote.preference;
		return vote.preference === "left" ? "right" : "left";
	});

	const showModelNames = $derived(!blindMode || namesRevealed);

	function outputFor(inferenceId: string) {
		return trial?.outputs.find((o) => o.inferenceId === inferenceId);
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
		const currentChamp = champId;
		const challenger = nextUnratedChallenger(
			successfulModels.map((m) => ({
				inferenceId: m.inferenceId,
				displayName: m.displayName,
			})),
			currentChamp,
			reviewVotes,
			"human",
		);
		showPair(currentChamp, challenger ?? successfulModels.find((m) => m.inferenceId !== currentChamp)?.inferenceId ?? currentChamp);
	}

	/** Puts two answers on screen. Blind review shuffles the sides, so A isn't always the leading model. */
	function showPair(first: string, second: string) {
		const swap = blindMode && Math.random() < 0.5;
		leftId = swap ? second : first;
		rightId = swap ? first : second;
		if (blindMode) namesRevealed = false;
		mobilePane = "left";
		leftStars = 0;
		rightStars = 0;
		focusPane = "none";
	}

	function setBlindMode(on: boolean) {
		blindMode = on;
		namesRevealed = !on;
		focusPane = "none";
		if (!on) return;
		if (pairProgress.rated < pairProgress.total) advanceToNextPair();
		else showPair(leftId, rightId);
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
		if (!canRunQuickCompare && !canCreateBenchmark) return;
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
					rerunEstimate = { creditsEstimated: estimate.creditsEstimated };
				}
			})
			.catch(() => {
				if (!cancelled && count === runModelIds.length) rerunEstimate = null;
			});
		return () => {
			cancelled = true;
		};
	});

	$effect(() => watchCreditBalance(orgId, (next) => (credits = next), projectId));
	const shortOfCredits = $derived(
		credits && rerunEstimate ? creditShortfallText(credits, rerunEstimate.creditsEstimated) : null,
	);

	$effect(() => {
		if (!active) return;
		const stop = watchQuickCompare(orgId, trialId, (record) => {
			trial = record;
			syncPanes(record);
		});
		return () => stop();
	});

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
		busy = true;
		error = null;
		try {
			await deleteQuickCompare(orgId, trialId);
			window.location.href = FIND_ROUTES.projectQuickCompare(projectId);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not delete this comparison";
			busy = false;
			deleteOpen = false;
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
			viewMode = "compare";
			leftId = "";
			rightId = "";
			leftStars = 0;
			rightStars = 0;
			focusPane = "none";
			modelsDirty = false;
			selectedTab = null;
			trial = next;
			void refreshCreditBalance();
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
			void refreshCreditBalance();
		} catch (err) {
			error = err instanceof Error ? err.message : "Cancel failed";
		} finally {
			busy = false;
		}
	}

	/** Saves a vote on the pair on screen, replacing the viewer's earlier one. True when it saved. */
	async function onVote(preference: VotePreference): Promise<boolean> {
		if (!canRunQuickCompare || !trial || !leftId || !rightId || leftId === rightId || busy || winnerBusy) return false;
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
			return true;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save your comparison vote";
			return false;
		} finally {
			busy = false;
		}
	}

	/** Opens the choice dialog, on `inferenceId` from the current run when one is given. */
	function openBestMatchPicker(inferenceId?: string) {
		if (!trial) return;
		error = null;
		const currentRun = runViews.find((run) => run.isCurrent);
		bestMatchChoice = inferenceId && currentRun ? winnerChoiceKey(currentRun.id, inferenceId) : winnerKeyFrom(trial);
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

	async function copyText(text: string) {
		try {
			await navigator.clipboard.writeText(text);
		} catch {
			// Clipboard blocked: nothing to do.
		}
	}

	const matchesLink = $derived({ label: "Model Comparison", href: FIND_ROUTES.projectQuickCompare(projectId) });
	const breadcrumbTrail = $derived([
		matchesLink,
		{ label: "Comparison" },
	]);

	const matchTitle = $derived(trial ? trial.name?.trim() || matchDisplayTitle(trial.prompt) : "Comparison");
	$effect(() => {
		if (trial) document.title = `${matchTitle} — WiseStackAI`;
	});
	const canSaveCase = $derived(canCreateBenchmark && trial?.status === "completed" && flowStep === "results");
	const canCreateBenchmarkDraft = $derived(
		canCreateBenchmark && !!activeTeamId && trial?.status === "completed" && flowStep === "results",
	);
	const canChoose = $derived(canRunQuickCompare && selectableRuns.length > 0);
	const hasNamedChoice = $derived(Boolean(savedWinner && trial?.choice));
	/** Changes when the choice does, so its watches are read again. */
	const choiceKey = $derived(hasNamedChoice ? `${trial?.winnerInferenceId}|${trial?.choice?.chosenAt}` : null);
	const watchCount = $derived(watching?.watch ? watchAttention(watching.watch).length : 0);
	const hasResponses = $derived(trial?.status === "completed" && successfulModels.length > 0);
	const reuseActions = $derived([
		...(canSaveCase ? [{ label: "Save as test case", onclick: openSaveCase }] : []),
		...(hasResponses && showModelNames ? [{ label: "Download results (CSV)", onclick: downloadResults }] : []),
		...(canRunQuickCompare && savedWinner && showModelNames ? [{ label: "Add model to collection", onclick: openCollectionDialog }] : []),
	]);

	const tabs = $derived(
		availableTabs({
			hasResponses,
			successfulCount: successfulModels.length,
			datasetTests,
			canWatch: hasNamedChoice && watchState !== "hidden",
			earlierRunCount: earlierRuns.length,
		}),
	);
	const currentTab = $derived(selectedTab && tabs.includes(selectedTab) ? selectedTab : (tabs[0] ?? null));
	$effect(() => {
		if (currentTab === "dataset") datasetOpened = true;
	});
	/** Scores from this comparison's dataset tests, shown beside its votes. */
	const scores = $derived(trial && projectTests
		? datasetScores(comparisonTests(projectTests, trial._id), trial.models, new Map(allModels.map((model) => [model._id, model.identifier ?? ""])))
		: null);
	const leaderboard = $derived(trial
		? leaderboardRows(rankRows, trial.outputs).map((row) => ({ ...row, dataset: scores?.byModel.get(row.inferenceId) }))
		: []);
	/** The approval the list shows for this comparison, on the model it names. */
	const approvalMark = $derived.by(() => {
		const approval = trial && projectTests ? shownApproval(trial, comparisonApprovals(projectTests).get(trial._id)) : null;
		const model = approval && trial?.models.find((item) =>
			allModels.some((entry) => entry._id === approval.modelId && entry.identifier === item.inferenceId) || item.displayName === approval.modelName);
		return approval && model ? { inferenceId: model.inferenceId, ...APPROVAL_BADGE[approval.status] } : null;
	});
	/** The model approved for this scenario now, when it is among these answers. */
	const currentModelId = $derived.by(() => {
		const approved = trial && projectTests ? currentApprovalFor(projectTests, trial.scenarioId)?.approvedModel : null;
		if (!approved) return null;
		const identifier = allModels.find((model) => model._id === approved.modelId)?.identifier;
		return trial?.models.find((model) => model.inferenceId === identifier || model.displayName === approved.withoutBenchmark?.modelName)?.inferenceId ?? null;
	});
	const currentRow = $derived(leaderboard.find((row) => row.inferenceId === currentModelId) ?? null);
	/** "2 of 5 models meet them, going by one answer each. 1 can't be checked: …" */
	const mustHaveNote = $derived.by(() => {
		if (!trial?.mustHaves) return null;
		const limits = trial.mustHaves;
		const meeting = leaderboard.filter((row) => meetsMustHaves(limits, row)).length;
		const unknown = leaderboard.filter((row) => {
			const checks = checkMustHaves(limits, row);
			return checks.some((check) => check.state === "unknown") && !checks.some((check) => check.state === "over");
		}).length;
		return `${meeting} of ${leaderboard.length} models ${meeting === 1 ? "meets" : "meet"} them, going by one answer each.${unknown > 0 ? ` ${unknown} can't be checked, as cost or speed wasn't measured.` : ""}`;
	});
	/** Results shows only the models inside the must-haves. */
	let onlyMeeting = $state(false);
	/** The leader and the chosen model as the ranking has them, for the outcome card. */
	const leaderRow = $derived(topRanked ? (leaderboard.find((row) => row.inferenceId === topRanked.inferenceId) ?? null) : null);
	const chosenRow = $derived(savedWinner?.run.isCurrent ? (leaderboard.find((row) => row.inferenceId === savedWinner.model.inferenceId) ?? null) : null);
	const showOutcome = $derived(Boolean(savedWinner || canChoose));

	async function loadWatching() {
		try {
			watching = await fetchComparisonWatch(orgId, trialId);
			watchState = "ready";
		} catch (err) {
			watching = null;
			watchState = err instanceof PromptWatchUnavailableError && err.code === "FORBIDDEN" ? "hidden" : "unavailable";
		}
	}

	$effect(() => {
		if (choiceKey) void loadWatching();
	});

	/** A watch was switched, checked or accepted in the Watch tab: keep the outcome card in step. */
	function onWatchChange(watch: PromptWatchView) {
		if (!watching) return;
		watching = { ...watching, watch };
		// The first watch creates the organization's schedule.
		if (!watching.schedule) void loadWatching();
	}

	/** Watches are a tab once there are answers, and a section under the run's progress until then. */
	function showWatch() {
		if (hasResponses) selectTab("watch", true);
		else document.getElementById("comparison-watch")?.scrollIntoView({ block: "start", behavior: "smooth" });
	}

	/** Keeps a model to test on a dataset, or drops it. */
	async function onFinalist(inferenceId: string, finalist: boolean): Promise<boolean> {
		if (!canRunQuickCompare || !trial || savingFinalist) return false;
		savingFinalist = true;
		error = null;
		try {
			trial = await setQuickCompareFinalist(orgId, trialId, inferenceId, finalist);
			return true;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save the finalist";
			return false;
		} finally {
			savingFinalist = false;
		}
	}

	function downloadResults() {
		const url = URL.createObjectURL(new Blob([resultsCsv(leaderboard, unansweredModels)], { type: "text/csv;charset=utf-8" }));
		const link = document.createElement("a");
		link.href = url;
		link.download = `${matchTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "comparison"}-results.csv`;
		link.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}

	function openSaveCase() {
		savingCase = true;
		saveCaseDialog?.showModal();
	}

	function openCollectionDialog() {
		error = null;
		collectionNote = null;
		collectionDialog?.showModal();
	}

	// Pick the opening tab once, when the answers are in; after that the viewer's choice stands.
	$effect(() => {
		if (selectedTab !== null || !hasResponses || tabs.length === 0) return;
		selectedTab = defaultTab(tabs, {
			fromHash: hashTab,
			allPairsRated: pairProgress.total > 0 && pairProgress.rated >= pairProgress.total,
			hasChoice: Boolean(savedWinner),
		});
	});

	function selectTab(tab: ComparisonTab, scrollToTabs = false) {
		selectedTab = tab;
		history.replaceState(history.state, "", `${window.location.pathname}${window.location.search}#${tab}`);
		if (scrollToTabs) tablistEl?.scrollIntoView({ block: "start", behavior: "smooth" });
	}
</script>

{#snippet watchPanel()}
	{#if watchState === "loading"}
		<p class="text-sm text-ink-subtle">Loading watches…</p>
	{:else}
		{#if watching?.schedule && watchOverdue(watching.watch, watching.schedule)}
			<div class="mb-4"><ScheduleLateNotice schedule={watching.schedule} /></div>
		{/if}
		{#key `${choiceKey}|${watchState}`}
			<ChoiceWatchPanel {orgId} quickCompareId={trialId} initial={watching ?? undefined} onchange={onWatchChange} />
		{/key}
	{/if}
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
			<p class="text-sm text-ink-subtle">Loading…</p>
		{:else if error && !trial}
			<div class="card p-4 text-sm text-red-600 dark:text-red-400">{error}</div>
		{:else if trial}
			<div class="scroll-mt-20" bind:this={resultsHeader}>
				<ComparisonHeader
					{trial}
					title={matchTitle}
					runNumber={Math.max(runViews.length, 1)}
					actions={reuseActions}
					canManage={canRunQuickCompare}
					canEdit={flowStep === "results" && canEditPrompt}
					busy={busy || winnerBusy}
					{onCancel}
					onEdit={() => goToStep("prompt")}
					{onArchive}
					onDelete={() => (deleteOpen = true)}
				/>
			</div>
			<ConfirmDialog
				bind:open={deleteOpen}
				title="Delete this comparison?"
				confirmLabel="Delete"
				tone="danger"
				{busy}
				onconfirm={() => void onDelete()}
			>
				{active
					? "The run will be cancelled and the comparison permanently removed."
					: "This permanently removes the prompt, answers, votes and model choice."}
			</ConfirmDialog>

			{#if trial.archivedAt}
				<div class="notice notice--info mb-4 px-4 py-3 text-sm">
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
										{#if attachmentNote}<p role="status" class="mt-2 text-xs text-ink-muted">{attachmentNote}</p>{/if}
									</div>
									{#if trial?.context}
										<p class="form-label mt-4">Context</p>
										<p class="mt-1.5 whitespace-pre-wrap text-sm text-ink-muted">
											{trial.context}
										</p>
									{/if}
									{#if trial?.promptProvenance}
										<p class="mt-2 text-xs text-ink-subtle">{trial.promptProvenance}</p>
									{/if}
								</div>
							</section>
						{/snippet}
						{#snippet asideFooter()}
							{#if !promptDraft.trim()}
								<p class="text-xs text-ink-subtle">Enter a prompt to run again.</p>
							{:else if runModelIds.length === 0}
								<p class="text-xs text-ink-subtle">Select at least one model.</p>
							{:else if rerunEstimate}
								<p class="text-xs text-ink-subtle">
									{rerunEstimate.creditsEstimated}
									{rerunEstimate.creditsEstimated === 1 ? "credit" : "credits"} {#if credits}· {tightestLimitText(credits) ?? `balance ${credits.balance.toLocaleString()}`}{/if}
								</p>
								{#if shortOfCredits}
									<p class="text-xs text-danger" role="status">{shortOfCredits} <CreditAction {orgId} {projectId} needed={rerunEstimate.creditsEstimated} /></p>
								{/if}
							{/if}
							{#if judgments.length > 0}
								<p class="text-xs text-ink-subtle">Voting starts fresh on the new run. This run's votes stay in History.</p>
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
				<p class="mb-3 text-sm text-red-600 dark:text-red-400" role="alert">
					{error}
					{#if isInsufficientCreditsFailure(error)}<CreditAction {orgId} {projectId} needed={rerunEstimate?.creditsEstimated} />{/if}
				</p>
			{:else if trial.errorMessage && !(hasResponses && unansweredModels.length > 0)}
				<p class="mb-3 text-sm text-amber-700 dark:text-amber-300">
					{trial.errorMessage}
					{#if isInsufficientCreditsFailure(trial.errorMessage)}<CreditAction {orgId} {projectId} needed={rerunEstimate?.creditsEstimated} />{/if}
				</p>
			{/if}

			<div class={flowStep === "results" ? "" : "hidden"}>
			{#if canRunQuickCompare}
				<dialog bind:this={bestMatchDialog} aria-labelledby="choose-best-match-title" class="dialog">
					<h2 id="choose-best-match-title" class="section-title">{savedWinner ? "Change model choice" : "Choose a model"}</h2>
					<p class="mt-1 text-sm text-ink-muted">Name the choice after what you will use the model for. Drift checks and watches show this name.</p>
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
							<label class="form-label" for="choice-note">Note <span class="font-normal text-ink-subtle">(optional)</span></label>
							<textarea id="choice-note" class="form-input mt-1.5 resize-y" rows="2" maxlength={CHOICE_NOTE_MAX} bind:value={choiceNote} placeholder="Why this model, e.g. warmest tone at the lowest cost"></textarea>
						</div>
						{#if error}<p role="alert" class="text-sm text-red-600 dark:text-red-400">{error}</p>{/if}
						{#if choiceBlocker && (choiceTouched || bestMatchChoice)}<p class="text-sm text-ink-muted" role="status">{choiceBlocker}</p>{/if}
						<div class="flex justify-end gap-2">
							<button type="button" class="btn" onclick={() => bestMatchDialog?.close()}>Cancel</button>
							<button aria-busy={winnerBusy} type="submit" class="btn btn--primary" disabled={winnerBusy}>{winnerBusy ? "Saving…" : "Save model choice"}</button>
						</div>
					</form>
				</dialog>
				<dialog bind:this={collectionDialog} aria-labelledby="add-best-match-title" class="dialog">
					<h2 id="add-best-match-title" class="section-title">Add {savedWinner?.model.displayName} to a collection</h2>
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
						{#if collectionNote}<p role="status" class="text-sm text-ink-muted">{collectionNote}</p>{/if}
						{#if error}<p role="alert" class="text-sm text-red-600 dark:text-red-400">{error}</p>{/if}
						<div class="flex justify-end gap-2">
							<button type="button" class="btn" onclick={() => collectionDialog?.close()}>Close</button>
							<button aria-busy={collectionBusy} type="submit" class="btn btn--primary" disabled={collectionBusy || (!collectionId && !newCollectionName.trim())}>
								{collectionBusy ? "Adding…" : "Add to collection"}
							</button>
						</div>
					</form>
				</dialog>
			{/if}
				{#if canSaveCase}
					<dialog bind:this={saveCaseDialog} aria-labelledby="save-case-title" class="dialog" onclose={() => (savingCase = false)}>
						{#if savingCase}
							<SaveAsTestCase {orgId} {projectId} matchId={trial._id} suggestedAnswer={suggestedCaseAnswer} hasAttachment={Boolean(trial.attachments?.length)} onclose={() => saveCaseDialog?.close()} />
						{/if}
					</dialog>
				{/if}
				{#if showOutcome}
					<ComparisonOutcome
						{orgId}
						{projectId}
						{trial}
						{savedWinner}
						{canChoose}
						canBenchmark={canCreateBenchmarkDraft}
						leader={leaderRow}
						{chosenRow}
						{currentRow}
						{watching}
						concealed={!showModelNames}
						busy={busy || winnerBusy || collectionBusy}
						benchmarks={projectTests}
						benchmarksFailed={testsFailed}
						{scores}
						onSubmitted={loadTests}
						onChoose={() => openBestMatchPicker()}
						onBenchmark={() => selectTab("dataset", true)}
						onShowWatch={showWatch}
						onReveal={() => (namesRevealed = true)}
					/>
				{/if}
				<ComparisonPromptPanel {orgId} {trial} title={matchTitle} onCopy={copyText} />

				{#if !hasResponses}
					<div class="grid gap-3 md:grid-cols-2">
						{#each trial.models as model}
							{@const out = outputFor(model.inferenceId)}
							<article
								class="panel"
							>
								<h3 class="mb-2 text-sm font-medium">{model.displayName}</h3>
								{#if out?.error}
									<p class="text-sm text-red-600 dark:text-red-400">{out.error}</p>
								{:else if trial.status === "failed" || trial.status === "cancelled"}
									<p class="text-sm text-ink-muted">Did not run</p>
								{:else if trial.status === "completed"}
									<p class="text-sm text-ink-muted">No response recorded.</p>
								{:else}
									<p class="text-sm text-ink-muted">Waiting for output…</p>
								{/if}
							</article>
						{/each}
					</div>
					{#if showModelNames && tabs.includes("watch")}
						<div id="comparison-watch" class="mt-8 scroll-mt-20">{@render watchPanel()}</div>
					{/if}
					{#if showModelNames && earlierRuns.length > 0}
						<div class="mt-8"><ComparisonRunHistory runs={earlierRuns} currentPrompt={trial.prompt} /></div>
					{/if}
				{:else}
					{#if tabs.length > 1}
						<Tabs
							class="mb-5 scroll-mt-20"
							label="Comparison sections"
							idPrefix="comparison"
							tabs={tabs.map((tab) => ({
								id: tab,
								label: COMPARISON_TAB_LABELS[tab],
								count: tab === "review" && pairProgress.total > 1 ? `${pairProgress.rated}/${pairProgress.total}` : tab === "watch" ? (watchCount || null) : tab === "history" ? earlierRuns.length : null,
							}))}
							selected={currentTab}
							onSelect={(tab) => selectTab(tab)}
							bind:tablist={tablistEl}
						/>
					{/if}

					<div id="comparison-panel-review" role={tabs.length > 1 ? "tabpanel" : undefined} aria-labelledby={tabs.length > 1 ? "comparison-tab-review" : undefined} hidden={currentTab !== "review"}>
						<ComparisonReview
							bind:this={reviewRef}
							models={successfulModels}
							outputs={trial.outputs}
							{rankRows}
							unanswered={unansweredModels}
							{myVote}
							{pairProgress}
							canVote={canRunQuickCompare && trial.status === "completed"}
							busy={busy || winnerBusy}
							visible={currentTab === "review" && flowStep === "results"}
							finalistIds={trial.finalistInferenceIds ?? []}
							{savingFinalist}
							{onFinalist}
							bind:leftId
							bind:rightId
							bind:viewMode
							bind:focusPane
							bind:syncScroll
							{blindMode}
							onBlindChange={setBlindMode}
							bind:namesRevealed
							bind:mobilePane
							{onVote}
							onNextPair={advanceToNextPair}
							onShowResults={() => selectTab("results", true)}
						/>
					</div>

					{#if tabs.includes("watch") && (showModelNames || currentTab !== "watch")}
						<!-- Stays mounted so a running check keeps the outcome card up to date. -->
						<div id="comparison-panel-watch" role="tabpanel" aria-labelledby="comparison-tab-watch" hidden={currentTab !== "watch"}>
							{@render watchPanel()}
						</div>
					{/if}
					{#if datasetOpened && tabs.includes("dataset")}
						<!-- During blind review it is only hidden, so a half-filled form and a running test's progress stay. -->
						<div
							id={showModelNames || currentTab !== "dataset" ? "comparison-panel-dataset" : undefined}
							role="tabpanel"
							aria-labelledby="comparison-tab-dataset"
							hidden={currentTab !== "dataset" || !showModelNames}
						>
							<ComparisonDatasetTest
								{orgId}
								{projectId}
								teamId={trial.teamId || activeTeamId || ""}
								{trial}
								title={trial.choice?.name.trim() || matchTitle}
								{allModels}
								{modelsLoading}
								chosenId={savedWinner?.model.inferenceId}
								leaderId={leaderRow?.inferenceId}
								canRun={canCreateBenchmark && !!activeTeamId}
								canReadTests={canReadBenchmarks || canCreateBenchmark}
								{canCreateDataset}
								projectDefaultPrompt={project?.pinnedPrompt ?? null}
								{lastJudgeModelId}
								benchmarks={projectTests}
								{testsFailed}
								{loadTests}
							/>
						</div>
					{/if}
					{#if !showModelNames && currentTab && currentTab !== "review"}
						<div id="comparison-panel-{currentTab}" role="tabpanel" aria-labelledby="comparison-tab-{currentTab}" class="panel border-dashed p-8 text-center">
							<p class="text-sm font-semibold">Hidden during blind review</p>
							<p class="mt-1 text-sm text-ink-muted">This tab names the models. It opens again once you vote on the pair.</p>
							<button type="button" class="btn btn--secondary btn--sm mt-4" onclick={() => (namesRevealed = true)}>Reveal model names</button>
						</div>
					{:else if currentTab === "results"}
						<div id="comparison-panel-results" role="tabpanel" aria-labelledby="comparison-tab-results">
							<div class="mb-4">
								<MustHavesLine
									limits={trial.mustHaves}
									canEdit={canRunQuickCompare}
									disabled={busy}
									note={mustHaveNote}
									onsave={async (next) => { trial = await setQuickCompareMustHaves(orgId, trialId, next); if (!trial.mustHaves) onlyMeeting = false; }}
								>
									{#if trial.mustHaves}
										<label class="inline-flex min-h-8 items-center gap-2 text-ink-muted">
											<input type="checkbox" class="rounded border-line" bind:checked={onlyMeeting} />
											Only models that meet them
										</label>
									{/if}
								</MustHavesLine>
							</div>
							<ComparisonLeaderboard
								rows={leaderboard}
								mustHaves={trial.mustHaves}
								{onlyMeeting}
								{currentModelId}
								outputs={trial.outputs}
								unanswered={unansweredModels}
								source={leaderboardSource}
								{hasJudgeVotes}
								{hasHumanVotes}
								{decisiveVotes}
								showScore={hasRepeatedComparisons}
								chosenInferenceId={savedWinner?.run.isCurrent ? savedWinner.model.inferenceId : null}
								datasetLabel={scores && scores.byModel.size > 0 ? scores.label : null}
								datasetOthers={scores?.others}
								datasetHref={(score) => FIND_ROUTES.projectBenchmarkRunResults(projectId, score.testId, score.runId)}
								approval={approvalMark}
								canChoose={canRunQuickCompare && trial.status === "completed"}
								finalistIds={trial.finalistInferenceIds ?? []}
								{savingFinalist}
								{onFinalist}
								onTestFinalists={canCreateBenchmarkDraft && datasetTests ? () => selectTab("dataset", true) : undefined}
								onSourceChange={(next) => (selectedScoreSource = next)}
								onCompare={(id) => { selectTab("review"); void reviewRef?.openInCompare(id); }}
								onChoose={(id) => openBestMatchPicker(id)}
								onStartReview={() => selectTab("review")}
							/>
						</div>
					{:else if currentTab === "history"}
						<div id="comparison-panel-history" role="tabpanel" aria-labelledby="comparison-tab-history">
							<ComparisonRunHistory runs={earlierRuns} currentPrompt={trial.prompt} />
						</div>
					{/if}
				{/if}
			</div>
		{/if}
	</ProjectTabPanel>
</FindModelsProjectLayout>
