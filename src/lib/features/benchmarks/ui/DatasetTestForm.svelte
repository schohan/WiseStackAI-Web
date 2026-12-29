<script lang="ts">
	/**
	 * Sets up and starts a dataset test: scenario, dataset, scoring, then run. The page around it brings the
	 * models and makes the test. Used by a comparison's Dataset test tab and by "Start with a dataset".
	 */
	import { onMount, tick, untrack, type Snippet } from "svelte";
	import CreditAction from "../../../../components/shared/CreditAction.svelte";
	import { selectReadyDatasetVersion, type DatasetDisplay } from "../../../../components/datasets/dataset-display";
	import { scoringSentence } from "../../../comparison-dataset-test";
	import type { ModelAccess } from "../../../find/model-access";
	import { fetchModelAccess } from "../../../find/model-access-api";
	import { listBenchmarkScenarios } from "../../../find/scenario-api";
	import { datasetFitsScenario } from "../../../find/scenario-fit";
	import type { RegistryModelForMatch } from "../../../find/scenario-model-match";
	import type { BenchmarkScenarioSummary } from "../../../find/types";
	import { mustHavesText } from "../../../must-haves";
	import { modelReadsImages } from "../../../model-image-input";
	import { watchCreditBalance, type LiveCredits } from "../../billing/workflows/accounts/credit-balance-events";
	import { estimateBenchmarkCredits, evalChecksFromMetrics } from "../../billing/workflows/accounts/credit-costs";
	import { creditShortfallText } from "../../billing/workflows/accounts/credit-limit-view";
	import { isInsufficientCreditsFailure } from "../workflows/runs/benchmark-failure-message";
	import { JUDGE_PROMPT_TEMPLATE_ID, metricUsesJudge, type BenchmarkSourceMatch } from "../workflows/runs/benchmark.schema";
	import type { RunControlId } from "../workflows/runs/run-controls";
	import { casesToRun } from "../workflows/runs/run-profile";
	import { TICKET_ROUTING_SCENARIO_ID } from "../workflows/runs/ticket-routing";
	import BenchmarkDatasetChecks from "./BenchmarkDatasetChecks.svelte";
	import BenchmarkDatasetPicker from "./BenchmarkDatasetPicker.svelte";
	import BenchmarkRunSettings from "./BenchmarkRunSettings.svelte";
	import { NO_DATASET_FACTS, fetchDatasetFacts, saveDatasetReviewed, scorableMetrics, type DatasetFacts } from "./dataset-facts";
	import { scoresForDataset } from "./dataset-scores";
	import { shortlistWithoutImageInput } from "./dataset-test-start";
	import { allowedJudges, startingJudge } from "./judge-choice";
	import { benchmarkMetricLabel } from "./metric-labels";
	import { readLimits, runBlocker, type DatasetTestSetup, type PromptChoice, type RunBlocker, type RunConfigDraft } from "./run-settings";

	interface Props {
		orgId: string;
		projectId: string;
		/** The catalog. */
		allModels: RegistryModelForMatch[];
		modelsLoading: boolean;
		/** The models to test, by catalog id. */
		modelIds: ReadonlySet<string>;
		/** What to say while there is none, and the element that fixes it. */
		noModels: RunBlocker;
		scenarioId: string;
		/** The comparison already says what the models are for. */
		scenarioFixed?: boolean;
		/** Names a dataset made from the comparison's prompt. */
		title: string;
		matchPrompt?: BenchmarkSourceMatch;
		/** The page already shows that prompt. */
		promptOnPage?: boolean;
		promptChoice: PromptChoice;
		promptLoading?: boolean;
		/** What each case is sent with, in words. */
		promptText: string;
		projectDefaultPrompt?: PromptChoice;
		canCreateDataset?: boolean;
		/** The judge this project's latest dataset test used. */
		lastJudgeModelId?: string | null;
		/** A setup to go on from. */
		saved?: Partial<DatasetTestSetup>;
		/** True while the test is being made. */
		busy?: boolean;
		/** Models above everything, for a page that starts from them. */
		leading?: Snippet;
		/** Models after the dataset, for a page that starts from that. */
		models?: Snippet;
		/** More to set, under the scoring. */
		more?: Snippet;
		settingsLabel?: string;
		onremovemodels: (ids: ReadonlySet<string>) => void;
		/** Makes the test and runs it. What it throws is shown. */
		onrun: (setup: DatasetTestSetup) => Promise<void>;
		/** Keeps the setup without running it. */
		onsave?: (setup: DatasetTestSetup) => Promise<void>;
	}

	let {
		orgId,
		projectId,
		allModels,
		modelsLoading,
		modelIds,
		noModels,
		scenarioId = $bindable(),
		scenarioFixed = false,
		title,
		matchPrompt,
		promptOnPage = false,
		promptChoice = $bindable(),
		promptLoading = false,
		promptText,
		projectDefaultPrompt = null,
		canCreateDataset = false,
		lastJudgeModelId = null,
		saved,
		busy = $bindable(false),
		leading,
		models,
		more,
		settingsLabel = "Change scoring",
		onremovemodels,
		onrun,
		onsave,
	}: Props = $props();

	const uid = $props.id();
	const start = untrack(() => saved ?? {});

	let scenarios = $state<BenchmarkScenarioSummary[] | null>(null);
	let scenariosFailed = $state(false);
	const scenario = $derived(scenarios?.find((item) => item.id === scenarioId) ?? null);
	/** Runs can't call this scenario's models, so there is no dataset or score to choose. */
	const unsupported = $derived(scenario?.runsSupported === false);

	let datasets = $state<DatasetDisplay[]>([]);
	let datasetsLoading = $state(true);
	let datasetsError = $state<string | null>(null);
	let datasetId = $state(start.dataset?.id ?? "");
	let datasetVersion = $state(start.dataset?.version ?? 0);
	const dataset = $derived(datasets.find((item) => item._id === datasetId) ?? null);
	const version = $derived(dataset ? selectReadyDatasetVersion(dataset, datasetVersion) : undefined);
	const sampleCount = $derived(version?.sampleCount ?? 0);
	const savedDatasetGone = $derived(!datasetsLoading && !datasetsError && datasetId !== "" && !version);

	let facts = $state<DatasetFacts>(NO_DATASET_FACTS);
	/** The dataset version and scenario `facts` and the scores are for. */
	let factsKey = $state<string | null>(null);
	let factsState = $state<"loading" | "ready" | "failed">("loading");
	const wantedKey = $derived(version && scenarioId && !unsupported ? `${datasetId}:${datasetVersion}:${scenarioId}` : null);
	const factsReady = $derived(wantedKey !== null && factsKey === wantedKey && factsState === "ready");

	const savedJudge = start.config?.judge;
	/** The setup's own scores stay for the dataset and scenario it was saved with. */
	let savedKey = start.config?.metrics.length && start.dataset ? `${start.dataset.id}:${start.dataset.version}:${start.scenarioId}` : null;
	let selectedMetrics = $state<string[]>(start.config ? [...start.config.metrics] : []);
	let metricsStart: string[] | null = null;
	/** Scores left out when the dataset changed, until the next change. */
	let droppedMetrics = $state<string[]>([]);
	let judgeModelId = $state(savedJudge?.modelId ?? "");
	let judgeReason = $state<string | null>(null);
	let runConfig = $state<RunConfigDraft>(startingConfig());
	let latencyText = $state(start.limits?.maxAvgLatencyMs != null ? String(start.limits.maxAvgLatencyMs) : "");
	let perRequestText = $state(start.limits?.perRequestUsd != null ? String(start.limits.perRequestUsd) : "");
	let controlProblems = $state<Partial<Record<RunControlId, string>>>({});
	let settingsOpen = $state(false);
	let advancedOpen = $state(false);
	let promptProblem = $state<string | null>(null);
	let access = $state<ModelAccess | null>(null);
	let credits = $state<LiveCredits | null>(null);
	let saving = $state(false);
	let error = $state<string | null>(null);

	function startingConfig(): RunConfigDraft {
		if (!start.config) return { runsPerSample: 1 };
		const { metrics: _metrics, judge: _judge, ...rest } = start.config;
		return rest;
	}

	const limits = $derived(readLimits(latencyText, perRequestText));
	const needsJudge = $derived(selectedMetrics.some((metric) => metricUsesJudge(metric)));
	const judgeChoices = $derived(allowedJudges(allModels, access, modelIds));
	const judge = $derived(judgeChoices.find((model) => model._id === judgeModelId) ?? null);
	const runCases = $derived(casesToRun(sampleCount, runConfig.caseLimit));
	const caseFacts = $derived(facts.run ? (runCases < sampleCount ? facts.run.quick : facts.run.all) : null);
	const modelsWithoutImages = $derived(
		facts.needsImages || dataset?.hasImages ? shortlistWithoutImageInput(modelIds, allModels, modelReadsImages) : [],
	);
	const estimate = $derived(
		factsReady && modelIds.size > 0
			? estimateBenchmarkCredits(modelIds.size, runCases, evalChecksFromMetrics(selectedMetrics), { runsPerSample: Math.max(1, runConfig.runsPerSample || 1) })
			: null,
	);
	const shortOfCredits = $derived(estimate !== null && credits ? creditShortfallText(credits, estimate) : null);
	const plural = (count: number, noun: string) => `${count.toLocaleString()} ${noun}${count === 1 ? "" : "s"}`;

	/** The first thing that stops the run. */
	const blocker = $derived.by((): RunBlocker | null => {
		if (modelsLoading) return { message: "Loading the models…" };
		if (allModels.length === 0) return { message: "Couldn't load the models. Reload the page to try again." };
		if (leading && modelIds.size === 0) return noModels;
		if (!scenarioId) return { message: "Say what the models are for.", target: `${uid}-scenario` };
		if (!version) return { message: "Choose a dataset.", target: `${uid}-dataset` };
		if (modelIds.size === 0) return noModels;
		if (factsState === "failed" && factsKey === wantedKey) return { message: "Couldn't check this dataset." };
		if (!factsReady) return { message: "Checking what this dataset can be scored on…" };
		if (promptLoading) return { message: "Loading the prompt…" };
		return runBlocker({
			facts: caseFacts,
			metrics: selectedMetrics,
			modelsWithoutImages: modelsWithoutImages.length,
			judgeMissing: needsJudge && !judge,
			promptProblem,
			limitProblems: limits.problems,
			controlProblems,
		});
	});

	async function loadDatasets() {
		datasetsLoading = true;
		datasetsError = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets?${new URLSearchParams({ projectId })}`);
			if (!res.ok) throw new Error();
			datasets = ((await res.json()) as { datasets: DatasetDisplay[] }).datasets;
			// A link can name a dataset without a version: start with its latest ready one.
			const asked = datasetVersion === 0 ? datasets.find((item) => item._id === datasetId) : undefined;
			if (asked) selectDataset(asked);
		} catch {
			datasetsError = "Couldn't load this project's datasets.";
		} finally {
			datasetsLoading = false;
		}
	}

	function selectDataset(next: DatasetDisplay, wanted?: number) {
		const selection = selectReadyDatasetVersion(next, wanted);
		datasetId = selection ? next._id : "";
		datasetVersion = selection?.version ?? 0;
		droppedMetrics = [];
		error = null;
	}

	async function onImported(imported: DatasetDisplay) {
		await loadDatasets();
		if (!datasets.some((item) => item._id === imported._id)) datasets = [...datasets, imported];
		selectDataset(datasets.find((item) => item._id === imported._id) ?? imported);
	}

	/** Reads the dataset, then settles its scores. A reply that lands after another was chosen is ignored. */
	async function loadFacts(key: string) {
		factsKey = key;
		factsState = "loading";
		facts = NO_DATASET_FACTS;
		try {
			const loaded = await fetchDatasetFacts(orgId, datasetId, datasetVersion);
			if (factsKey !== key) return;
			facts = loaded;
			const scores = scoresForDataset({ selected: selectedMetrics, previousStart: metricsStart, scenarioMetrics: scenario?.evalMetrics, ...scorableMetrics(loaded) });
			metricsStart = scores.start;
			if (key !== savedKey) {
				selectedMetrics = scores.metrics;
				droppedMetrics = scores.dropped;
			}
			factsState = "ready";
		} catch {
			if (factsKey === key) factsState = "failed";
		}
	}

	$effect(() => {
		const key = wantedKey;
		// The scenario decides the first scores, so wait for its list.
		if (!key || !scenarios || factsKey === key) return;
		untrack(() => void loadFacts(key));
	});

	$effect(() => {
		if (!needsJudge || judgeChoices.length === 0) return;
		// A judge picked for them is picked again once it is also being tested.
		if (judge && !(judgeReason !== null && modelIds.has(judgeModelId))) return;
		// A saved judge that can't be used any more is for the person to replace.
		if (savedJudge && !judgeChoices.some((model) => model._id === savedJudge.modelId)) {
			judgeModelId = "";
			return;
		}
		const pick = startingJudge(judgeChoices, modelIds, lastJudgeModelId);
		judgeModelId = pick?.model._id ?? "";
		judgeReason = pick?.reason ?? null;
	});

	async function loadScenarios() {
		scenariosFailed = false;
		try {
			scenarios = await listBenchmarkScenarios(orgId);
		} catch {
			scenariosFailed = true;
		}
	}

	onMount(() => {
		void loadDatasets();
		void loadScenarios();
		void fetchModelAccess(orgId).then((next) => (access = next));
		return watchCreditBalance(orgId, (next) => (credits = next), projectId);
	});

	async function markReviewed() {
		const id = datasetId;
		try {
			await saveDatasetReviewed(orgId, id);
			if (datasetId === id) facts = { ...facts, reviewed: true };
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not mark the dataset reviewed.";
		}
	}

	async function showBlocker(target: string) {
		if (["run-", "limit-"].some((prefix) => target.startsWith(prefix)) && target !== "run-images") settingsOpen = true;
		if (target.startsWith("run-") && target.slice(4) in controlProblems) advancedOpen = true;
		await tick();
		const element = document.getElementById(target);
		element?.scrollIntoView({ block: "center" });
		element?.focus({ preventScroll: true });
	}

	function pickScenario(id: string) {
		scenarioId = id;
		savedKey = null;
		// Scores follow the scenario, so they start again for the new one.
		selectedMetrics = [];
		metricsStart = null;
		droppedMetrics = [];
	}

	function currentSetup(): DatasetTestSetup {
		return {
			scenarioId,
			...(dataset && version ? { dataset: { id: datasetId, name: dataset.name, version: datasetVersion } } : {}),
			promptChoice,
			limits: { maxAvgLatencyMs: limits.maxAvgLatencyMs, perRequestUsd: limits.perRequestUsd },
			...(selectedMetrics.length > 0
				? {
						config: {
							metrics: selectedMetrics,
							...runConfig,
							...(needsJudge && judge
								? { judge: { temperature: 0, promptTemplateId: JUDGE_PROMPT_TEMPLATE_ID, ...(savedJudge?.modelId === judge._id ? savedJudge : {}), modelId: judge._id } }
								: {}),
						},
					}
				: {}),
		};
	}

	async function run() {
		if (busy || blocker || shortOfCredits) return;
		busy = true;
		error = null;
		try {
			await onrun(currentSetup());
		} catch (err) {
			error = err instanceof Error ? err.message : "Couldn't start the dataset test. Try again.";
		} finally {
			busy = false;
		}
	}

	async function save() {
		if (busy || !onsave) return;
		busy = true;
		saving = true;
		error = null;
		try {
			await onsave(currentSetup());
		} catch (err) {
			error = err instanceof Error ? err.message : "Couldn't save the setup. Try again.";
		} finally {
			busy = false;
			saving = false;
		}
	}
</script>

<div class="space-y-6">
	{@render leading?.()}

	{#if scenariosFailed}
		<div class="notice notice--danger flex flex-wrap items-center justify-between gap-3">
			<p role="alert">Couldn't load the scenarios.</p>
			<button type="button" class="btn btn--secondary btn--sm" onclick={() => void loadScenarios()}>Retry</button>
		</div>
	{:else if !scenarioFixed}
		<div>
			<label class="card-title" for="{uid}-scenario">What are the models for?</label>
			<p class="mt-1 mb-2 text-sm text-ink-muted">Decides which datasets fit and what to score.</p>
			<select id="{uid}-scenario" class="form-select sm:max-w-lg" disabled={!scenarios || busy} value={scenarioId}
				onchange={(event) => pickScenario(event.currentTarget.value)}>
				<option value="">{scenarios ? "Choose a scenario" : "Loading scenarios…"}</option>
				{#each scenarios ?? [] as item (item.id)}<option value={item.id}>{item.title}</option>{/each}
			</select>
		</div>
	{/if}

	{#if unsupported}
		<p class="notice notice--info" role="status">Dataset tests can't run {scenario?.title} models yet.{onsave ? " You can still save the models you're considering." : " You can still compare their answers here and choose one."}</p>
	{:else if scenarioId}
		<div id="{uid}-dataset" tabindex="-1" class="space-y-3 outline-none">
		{#if scenarioId === TICKET_ROUTING_SCENARIO_ID}
			<p class="text-sm text-ink-muted">
				For exact routing checks, use structured output cases with expected <code>topic</code> and <code>queue</code> strings. Include your routing rules in the input or context.
			</p>
		{/if}
		{#if savedDatasetGone}
			<p role="status" class="notice notice--warning">The dataset version this setup used isn't available. Choose another.</p>
		{/if}
		<BenchmarkDatasetPicker
			{orgId}
			{projectId}
			canCreate={canCreateDataset}
			{matchPrompt}
			{promptOnPage}
			promptDatasetName={title}
			{scenarioId}
			{scenario}
			{datasets}
			loading={datasetsLoading}
			loadError={datasetsError}
			onretry={() => void loadDatasets()}
			selectedDatasetId={datasetId}
			selectedDatasetVersion={datasetVersion}
			onselect={selectDataset}
			onimported={onImported}
		>
			{#snippet checks()}
				<div id="run-images" tabindex="-1" class="outline-none">
					<BenchmarkDatasetChecks
						state={factsState}
						error="Couldn't check this dataset, so its scores aren't chosen yet."
						mismatch={scenario && dataset && !datasetFitsScenario(dataset, scenario) ? scenario.title : null}
						personalData={version?.piiStatus === "findings"}
						warnings={facts.warnings}
						reviewed={facts.reviewed}
						{modelsWithoutImages}
						disabled={busy}
						onretry={() => (factsKey = null)}
						onreviewed={() => void markReviewed()}
						onremovemodels={() => onremovemodels(new Set(modelsWithoutImages.map((model) => model._id)))}
					/>
				</div>
			{/snippet}
		</BenchmarkDatasetPicker>
		</div>
	{/if}

	{@render models?.()}

	{#if factsReady}
		<div class="card">
			<div class="space-y-1 p-4 text-sm text-ink-muted">
				<p><span class="text-ink">{scoringSentence(selectedMetrics, needsJudge ? (judge?.displayName ?? null) : null)}</span></p>
				{#if droppedMetrics.length > 0}<p>Scores changed to suit {dataset?.name}. Left out: {droppedMetrics.map(benchmarkMetricLabel).join(", ")}.</p>{/if}
				<p>{promptText}</p>
				{#if mustHavesText(limits)}<p>Must-haves: {mustHavesText(limits)}. Models over them still run, but aren't recommended.</p>{/if}
			</div>
			<details class="border-t border-line" bind:open={settingsOpen}>
				<summary class="cursor-pointer px-4 py-3 text-sm font-medium text-ink">{settingsLabel}</summary>
				<div class="divide-y divide-line border-t border-line [&>*]:p-4">
					<BenchmarkRunSettings
						{orgId}
						{projectId}
						dataset={facts}
						facts={caseFacts}
						{sampleCount}
						{modelIds}
						bind:selectedMetrics
						{judgeChoices}
						judgesLoading={modelsLoading}
						bind:judgeModelId
						bind:judgeReason
						copiedJudgeUnavailable={Boolean(savedJudge && judgeChoices.length > 0 && !judgeChoices.some((model) => model._id === savedJudge.modelId))}
						bind:runConfig
						bind:promptChoice
						{projectDefaultPrompt}
						bind:promptProblem
						bind:latencyText
						bind:perRequestText
						limitProblems={limits.problems}
						bind:controlProblems
						bind:advancedOpen
						disabled={busy}
					/>
					{@render more?.()}
				</div>
			</details>
		</div>
	{/if}

	{#if !unsupported || onsave}
		<div class="space-y-3 border-t border-line pt-4">
			{#if error}
				<div class="notice notice--danger" role="alert">
					{error}
					{#if isInsufficientCreditsFailure(error)}<CreditAction {orgId} {projectId} needed={estimate ?? undefined} newTab />{/if}
				</div>
			{:else if shortOfCredits && !blocker}
				<div class="notice notice--warning" role="status">{shortOfCredits} <CreditAction {orgId} {projectId} needed={estimate ?? undefined} newTab /></div>
			{/if}
			<div class="flex flex-wrap items-center justify-between gap-3">
				<p class="min-w-0 text-sm text-ink-muted" aria-live="polite">
					{#if unsupported}
						{modelIds.size === 0 ? noModels.message : plural(modelIds.size, "model")}
					{:else if blocker}
						{blocker.message}
						{#if blocker.target}{@const target = blocker.target}<button type="button" class="link ml-1" onclick={() => void showBlocker(target)}>Show me</button>{/if}
					{:else if estimate !== null}
						<span class="text-ink">{plural(runCases, "case")} × {plural(modelIds.size, "model")}</span>{(runConfig.runsPerSample || 1) > 1 ? ` × ${runConfig.runsPerSample} answers` : ""}, about {plural(estimate, "credit")}
					{/if}
				</p>
				<div class="flex flex-wrap gap-2 max-sm:w-full">
					{#if onsave}
						<button type="button" class="btn {unsupported ? 'btn--primary' : 'btn--secondary'} max-sm:flex-1" onclick={() => void save()} aria-busy={saving} disabled={busy || !scenarioId || modelIds.size === 0}>
							{saving ? "Saving…" : "Save for later"}
						</button>
					{/if}
					{#if !unsupported}
						<button type="button" class="btn btn--primary max-sm:flex-1" onclick={() => void run()} aria-busy={busy && !saving} disabled={busy || blocker !== null || shortOfCredits !== null}>
							{busy && !saving ? "Starting…" : "Run dataset test"}
						</button>
					{/if}
				</div>
			</div>
		</div>
	{/if}
</div>
