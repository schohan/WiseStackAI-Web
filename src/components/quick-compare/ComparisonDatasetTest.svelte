<script lang="ts">
	/** The comparison's dataset tests: how each went, and a form that runs the ticked models on a dataset without leaving the page. */
	import { onMount, tick, untrack } from "svelte";
	import CreditAction from "../shared/CreditAction.svelte";
	import { selectReadyDatasetVersion, type DatasetDisplay } from "../datasets/dataset-display";
	import {
		comparisonTests,
		datasetTestName,
		promptTakesCases,
		savedPromptOf,
		scoringSentence,
		startingTicks,
		testCandidates,
		type ComparisonTest,
	} from "../../lib/comparison-dataset-test";
	import BenchmarkDatasetChecks from "../../lib/features/benchmarks/ui/BenchmarkDatasetChecks.svelte";
	import BenchmarkDatasetPicker from "../../lib/features/benchmarks/ui/BenchmarkDatasetPicker.svelte";
	import BenchmarkRunSettings from "../../lib/features/benchmarks/ui/BenchmarkRunSettings.svelte";
	import { createBenchmarkRun, createDraftBenchmark, discardBenchmarkDraft, listProjectBenchmarks, updateBenchmarkDraft } from "../../lib/features/benchmarks/ui/benchmark-api";
	import { shortlistWithoutImageInput } from "../../lib/features/benchmarks/ui/benchmark-creation-steps";
	import { progressPercent, startBenchmarkRunPolling } from "../../lib/features/benchmarks/ui/benchmark-poll";
	import { NO_DATASET_FACTS, fetchDatasetFacts, saveDatasetReviewed, scorableMetrics, type DatasetFacts } from "../../lib/features/benchmarks/ui/dataset-facts";
	import { scoresForDataset } from "../../lib/features/benchmarks/ui/dataset-scores";
	import { allowedJudges, startingJudge } from "../../lib/features/benchmarks/ui/judge-choice";
	import { readLimits, runBlocker, type PromptChoice, type RunBlocker, type RunConfigDraft } from "../../lib/features/benchmarks/ui/run-settings";
	import { isInsufficientCreditsFailure } from "../../lib/features/benchmarks/workflows/runs/benchmark-failure-message";
	import { JUDGE_PROMPT_TEMPLATE_ID, metricUsesJudge } from "../../lib/features/benchmarks/workflows/runs/benchmark.schema";
	import type { RunControlId } from "../../lib/features/benchmarks/workflows/runs/run-controls";
	import { casesToRun } from "../../lib/features/benchmarks/workflows/runs/run-profile";
	import { refreshCreditBalance, watchCreditBalance, type LiveCredits } from "../../lib/features/billing/workflows/accounts/credit-balance-events";
	import { estimateBenchmarkCredits, evalChecksFromMetrics } from "../../lib/features/billing/workflows/accounts/credit-costs";
	import { creditShortfallText } from "../../lib/features/billing/workflows/accounts/credit-limit-view";
	import { FIND_ROUTES } from "../../lib/find";
	import type { ModelAccess } from "../../lib/find/model-access";
	import { fetchModelAccess } from "../../lib/find/model-access-api";
	import { listBenchmarkScenarios } from "../../lib/find/scenario-api";
	import { datasetFitsScenario } from "../../lib/find/scenario-fit";
	import type { RegistryModelForMatch } from "../../lib/find/scenario-model-match";
	import type { BenchmarkScenarioSummary, ProjectBenchmark, ProjectBenchmarkProgress } from "../../lib/find/types";
	import { modelReadsImages } from "../../lib/model-image-input";
	import { getPromptVersion } from "../../lib/prompt-template-api";
	import type { QuickCompareRecord } from "../../lib/quick-compare-api";

	interface Props {
		orgId: string;
		projectId: string;
		teamId: string;
		trial: QuickCompareRecord;
		/** Names the test, with the dataset. */
		title: string;
		/** The catalog, by which the comparison's models are found. */
		allModels: RegistryModelForMatch[];
		modelsLoading: boolean;
		chosenId?: string | null;
		leaderId?: string | null;
		canRun: boolean;
		canReadTests: boolean;
		canCreateDataset?: boolean;
		projectDefaultPrompt?: PromptChoice;
		/** The judge this project's latest benchmark used. */
		lastJudgeModelId?: string | null;
		/** A test was started or finished. */
		onchange: () => void;
	}

	let {
		orgId,
		projectId,
		teamId,
		trial,
		title,
		allModels,
		modelsLoading,
		chosenId = null,
		leaderId = null,
		canRun,
		canReadTests,
		canCreateDataset = false,
		projectDefaultPrompt = null,
		lastJudgeModelId = null,
		onchange,
	}: Props = $props();

	const uid = $props.id();

	// ── Tests already started ──
	let benchmarks = $state<ProjectBenchmark[] | null>(null);
	let testsFailed = $state(false);
	/** Progress of running tests, by run id. */
	let progress = $state<Record<string, ProjectBenchmarkProgress | undefined>>({});
	const tests = $derived(benchmarks ? comparisonTests(benchmarks, trial._id) : []);
	const runningIds = $derived(tests.flatMap((test) => (test.state === "running" && test.run ? [test.run._id] : [])).join());

	async function loadTests() {
		if (!canReadTests) {
			benchmarks = [];
			return;
		}
		testsFailed = false;
		try {
			benchmarks = await listProjectBenchmarks(orgId, projectId);
		} catch {
			testsFailed = true;
		}
	}

	$effect(() => {
		const stops = runningIds.split(",").filter(Boolean).map((runId) =>
			startBenchmarkRunPolling(orgId, runId, (run) => {
				progress[runId] = run.progress as ProjectBenchmarkProgress | undefined;
				if (run.status === "queued" || run.status === "running") return;
				void loadTests();
				onchange();
			}));
		return () => stops.forEach((stop) => stop());
	});

	const TEST_BADGE: Record<ComparisonTest["state"], { label: string; tone: string }> = {
		draft: { label: "Setup started", tone: "badge--neutral" },
		running: { label: "Running", tone: "badge--info" },
		completed: { label: "Completed", tone: "badge--success" },
		failed: { label: "Failed", tone: "badge--danger" },
		cancelled: { label: "Cancelled", tone: "badge--neutral" },
	};

	function testHref(test: ComparisonTest): string {
		if (!test.run) return FIND_ROUTES.projectBenchmarkNew(projectId, { benchmarkId: test.id });
		return test.state === "completed"
			? FIND_ROUTES.projectBenchmarkRunResults(projectId, test.id, test.run._id)
			: FIND_ROUTES.projectBenchmarkDetail(projectId, test.id);
	}

	function datasetName(test: ComparisonTest): string | null {
		const name = datasets.find((dataset) => dataset._id === test.datasetId)?.name;
		return name ? `${name}${test.datasetVersion ? ` v${test.datasetVersion}` : ""}` : null;
	}

	// ── A new test ──
	/** Null until the person opens or closes it: open when there is no test yet. */
	let formToggled = $state<boolean | null>(null);
	const formOpen = $derived(canRun && (formToggled ?? (benchmarks !== null && tests.length === 0)));

	const candidates = $derived(testCandidates(trial));
	/** Null while the ticks follow the finalists. */
	let picked = $state<string[] | null>(null);
	const ticked = $derived(picked ?? startingTicks(candidates, { chosenId, leaderId }));
	const catalog = $derived(new Map(allModels.map((model) => [model.identifier, model])));
	const chosenModels = $derived(ticked.flatMap((id) => catalog.get(id) ?? []));
	const modelIds = $derived(new Set(chosenModels.map((model) => model._id)));
	const finalists = $derived(candidates.filter((model) => model.finalist));
	const others = $derived(candidates.filter((model) => !model.finalist));

	function tickModel(inferenceId: string, on: boolean) {
		picked = on ? [...ticked, inferenceId] : ticked.filter((id) => id !== inferenceId);
	}

	let scenarios = $state<BenchmarkScenarioSummary[] | null>(null);
	let scenariosFailed = $state(false);
	let pickedScenarioId = $state("");
	const scenarioId = $derived(trial.scenarioId || pickedScenarioId);
	const scenario = $derived(scenarios?.find((item) => item.id === scenarioId) ?? null);
	const unsupported = $derived(scenario?.runsSupported === false);

	let datasets = $state<DatasetDisplay[]>([]);
	let datasetsLoading = $state(true);
	let datasetsError = $state<string | null>(null);
	let datasetId = $state("");
	let datasetVersion = $state(0);
	const dataset = $derived(datasets.find((item) => item._id === datasetId) ?? null);
	const version = $derived(dataset ? selectReadyDatasetVersion(dataset, datasetVersion) : undefined);
	const sampleCount = $derived(version?.sampleCount ?? 0);

	let facts = $state<DatasetFacts>(NO_DATASET_FACTS);
	/** The dataset version and scenario `facts` and the scores are for. */
	let factsKey = $state<string | null>(null);
	let factsState = $state<"loading" | "ready" | "failed">("loading");
	const wantedKey = $derived(version && scenarioId && !unsupported ? `${datasetId}:${datasetVersion}:${scenarioId}` : null);
	const factsReady = $derived(wantedKey !== null && factsKey === wantedKey && factsState === "ready");

	let selectedMetrics = $state<string[]>([]);
	let metricsStart: string[] | null = null;
	let judgeModelId = $state("");
	let judgeReason = $state<string | null>(null);
	let runConfig = $state<RunConfigDraft>({ runsPerSample: 1 });
	let latencyText = $state("");
	let perRequestText = $state("");
	let controlProblems = $state<Partial<Record<RunControlId, string>>>({});
	let settingsOpen = $state(false);
	let advancedOpen = $state(false);
	let access = $state<ModelAccess | null>(null);
	let credits = $state<LiveCredits | null>(null);
	let starting = $state(false);
	let error = $state<string | null>(null);

	/** The comparison's saved prompt, when it has blanks the cases can fill. */
	let carried = $state<{ templateId: string; version: number; name: string } | null>(null);
	let promptState = $state<"loading" | "carried" | "typed" | "no-blanks" | "unreadable">("loading");
	let promptChoice = $state<PromptChoice>(null);
	let promptProblem = $state<string | null>(null);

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
		if (modelIds.size === 0) return { message: "Tick at least one model.", target: `${uid}-models` };
		if (!scenarioId) return { message: "Say what the models are for.", target: `${uid}-scenario` };
		if (!version) return { message: "Choose a dataset." };
		if (factsState === "failed" && factsKey === wantedKey) return { message: "Couldn't check this dataset." };
		if (!factsReady) return { message: "Checking what this dataset can be scored on…" };
		if (promptState === "loading") return { message: "Loading the comparison's prompt…" };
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

	const promptSentence = $derived.by(() => {
		if (promptChoice && carried && promptChoice.templateId === carried.templateId) {
			return promptChoice.version === carried.version
				? `The comparison's prompt, “${carried.name}” v${carried.version}, goes with every case.`
				: `“${carried.name}” v${promptChoice.version} goes with every case. The comparison used v${carried.version}.`;
		}
		if (promptChoice) return "The saved prompt you chose goes with every case.";
		const asIs = "Each case is sent as it is, with no prompt.";
		if (promptState === "typed") return `${asIs} The comparison's prompt was written for one question. To send instructions, choose a saved prompt under Change scoring.`;
		if (promptState === "no-blanks") return `${asIs} The comparison's prompt has no blank, such as {{input}}, for a case to fill.`;
		if (promptState === "unreadable") return `${asIs} The comparison's saved prompt can't be read any more.`;
		return asIs;
	});

	const matchPrompt = $derived.by(() => {
		if (promptState === "loading" || promptState === "carried") return undefined;
		const answer = trial.outputs.find((output) => output.inferenceId === trial.winnerInferenceId)?.text?.trim();
		const modelName = trial.models.find((model) => model.inferenceId === trial.winnerInferenceId)?.displayName;
		return {
			matchId: trial._id,
			prompt: trial.prompt,
			context: trial.context,
			...(trial.attachments?.length ? { attachments: trial.attachments.map(({ fileId, name, mimeType }) => ({ fileId, name, mimeType })) } : {}),
			...(answer && modelName ? { answer: { text: answer, modelName } } : {}),
		};
	});

	async function loadDatasets() {
		datasetsLoading = true;
		datasetsError = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets?${new URLSearchParams({ projectId })}`);
			if (!res.ok) throw new Error();
			datasets = ((await res.json()) as { datasets: DatasetDisplay[] }).datasets;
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
			selectedMetrics = scores.metrics;
			metricsStart = scores.start;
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
		const start = startingJudge(judgeChoices, modelIds, lastJudgeModelId);
		judgeModelId = start?.model._id ?? "";
		judgeReason = start?.reason ?? null;
	});

	async function loadPrompt() {
		const saved = savedPromptOf(trial);
		carried = null;
		promptChoice = null;
		if (!saved) {
			promptState = "typed";
			return;
		}
		promptState = "loading";
		try {
			const prompt = await getPromptVersion(orgId, saved.templateId, saved.version);
			if (promptTakesCases(prompt.body)) {
				carried = { ...saved, name: prompt.name };
				promptChoice = saved;
				promptState = "carried";
			} else promptState = "no-blanks";
		} catch {
			promptState = "unreadable";
		}
	}

	// A rerun can send another prompt.
	const promptKey = $derived(JSON.stringify([savedPromptOf(trial), trial.prompt]));
	$effect(() => {
		promptKey;
		if (canRun) untrack(() => void loadPrompt());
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
		void loadTests();
		void loadDatasets();
		if (!canRun) return;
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

	function untickModelsWithoutImages() {
		const blind = new Set(modelsWithoutImages.map((model) => model.identifier));
		picked = ticked.filter((id) => !blind.has(id));
	}

	async function showBlocker(target: string) {
		if (!target.startsWith(uid) && target !== "run-images") settingsOpen = true;
		if (target.startsWith("run-") && target.slice(4) in controlProblems) advancedOpen = true;
		await tick();
		const element = document.getElementById(target);
		element?.scrollIntoView({ block: "center" });
		element?.focus({ preventScroll: true });
	}

	let headingEl = $state<HTMLElement | null>(null);

	async function run() {
		if (starting || blocker || !dataset || !version) return;
		starting = true;
		error = null;
		let draftId: string | null = null;
		try {
			const draft = await createDraftBenchmark(orgId, {
				projectId,
				teamId,
				name: datasetTestName(title, dataset.name),
				scenarioId,
				sourceMatchId: trial._id,
				sourceInferenceIds: chosenModels.map((model) => model.identifier),
				promptChoice,
			});
			draftId = draft._id;
			const gone = draft.sourceMatch?.unavailableModels ?? [];
			if (gone.length > 0) throw new Error(`${gone.join(", ")} can't run any more. Untick ${gone.length === 1 ? "it" : "them"} and try again.`);
			const config = {
				metrics: selectedMetrics,
				...runConfig,
				...(needsJudge ? { judge: { temperature: 0, promptTemplateId: JUDGE_PROMPT_TEMPLATE_ID, modelId: judgeModelId } } : {}),
			};
			await updateBenchmarkDraft(orgId, draftId, {
				datasetId,
				datasetVersion,
				requirements: {
					maxAvgLatencyMs: limits.maxAvgLatencyMs,
					maxBudget: limits.perRequestUsd != null ? { perRequestUsd: limits.perRequestUsd } : {},
				},
				defaultConfig: config,
			});
			await createBenchmarkRun(orgId, draftId, { trigger: "initial", config });
			void refreshCreditBalance();
			formToggled = false;
			settingsOpen = false;
			await loadTests();
			await tick();
			headingEl?.scrollIntoView({ block: "center", behavior: "smooth" });
			headingEl?.focus({ preventScroll: true });
		} catch (err) {
			error = err instanceof Error ? err.message : "Couldn't start the dataset test. Try again.";
			// Leave no half-made test behind. One that did start is no longer a draft, so this can't remove it.
			if (draftId) await discardBenchmarkDraft(orgId, draftId).catch(() => {});
			await loadTests();
			formToggled = true;
		} finally {
			starting = false;
			onchange();
		}
	}
</script>

{#snippet modelRow(model: (typeof candidates)[number])}
	{@const available = modelsLoading || catalog.has(model.inferenceId)}
	<li>
		<label class="flex items-center gap-3 px-4 py-2.5 text-sm {available ? 'cursor-pointer hover:bg-surface-muted' : 'cursor-not-allowed opacity-60'}">
			<input
				type="checkbox"
				class="rounded border-line"
				checked={available && ticked.includes(model.inferenceId)}
				disabled={!available || starting}
				onchange={(event) => tickModel(model.inferenceId, event.currentTarget.checked)}
			/>
			<span class="min-w-0 flex-1 wrap-anywhere font-medium text-ink">{model.displayName}</span>
			{#if !available}<span class="text-xs text-ink-subtle">Can't run any more</span>
			{:else if model.finalist}<span class="badge badge--info">Finalist</span>{/if}
		</label>
	</li>
{/snippet}

<section class="space-y-6" aria-labelledby="{uid}-title">
	<div class="flex flex-wrap items-end justify-between gap-3">
		<div class="min-w-0">
			<h2 id="{uid}-title" class="section-title outline-none" tabindex="-1" bind:this={headingEl}>Dataset tests</h2>
			<p class="mt-0.5 text-sm text-ink-muted">Run your finalists on many cases and score every answer.</p>
		</div>
		{#if canRun && tests.length > 0}
			<button type="button" class="btn btn--sm {formOpen ? 'btn--ghost' : 'btn--secondary'}" disabled={starting} aria-expanded={formOpen} onclick={() => (formToggled = !formOpen)}>
				{formOpen ? "Close" : "New dataset test"}
			</button>
		{/if}
	</div>

	{#if !canRun}
		<p class="notice notice--info">You can't start a dataset test with your role. Ask a team admin for permission to run benchmarks.</p>
	{/if}

	{#if testsFailed}
		<div class="notice notice--danger flex flex-wrap items-center justify-between gap-3">
			<p role="alert">Couldn't load this comparison's dataset tests.</p>
			<button type="button" class="btn btn--secondary btn--sm" onclick={() => void loadTests()}>Retry</button>
		</div>
	{:else if benchmarks === null}
		<p class="text-sm text-ink-subtle" role="status">Loading dataset tests…</p>
	{:else if tests.length > 0}
		<ul class="space-y-3">
			{#each tests as test (test.id)}
				{@const badge = TEST_BADGE[test.state]}
				{@const percent = test.run ? progressPercent(progress[test.run._id] ?? test.run.progress) : null}
				<li class="card p-4">
					<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
						<div class="min-w-0">
							<div class="flex flex-wrap items-center gap-2">
								<h3 class="card-title">{test.label}</h3>
								<span class="badge {badge.tone}" role="status">{badge.label}</span>
							</div>
							<p class="mt-0.5 wrap-anywhere text-sm text-ink-muted">
								{[
									datasetName(test),
									test.run?.modelSnapshots?.length ? plural(test.run.modelSnapshots.length, "model") : null,
									test.run?.promptSnapshot ? `${test.run.promptSnapshot.name} v${test.run.promptSnapshot.version}` : null,
								].filter(Boolean).join(" · ")}
							</p>
						</div>
						{#if test.run || canRun}
							<a class="btn btn--secondary btn--sm" href={testHref(test)}>
								{test.state === "completed" ? "See full results" : test.state === "draft" ? "Continue setup" : "Open test"}<span class="sr-only">: {test.label}</span>
							</a>
						{/if}
					</div>
					{#if test.state === "running"}
						<div class="mt-3 flex items-center gap-3">
							<div class="meter flex-1" role="progressbar" aria-label="{test.label} progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent ?? 0}>
								<span class="meter-fill" style="width: {percent ?? 0}%"></span>
							</div>
							<span class="text-xs tabular-nums text-ink-muted">{percent ?? 0}%</span>
						</div>
						<p class="mt-1 text-xs text-ink-subtle">You can leave this page. The test keeps running.</p>
					{:else if test.state === "failed" && test.run?.errorMessage}
						<p class="mt-2 wrap-anywhere text-sm text-danger">{test.run.errorMessage}</p>
					{:else if test.rows.length > 0}
						<table class="mt-3 w-full text-left text-sm">
							<thead>
								<tr class="border-b border-line text-xs text-ink-subtle">
									<th scope="col" class="w-10 py-2 font-medium">#</th>
									<th scope="col" class="py-2 font-medium">Model</th>
									<th scope="col" class="py-2 text-right font-medium">{test.scoreLabel ?? "Score"}</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-line">
								{#each test.rows as row (row.modelId)}
									<tr>
										<td class="py-2 tabular-nums text-ink-subtle">{row.rank}</td>
										<td class="py-2 wrap-anywhere font-medium text-ink">{row.name}</td>
										<td class="py-2 text-right tabular-nums">{row.score ?? "—"}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					{/if}
				</li>
			{/each}
		</ul>
	{:else if !canRun && canReadTests}
		<p class="text-sm text-ink-muted">No dataset tests yet.</p>
	{/if}

	{#if formOpen}
		<div class="space-y-6" role="group" aria-label="New dataset test">
			<fieldset id="{uid}-models" tabindex="-1" class="outline-none">
				<legend class="card-title mb-1">Models to test</legend>
				<p class="mb-3 text-sm text-ink-muted">
					{finalists.length > 0 ? "Only the ticked models run." : "Only the ticked models run. Mark finalists in Results or Answers to have them ticked here."}
				</p>
				<div class="card overflow-hidden">
					{#if finalists.length > 0}
						<ul class="divide-y divide-line">{#each finalists as model (model.inferenceId)}{@render modelRow(model)}{/each}</ul>
						{#if others.length > 0}
							<details class="border-t border-line">
								<summary class="cursor-pointer px-4 py-2.5 text-sm text-ink-muted">Add another model from this comparison ({others.length})</summary>
								<ul class="divide-y divide-line border-t border-line">{#each others as model (model.inferenceId)}{@render modelRow(model)}{/each}</ul>
							</details>
						{/if}
					{:else}
						<ul class="divide-y divide-line">{#each others as model (model.inferenceId)}{@render modelRow(model)}{/each}</ul>
					{/if}
				</div>
			</fieldset>

			{#if scenariosFailed}
				<div class="notice notice--danger flex flex-wrap items-center justify-between gap-3">
					<p role="alert">Couldn't load the scenarios.</p>
					<button type="button" class="btn btn--secondary btn--sm" onclick={() => void loadScenarios()}>Retry</button>
				</div>
			{:else if !trial.scenarioId}
				<div>
					<label class="card-title" for="{uid}-scenario">What are the models for?</label>
					<p class="mt-1 mb-2 text-sm text-ink-muted">Decides which datasets fit and what to score.</p>
					<select id="{uid}-scenario" class="form-select sm:max-w-lg" disabled={!scenarios || starting} value={pickedScenarioId}
						onchange={(event) => {
							pickedScenarioId = event.currentTarget.value;
							// Scores follow the scenario, so they start again for the new one.
							selectedMetrics = [];
							metricsStart = null;
						}}>
						<option value="">{scenarios ? "Choose a scenario" : "Loading scenarios…"}</option>
						{#each scenarios ?? [] as item (item.id)}<option value={item.id}>{item.title}</option>{/each}
					</select>
				</div>
			{/if}

			{#if unsupported}
				<p class="notice notice--info" role="status">Dataset tests can't run {scenario?.title} models yet. You can still compare their answers here and choose one.</p>
			{:else if scenarioId}
				<BenchmarkDatasetPicker
					{orgId}
					{projectId}
					canCreate={canCreateDataset}
					{matchPrompt}
					promptOnPage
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
								disabled={starting}
								onretry={() => (factsKey = null)}
								onreviewed={() => void markReviewed()}
								onremovemodels={untickModelsWithoutImages}
							/>
						</div>
					{/snippet}
				</BenchmarkDatasetPicker>
			{/if}

			{#if factsReady}
				<div class="card">
					<div class="space-y-1 p-4 text-sm text-ink-muted">
						<p><span class="text-ink">{scoringSentence(selectedMetrics, needsJudge ? (judge?.displayName ?? null) : null)}</span></p>
						<p>{promptSentence}</p>
						{#if trial.context}<p>The comparison's context isn't sent. Each case brings its own.</p>{/if}
					</div>
					<details class="border-t border-line" bind:open={settingsOpen}>
						<summary class="cursor-pointer px-4 py-3 text-sm font-medium text-ink">Change scoring</summary>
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
								bind:runConfig
								bind:promptChoice
								{projectDefaultPrompt}
								bind:promptProblem
								bind:latencyText
								bind:perRequestText
								limitProblems={limits.problems}
								bind:controlProblems
								bind:advancedOpen
								disabled={starting}
							/>
						</div>
					</details>
				</div>
			{/if}

			{#if !unsupported}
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
							{#if blocker}
								{blocker.message}
								{#if blocker.target}{@const target = blocker.target}<button type="button" class="link ml-1" onclick={() => void showBlocker(target)}>Show me</button>{/if}
							{:else if estimate !== null}
								<span class="text-ink">{plural(runCases, "case")} × {plural(modelIds.size, "model")}</span>{(runConfig.runsPerSample || 1) > 1 ? ` × ${runConfig.runsPerSample} answers` : ""}, about {plural(estimate, "credit")}
							{/if}
						</p>
						<button type="button" class="btn btn--primary max-sm:w-full" onclick={() => void run()} aria-busy={starting} disabled={starting || blocker !== null || shortOfCredits !== null}>
							{starting ? "Starting…" : "Run dataset test"}
						</button>
					</div>
				</div>
			{/if}
		</div>
	{/if}
</section>
