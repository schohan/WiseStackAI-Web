<script lang="ts">
	/** The comparison's dataset tests: how each went, and a form that runs the ticked models on a dataset without leaving the page. */
	import { onMount, tick, untrack } from "svelte";
	import {
		comparisonTests,
		datasetTestName,
		promptTakesCases,
		savedPromptOf,
		startingTicks,
		testCandidates,
		type ComparisonTest,
	} from "../../lib/comparison-dataset-test";
	import DatasetTestForm from "../../lib/features/benchmarks/ui/DatasetTestForm.svelte";
	import { createDraftBenchmark, discardBenchmarkDraft, listProjectBenchmarks, startDatasetTest } from "../../lib/features/benchmarks/ui/benchmark-api";
	import { progressPercent, startBenchmarkRunPolling } from "../../lib/features/benchmarks/ui/benchmark-poll";
	import type { DatasetTestSetup, PromptChoice } from "../../lib/features/benchmarks/ui/run-settings";
	import { refreshCreditBalance } from "../../lib/features/billing/workflows/accounts/credit-balance-events";
	import { FIND_ROUTES } from "../../lib/find";
	import type { RegistryModelForMatch } from "../../lib/find/scenario-model-match";
	import type { ProjectBenchmark, ProjectBenchmarkProgress } from "../../lib/find/types";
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
		if (!test.run) return FIND_ROUTES.projectDatasetTestNew(projectId, { benchmarkId: test.id });
		return test.state === "completed"
			? FIND_ROUTES.projectBenchmarkRunResults(projectId, test.id, test.run._id)
			: FIND_ROUTES.projectBenchmarkDetail(projectId, test.id);
	}

	function datasetName(test: ComparisonTest): string | null {
		const name = test.datasetId ? datasetNames.get(test.datasetId) : null;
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

	let scenarioId = $state(untrack(() => trial.scenarioId ?? ""));
	let starting = $state(false);
	/** For the names of the datasets the tests used. */
	let datasetNames = $state<ReadonlyMap<string, string>>(new Map());

	/** The comparison's saved prompt, when it has blanks the cases can fill. */
	let carried = $state<{ templateId: string; version: number; name: string } | null>(null);
	let promptState = $state<"loading" | "carried" | "typed" | "no-blanks" | "unreadable">("loading");
	let promptChoice = $state<PromptChoice>(null);
	const plural = (count: number, noun: string) => `${count.toLocaleString()} ${noun}${count === 1 ? "" : "s"}`;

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

	/** Without the names the tests still show. */
	async function loadDatasetNames() {
		const res = await fetch(`/api/orgs/${orgId}/datasets?${new URLSearchParams({ projectId })}`).catch(() => null);
		if (!res?.ok) return;
		const { datasets } = (await res.json()) as { datasets: { _id: string; name: string }[] };
		datasetNames = new Map(datasets.map((dataset) => [dataset._id, dataset.name]));
	}

	onMount(() => {
		void loadTests();
		void loadDatasetNames();
	});

	function untick(ids: ReadonlySet<string>) {
		picked = ticked.filter((id) => !ids.has(catalog.get(id)?._id ?? ""));
	}

	let headingEl = $state<HTMLElement | null>(null);

	async function run(setup: DatasetTestSetup) {
		if (!setup.dataset || !setup.config) return;
		let draftId: string | null = null;
		try {
			const draft = await createDraftBenchmark(orgId, {
				projectId,
				teamId,
				name: datasetTestName(title, setup.dataset.name),
				scenarioId: setup.scenarioId,
				sourceMatchId: trial._id,
				sourceInferenceIds: chosenModels.map((model) => model.identifier),
				promptChoice: setup.promptChoice,
			});
			draftId = draft._id;
			const gone = draft.sourceMatch?.unavailableModels ?? [];
			if (gone.length > 0) throw new Error(`${gone.join(", ")} can't run any more. Untick ${gone.length === 1 ? "it" : "them"} and try again.`);
			await startDatasetTest(orgId, draftId, setup);
		} catch (err) {
			// Leave no half-made test behind. One that did start is no longer a draft, so this can't remove it.
			if (draftId) await discardBenchmarkDraft(orgId, draftId).catch(() => {});
			formToggled = true;
			await loadTests();
			throw err;
		} finally {
			onchange();
		}
		void refreshCreditBalance();
		await Promise.all([loadTests(), loadDatasetNames()]);
		starting = false;
		formToggled = false;
		await tick();
		headingEl?.scrollIntoView({ block: "center", behavior: "smooth" });
		headingEl?.focus({ preventScroll: true });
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
		<p class="notice notice--info">You can't start a dataset test with your role. Ask a team admin for permission to run dataset tests.</p>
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
		<div role="group" aria-label="New dataset test">
			<DatasetTestForm
				{orgId}
				{projectId}
				{allModels}
				{modelsLoading}
				{modelIds}
				noModels={{ message: "Tick at least one model.", target: `${uid}-models` }}
				bind:scenarioId
				scenarioFixed={Boolean(trial.scenarioId)}
				{title}
				{matchPrompt}
				promptOnPage
				bind:promptChoice
				promptLoading={promptState === "loading"}
				promptText={trial.context ? `${promptSentence} The comparison's context isn't sent; each case brings its own.` : promptSentence}
				{projectDefaultPrompt}
				{canCreateDataset}
				{lastJudgeModelId}
				bind:busy={starting}
				onremovemodels={untick}
				onrun={run}
			>
				{#snippet leading()}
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
				{/snippet}
			</DatasetTestForm>
		</div>
	{/if}
</section>
