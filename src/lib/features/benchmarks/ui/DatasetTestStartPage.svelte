<script lang="ts">
	/**
	 * "Start with a dataset": a dataset test with no comparison before it, on one page. It also opens a
	 * setup that was started elsewhere: saved for later, copied from another test, or made from an example.
	 */
	import { onMount } from "svelte";
	import ExampleDrawer from "../../../../components/examples/ExampleDrawer.svelte";
	import BenchmarkModelShortlistEditor from "../../../../components/find/BenchmarkModelShortlistEditor.svelte";
	import FindModelsProjectLayout from "../../../../components/find/FindModelsProjectLayout.svelte";
	import ConfirmDialog from "../../../../components/ui/ConfirmDialog.svelte";
	import { datasetTestName } from "../../../comparison-dataset-test";
	import { FIND_ROUTES } from "../../../find";
	import { fetchActiveInferenceModelsForSelection } from "../../../find/inference-model-selection";
	import { fetchProject } from "../../../find/project-api";
	import { quickCompareScenarioCategory } from "../../../find/quick-compare-scenarios";
	import { listBenchmarkScenarios } from "../../../find/scenario-api";
	import type { RegistryModelForMatch } from "../../../find/scenario-model-match";
	import type { SuggestedModel } from "../../../find/suggested-models";
	import type { BenchmarkScenarioSummary, ProjectBenchmark } from "../../../find/types";
	import { fetchQuickComparePreview, listProjectQuickCompares } from "../../../quick-compare-api";
	import { fetchCollectionEvalModels } from "../../../registry/model-collection-api";
	import {
		createDraftBenchmark,
		discardBenchmarkDraft,
		draftFields,
		fetchBenchmarkDefinition,
		startDatasetTest,
		updateBenchmarkDraft,
		updateBenchmarkModelSelection,
	} from "./benchmark-api";
	import { modelsToStartWith } from "./dataset-test-start";
	import DatasetTestForm from "./DatasetTestForm.svelte";
	import type { DatasetTestSetup, PromptChoice } from "./run-settings";

	interface Props {
		orgId: string;
		projectId: string;
		activeTeamId: string;
		activeTeamName?: string;
		canRun: boolean;
		canCreateDataset: boolean;
		canReadComparisons: boolean;
		/** The judge this project's latest dataset test used. */
		lastJudgeModelId?: string | null;
		/** The setup to go on with. */
		benchmarkId?: string;
		/** Start with the models of this collection, or with these. */
		collectionId?: string;
		modelIds?: string[];
		scenarioId?: string;
		/** The dataset version to start with, over the setup's own. */
		dataset?: { id: string; version: number };
	}

	let {
		orgId,
		projectId,
		activeTeamId,
		activeTeamName,
		canRun,
		canCreateDataset,
		canReadComparisons,
		lastJudgeModelId = null,
		benchmarkId,
		collectionId,
		modelIds: askedModelIds = [],
		scenarioId: askedScenarioId = "",
		dataset: askedDataset,
	}: Props = $props();

	const RANKING_SIZE = 200;
	const uid = $props.id();

	let loadState = $state<"loading" | "ready" | "failed">("loading");
	let loadError = $state("");
	let projectName = $state("");
	let projectDefaultPrompt = $state<PromptChoice>(null);
	let draft = $state<ProjectBenchmark | null>(null);
	let allModels = $state<RegistryModelForMatch[]>([]);
	let scenarios = $state<BenchmarkScenarioSummary[]>([]);

	let scenarioId = $state("");
	let promptChoice = $state<PromptChoice>(null);
	let selected = $state<ReadonlySet<string>>(new Set());
	/** Where the starting models came from. Null when they are suggestions, which say so themselves. */
	let modelNote = $state<string | null>(null);
	/** The person or a link picked models, so suggestions leave them alone. */
	let modelsChosen = $state(false);
	let ranking = $state<string[] | null>(null);
	let suggestedIds = $state<string[]>([]);
	/** Saved models that can't run any more. */
	let goneModels = $state<string[]>([]);
	let name = $state("");
	let description = $state("");
	let busy = $state(false);
	let examplesOpen = $state(false);
	let discardOpen = $state(false);
	let discardError = $state<string | null>(null);

	const scenario = $derived(scenarios.find((item) => item.id === scenarioId) ?? null);
	const saved = $derived.by((): Partial<DatasetTestSetup> => {
		const dataset = askedDataset ?? (draft?.datasetId ? { id: draft.datasetId, version: draft.datasetVersion ?? 1 } : null);
		return {
			scenarioId: draft?.scenarioId ?? "",
			...(dataset ? { dataset: { ...dataset, name: "" } } : {}),
			...(draft
				? { limits: { maxAvgLatencyMs: draft.requirements?.maxAvgLatencyMs ?? null, perRequestUsd: draft.requirements?.maxBudget?.perRequestUsd ?? null } }
				: {}),
			...(draft?.defaultConfig ? { config: { ...draft.defaultConfig, runsPerSample: draft.defaultConfig.runsPerSample ?? 1 } } : {}),
		};
	});
	const promptText = $derived(
		!promptChoice
			? "Each case is sent as it is, with no prompt."
			: promptChoice.templateId === projectDefaultPrompt?.templateId && promptChoice.version === projectDefaultPrompt.version
				? "The project's default prompt goes with every case."
				: "The saved prompt you chose goes with every case.",
	);

	async function loadDraft(id: string): Promise<ProjectBenchmark | null> {
		const found = await fetchBenchmarkDefinition(orgId, id);
		if (found.projectId && found.projectId !== projectId) throw new Error("This dataset test belongs to another project.");
		if (found.status === "draft") return found;
		// It has run since the link was made, so its own page is the place to go on.
		window.location.replace(FIND_ROUTES.projectBenchmarkDetail(projectId, found._id));
		return null;
	}

	/** The models to begin with, by what the page was asked for, else by what the project already chose. */
	async function pickStartingModels() {
		const available = new Set(allModels.map((model) => model._id));
		const use = (ids: readonly string[], note: string | null) => {
			selected = new Set(ids);
			modelsChosen = ids.length > 0;
			modelNote = ids.length > 0 ? note : null;
		};
		if (draft) {
			const own = draft.shortlistedModelIds?.length ? draft.shortlistedModelIds : (draft.modelIds ?? []);
			goneModels = [...own.filter((id) => !available.has(id)), ...(draft.sourceMatch?.unavailableModels ?? [])];
			use(own.filter((id) => available.has(id)), null);
			if (own.length > 0) modelsChosen = true;
			return;
		}
		if (collectionId) {
			const { collection, modelIds, unresolvedInferenceIds } = await fetchCollectionEvalModels(orgId, collectionId);
			const usable = modelIds.filter((id) => available.has(id));
			const skipped = modelIds.length - usable.length + (unresolvedInferenceIds?.length ?? 0);
			use(usable, `From the collection “${collection.name}”.${skipped > 0 ? ` ${skipped} can't run and ${skipped === 1 ? "was" : "were"} left out.` : ""}`);
			return;
		}
		const asked = askedModelIds.filter((id) => available.has(id));
		if (asked.length > 0) return use(asked, null);
		if (!canReadComparisons) return;
		const comparisons = await listProjectQuickCompares(orgId, projectId).catch(() => []);
		const { modelIds, source } = modelsToStartWith(comparisons, allModels);
		use(modelIds, source === "chosen" ? "Starting with the models chosen in this project's comparisons." : "Starting with the finalists of this project's latest comparison.");
		if (!scenarioId) scenarioId = comparisons.find((comparison) => comparison.scenarioId)?.scenarioId ?? "";
	}

	async function load() {
		loadState = "loading";
		try {
			const [{ project }, found, models, scenarioList] = await Promise.all([
				fetchProject(orgId, projectId),
				benchmarkId ? loadDraft(benchmarkId) : null,
				fetchActiveInferenceModelsForSelection(),
				listBenchmarkScenarios(orgId).catch(() => []),
			]);
			if (benchmarkId && !found) return;
			projectName = project.name;
			projectDefaultPrompt = project.pinnedPrompt ? { templateId: project.pinnedPrompt.templateId, version: project.pinnedPrompt.version } : null;
			draft = found;
			allModels = models;
			scenarios = scenarioList;
			scenarioId = found?.scenarioId ?? askedScenarioId;
			promptChoice = found ? (found.promptChoice ?? null) : projectDefaultPrompt;
			name = found?.name ?? "";
			description = found?.description ?? "";
			await pickStartingModels();
			loadState = "ready";
		} catch (err) {
			loadError = err instanceof Error ? err.message : "Couldn't load this page.";
			loadState = "failed";
		}
	}

	onMount(() => {
		if (canRun) void load();
	});

	const rankingCategory = $derived(quickCompareScenarioCategory(scenarioId) ?? "text-generation");
	$effect(() => {
		if (loadState !== "ready") return;
		let cancelled = false;
		ranking = null;
		fetchQuickComparePreview(orgId, rankingCategory, RANKING_SIZE)
			.then((result) => { if (!cancelled) ranking = result.models.map((model) => model.inferenceId); })
			.catch(() => { if (!cancelled) ranking = []; });
		return () => { cancelled = true; };
	});

	function onSuggest(models: SuggestedModel[]) {
		suggestedIds = models.map((model) => model.modelId);
		if (!modelsChosen) selected = new Set(suggestedIds);
	}

	function choose(ids: Iterable<string>) {
		modelsChosen = true;
		modelNote = null;
		selected = new Set(ids);
	}

	function useSuggested() {
		modelsChosen = false;
		modelNote = null;
		selected = new Set(suggestedIds);
	}

	/** Makes the draft, or brings the open one up to date. */
	async function keepDraft(setup: DatasetTestSetup): Promise<string> {
		const title = name.trim() || datasetTestName(projectName, setup.dataset?.name ?? scenario?.title ?? "Dataset test");
		let id = draft?._id;
		if (id) await updateBenchmarkDraft(orgId, id, { name: title, description: description.trim() });
		else {
			id = (await createDraftBenchmark(orgId, {
				projectId,
				teamId: activeTeamId,
				name: title,
				description: description.trim() || undefined,
				scenarioId: setup.scenarioId,
				promptChoice: setup.promptChoice,
			}))._id;
		}
		try {
			await updateBenchmarkModelSelection(orgId, id, [...selected]);
		} catch (err) {
			await dropNewDraft(id);
			throw err;
		}
		return id;
	}

	/** Leaves nothing half made behind. A setup that was there before stays. */
	async function dropNewDraft(id: string) {
		if (!draft) await discardBenchmarkDraft(orgId, id).catch(() => {});
	}

	async function run(setup: DatasetTestSetup) {
		const id = await keepDraft(setup);
		try {
			await startDatasetTest(orgId, id, setup, draft?.requirements?.maxBudget?.monthlyUsd);
		} catch (err) {
			await dropNewDraft(id);
			throw err;
		}
		window.location.href = FIND_ROUTES.projectBenchmarkDetail(projectId, id);
	}

	async function save(setup: DatasetTestSetup) {
		const id = await keepDraft(setup);
		try {
			await updateBenchmarkDraft(orgId, id, draftFields(setup, draft?.requirements?.maxBudget?.monthlyUsd));
		} catch (err) {
			await dropNewDraft(id);
			throw err;
		}
		window.location.href = FIND_ROUTES.project(projectId);
	}

	async function discard() {
		if (!draft) return;
		busy = true;
		discardError = null;
		try {
			await discardBenchmarkDraft(orgId, draft._id);
			window.location.href = FIND_ROUTES.project(projectId);
		} catch (err) {
			discardError = err instanceof Error ? err.message : "Couldn't discard this setup.";
			discardOpen = false;
			busy = false;
		}
	}
</script>

<FindModelsProjectLayout
	{orgId}
	{projectId}
	{activeTeamId}
	{activeTeamName}
	{projectName}
	breadcrumbLabel="Start with a dataset"
>
	<header class="page-header mb-6">
		<div class="min-w-0 flex-1">
			<h1 class="page-title wrap-anywhere">{draft?.name || "Start with a dataset"}</h1>
			<p class="page-lede">Send every case to several models and score each answer. No comparison needed first.</p>
			{#if draft?.copiedFrom}
				<p class="mt-1 text-sm text-ink-muted">Copied from {draft.copiedFrom.name}{draft.copiedFrom.runNumber ? `, dataset test ${draft.copiedFrom.runNumber}` : ""}. The original stays as it is.</p>
			{/if}
		</div>
		{#if canRun}
			<div class="flex shrink-0 gap-2">
				{#if draft}<button type="button" class="btn btn--ghost text-sm" disabled={busy} onclick={() => (discardOpen = true)}>Discard</button>{/if}
				{#if !draft}<button type="button" class="btn text-sm" onclick={() => (examplesOpen = true)}>Examples</button>{/if}
			</div>
		{/if}
	</header>

	{#if discardError}<p role="alert" class="notice notice--danger mb-4">{discardError}</p>{/if}

	{#if !canRun}
		<p class="notice notice--info">You can't start a dataset test with your role. Ask a team admin for permission to run dataset tests.</p>
	{:else if loadState === "failed"}
		<div class="notice notice--danger flex flex-wrap items-center justify-between gap-3">
			<p role="alert">{loadError}</p>
			<button type="button" class="btn btn--secondary btn--sm" onclick={() => void load()}>Retry</button>
		</div>
	{:else if loadState === "loading"}
		<p role="status" class="text-sm text-ink-subtle">Loading…</p>
	{:else}
		<DatasetTestForm
			{orgId}
			{projectId}
			{allModels}
			modelsLoading={false}
			modelIds={selected}
			noModels={{ message: "Choose at least one model.", target: `${uid}-models` }}
			bind:scenarioId
			title={name || projectName}
			matchPrompt={draft?.sourceMatch}
			bind:promptChoice
			{promptText}
			{projectDefaultPrompt}
			{canCreateDataset}
			{lastJudgeModelId}
			{saved}
			bind:busy
			settingsLabel="Change scoring, prompt or name"
			onremovemodels={(ids) => choose([...selected].filter((id) => !ids.has(id)))}
			onrun={run}
			onsave={save}
		>
			{#snippet models()}
				<div id="{uid}-models" tabindex="-1" class="space-y-3 outline-none">
					{#if goneModels.length > 0}
						<p role="status" class="notice notice--warning wrap-anywhere">
							{goneModels.length === 1 ? "A saved model isn't" : `${goneModels.length} saved models aren't`} available any more, so {goneModels.length === 1 ? "it was" : "they were"} left out. Choose another if you need one.
						</p>
					{/if}
					{#if modelNote}<p class="text-sm text-ink-muted" role="status">{modelNote}</p>{/if}
					<BenchmarkModelShortlistEditor
						{orgId}
						{activeTeamId}
						{allModels}
						loading={false}
						shortlistedIds={new Set(selected)}
						showRangeFilters
						layout="workflow"
						quickCompareCreation
						purpose="test"
						{ranking}
						{onSuggest}
						onUseSuggested={useSuggested}
						onAdd={(id) => choose([...selected, id])}
						onRemove={(id) => choose([...selected].filter((item) => item !== id))}
						onClear={() => choose([])}
						onMergeSelection={(ids) => choose([...selected, ...ids])}
						onExtraRowsChange={() => {}}
						initialDiscovery={scenario?.discovery ?? null}
					/>
				</div>
			{/snippet}
			{#snippet more()}
				<div class="space-y-4">
					<div>
						<label class="form-label" for="{uid}-name">Name <span class="font-normal text-ink-subtle">(optional)</span></label>
						<input id="{uid}-name" type="text" class="form-input mt-1" bind:value={name} maxlength={120} disabled={busy} placeholder="Without one, the project and the dataset name it" />
					</div>
					<div>
						<label class="form-label" for="{uid}-purpose">What will this decide? <span class="font-normal text-ink-subtle">(optional)</span></label>
						<textarea id="{uid}-purpose" class="form-input mt-1" rows="2" bind:value={description} disabled={busy}></textarea>
					</div>
				</div>
			{/snippet}
		</DatasetTestForm>
	{/if}
</FindModelsProjectLayout>

<ExampleDrawer kind="benchmark" {orgId} {projectId} teamId={activeTeamId} {canRun} open={examplesOpen} onclose={() => (examplesOpen = false)} />
<ConfirmDialog bind:open={discardOpen} title="Discard this setup?" confirmLabel="Discard" tone="danger" {busy} onconfirm={() => void discard()}>
	<p>It has not been run. It is removed for good.</p>
</ConfirmDialog>
