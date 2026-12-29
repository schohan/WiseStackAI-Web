<script lang="ts">
	/** Everything a run can be set to: scores and judge, cases, answers per case, prompt, limits, advanced. One `<section>` each, for a divided card. */
	import type { Snippet } from "svelte";
	import ChoiceCard from "../../../../components/ui/ChoiceCard.svelte";
	import type { RegistryModelForMatch } from "../../../find/scenario-model-match";
	import { estimateBenchmarkCredits, evalChecksFromMetrics } from "../../billing/workflows/accounts/credit-costs";
	import { metricUsesJudge } from "../workflows/runs/benchmark.schema";
	import type { CaseRunFacts } from "../workflows/runs/dataset-run-facts";
	import type { RunControlId } from "../workflows/runs/run-controls";
	import { QUICK_CHECK_CASES, RUN_PROFILES, applyRunProfile, casesToRun, detectRunProfile } from "../workflows/runs/run-profile";
	import BenchmarkJudgePicker from "./BenchmarkJudgePicker.svelte";
	import BenchmarkMetricsChecklist from "./BenchmarkMetricsChecklist.svelte";
	import BenchmarkPromptPicker from "./BenchmarkPromptPicker.svelte";
	import BenchmarkRunConfig from "./BenchmarkRunConfig.svelte";
	import type { DatasetFacts } from "./dataset-facts";
	import { benchmarkMetricLabel } from "./metric-labels";
	import type { LimitProblems, PromptChoice, RunConfigDraft } from "./run-settings";

	interface Props {
		orgId: string;
		projectId: string;
		/** What the dataset version holds. */
		dataset: DatasetFacts;
		/** The same for the cases this run sends. */
		facts: CaseRunFacts | null;
		/** Cases in the dataset version. */
		sampleCount: number;
		/** The models compared, by catalog id. */
		modelIds: ReadonlySet<string>;
		selectedMetrics: string[];
		judgeChoices: RegistryModelForMatch[];
		judgesLoading?: boolean;
		judgeModelId: string;
		/** Why the judge was picked, until the person picks one. */
		judgeReason: string | null;
		/** The judge of the copied benchmark can't be used any more. */
		copiedJudgeUnavailable?: boolean;
		runConfig: RunConfigDraft;
		promptChoice: PromptChoice;
		projectDefaultPrompt?: PromptChoice;
		promptProblem: string | null;
		latencyText: string;
		perRequestText: string;
		limitProblems: LimitProblems;
		/** Advanced settings that can't be used as typed. */
		controlProblems: Partial<Record<RunControlId, string>>;
		advancedOpen: boolean;
		disabled?: boolean;
		/** The person changed something. */
		onedit?: () => void;
		/** Shown above the scores. */
		notices?: Snippet;
	}

	let {
		orgId,
		projectId,
		dataset,
		facts,
		sampleCount,
		modelIds,
		selectedMetrics = $bindable(),
		judgeChoices,
		judgesLoading = false,
		judgeModelId = $bindable(),
		judgeReason = $bindable(),
		copiedJudgeUnavailable = false,
		runConfig = $bindable(),
		promptChoice = $bindable(),
		projectDefaultPrompt = null,
		promptProblem = $bindable(),
		latencyText = $bindable(),
		perRequestText = $bindable(),
		limitProblems,
		controlProblems = $bindable(),
		advancedOpen = $bindable(),
		disabled = false,
		onedit = () => {},
		notices,
	}: Props = $props();

	const uid = $props.id();
	const needsJudge = $derived(selectedMetrics.some((metric) => metricUsesJudge(metric)));
	const runCases = $derived(casesToRun(sampleCount, runConfig.caseLimit));
	const isQuickCheck = $derived(runConfig.caseLimit !== undefined && runCases < sampleCount);
	const runProfile = $derived(detectRunProfile(runConfig));
	const advancedSummary = $derived(
		[
			runConfig.temperature !== undefined ? `temperature ${runConfig.temperature}` : null,
			runConfig.seed !== undefined ? `seed ${runConfig.seed}` : null,
			runConfig.parameters?.max_tokens ? `answers up to ${runConfig.parameters.max_tokens} tokens` : null,
			runConfig.budget?.maxCostUsd !== undefined ? `$${runConfig.budget.maxCostUsd} per answer` : null,
		].filter(Boolean).join(", "),
	);
	const caseCount = (count: number) => `${count.toLocaleString()} ${count === 1 ? "case" : "cases"}`;

	/** What a choice would cost, with everything else as it is. */
	function creditsFor(change: { cases?: number; runs?: number }): string {
		const credits = estimateBenchmarkCredits(modelIds.size, change.cases ?? runCases, evalChecksFromMetrics(selectedMetrics), {
			runsPerSample: change.runs ?? Math.max(1, runConfig.runsPerSample || 1),
		});
		return `${credits.toLocaleString()} credits`;
	}

	function setRunSize(quick: boolean) {
		onedit();
		const { caseLimit: _limit, ...rest } = runConfig;
		runConfig = quick ? { ...rest, caseLimit: QUICK_CHECK_CASES } : rest;
	}

	function setRunProfile(profile: (typeof RUN_PROFILES)[number]["id"]) {
		onedit();
		runConfig = applyRunProfile(profile, runConfig);
	}
</script>

{#snippet limit(id: string, label: string, value: string, problem: string | null, set: (text: string) => void)}
	<div>
		<label class="form-label" for={id}>{label}</label>
		<input {id} type="text" inputmode="decimal" class="form-input mt-1" placeholder="No limit" {value} {disabled}
			aria-invalid={problem ? "true" : undefined} aria-describedby={problem ? `${id}-error` : undefined}
			oninput={(event) => {
				set(event.currentTarget.value);
				onedit();
			}} />
		{#if problem}<p id="{id}-error" class="text-error mt-1">{problem}</p>{/if}
	</div>
{/snippet}

<section class="space-y-5">
	{@render notices?.()}
	<BenchmarkMetricsChecklist
		suggestedMetrics={dataset.suggestedMetrics}
		taskKinds={dataset.taskKinds}
		includeRetrieverMetrics={dataset.includeRetrieverMetrics}
		blocked={facts?.blockedMetrics}
		bind:selectedMetrics
		onchange={onedit}
		{disabled}
	/>
	{#if needsJudge}
		<BenchmarkJudgePicker
			models={judgeChoices}
			loading={judgesLoading}
			value={judgeModelId}
			candidateIds={modelIds}
			reason={judgeReason}
			scores={selectedMetrics.filter(metricUsesJudge).map(benchmarkMetricLabel)}
			copiedUnavailable={copiedJudgeUnavailable}
			{disabled}
			onchange={(id) => {
				judgeModelId = id;
				judgeReason = null;
				onedit();
			}}
		/>
	{/if}
</section>

<section class="space-y-5">
	{#if sampleCount <= QUICK_CHECK_CASES}
		<div>
			<h3 class="card-title">How many cases</h3>
			<p class="mt-1 text-sm text-ink-muted">All {caseCount(sampleCount)}.</p>
		</div>
	{:else}
		<fieldset>
			<legend class="card-title mb-2">How many cases</legend>
			<div class="grid gap-2 sm:grid-cols-2">
				<ChoiceCard name="run-size-{uid}" title="Quick check" fact={creditsFor({ cases: QUICK_CHECK_CASES })}
					detail="The first {QUICK_CHECK_CASES} cases, for a first look." checked={isQuickCheck} {disabled} onchange={() => setRunSize(true)} />
				<ChoiceCard name="run-size-{uid}" title="Full run" fact={creditsFor({ cases: sampleCount })}
					detail="All {caseCount(sampleCount)}. Use this for a decision." checked={!isQuickCheck} {disabled} onchange={() => setRunSize(false)} />
			</div>
		</fieldset>
	{/if}
	<fieldset>
		<legend class="card-title mb-2">Answers per case</legend>
		<div class="grid gap-2 sm:grid-cols-2">
			{#each RUN_PROFILES as profile (profile.id)}
				<ChoiceCard name="run-profile-{uid}" title={profile.label} fact={creditsFor({ runs: profile.runs })} detail={profile.detail}
					checked={runProfile === profile.id} {disabled} onchange={() => setRunProfile(profile.id)} />
			{/each}
		</div>
		{#if runProfile === "custom"}
			<p class="mt-2 text-xs text-ink-subtle">
				Your own: {runConfig.runsPerSample || 1} per case{runConfig.temperature !== undefined ? ` at temperature ${runConfig.temperature}` : ""}, set under Advanced.
			</p>
		{/if}
	</fieldset>
</section>

<section>
	<BenchmarkPromptPicker
		{orgId}
		{projectId}
		value={promptChoice}
		projectDefault={projectDefaultPrompt}
		slots={facts}
		{disabled}
		onchange={(choice) => {
			promptChoice = choice;
			onedit();
		}}
		onproblem={(problem) => (promptProblem = problem)}
	/>
</section>

<section>
	<fieldset>
		<legend class="card-title">Must-haves <span class="font-normal text-ink-subtle">(optional)</span></legend>
		<p class="mt-1 mb-3 text-xs text-ink-subtle">The most a model may take or cost. Models over these still run and get scores. They just aren't recommended.</p>
		<div class="grid gap-3 sm:grid-cols-2">
			{@render limit("limit-latency", "Average latency (ms)", latencyText, limitProblems.latency, (text) => (latencyText = text))}
			{@render limit("limit-per-request", "Cost per request (USD)", perRequestText, limitProblems.perRequest, (text) => (perRequestText = text))}
		</div>
	</fieldset>
</section>

<details bind:open={advancedOpen}>
	<summary class="card-title cursor-pointer">
		Advanced
		<span class="text-sm font-normal text-ink-subtle">{advancedSummary}</span>
	</summary>
	<div class="mt-4">
		<BenchmarkRunConfig
			config={runConfig}
			{disabled}
			onproblems={(problems) => (controlProblems = problems)}
			onchange={(config) => {
				onedit();
				runConfig = { ...config, runProfile: detectRunProfile(config) };
			}}
		/>
	</div>
</details>
