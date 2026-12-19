<script lang="ts">
	/**
	 * Builds a small dataset from one prompt: the prompt is case 1, and the platform model drafts a few
	 * more cases like it. The person checks the expected answers, then saves.
	 */
	import { onDestroy, onMount } from "svelte";
	import CriteriaEditor from "../CriteriaEditor.svelte";
	import {
		authoredDatasetBlocker,
		caseExpectedMissing,
		caseInputMissing,
		expectedAnswerRequired,
		expectedValueOf,
		runDraftJob,
	} from "../../../lib/datasets/case-authoring";
	import {
		DATASET_TASK_TYPES,
		normalizeCriteria,
		taskTypeUsesCriteria,
		type DatasetTaskType,
	} from "../../../lib/dataset-task-types";
	import type { Sample } from "./types";

	interface Props {
		orgId: string;
		projectId: string;
		prompt: string;
		context?: string;
		defaultName?: string;
		defaultTaskType?: DatasetTaskType;
		onsave: (datasetId: string) => void | Promise<void>;
		oncancel: () => void;
		/** True once cases were drafted or typed and not saved. */
		unsaved?: boolean;
	}

	let { orgId, projectId, prompt, context, defaultName = "", defaultTaskType, onsave, oncancel, unsaved = $bindable(false) }: Props = $props();

	const DRAFT_COUNT = 3;
	/** Matches CREDIT_COSTS.goldenSynthesisPerGolden: drafting is charged per case drafted. */
	const CREDITS_PER_CASE = 2;
	const DRAFT_COST = DRAFT_COUNT * CREDITS_PER_CASE;
	/** What drafting may spend now; null until loaded or when it can't be read. */
	let allowance = $state<{ balance: number; available: number } | null>(null);
	const cannotAfford = $derived(allowance !== null && allowance.available < DRAFT_COST);

	async function loadAllowance() {
		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets/generation-credits`, { credentials: "include" });
			if (res.ok) allowance = (await res.json()) as { balance: number; available: number };
		} catch {
			// The draft request itself still refuses with a clear message.
		}
	}
	const MAX_CASES = 50;
	/** Task types whose cases are plain text in, text out. The rest need files, fields or chunks. */
	const TASK_CHOICES = DATASET_TASK_TYPES.filter((task) =>
		!["document_qa", "field_extraction", "retrieval"].includes(task.id),
	);

	function textCase(input: string, expected = "", from: "prompt" | "draft" | "manual" = "manual"): Sample {
		return {
			id: crypto.randomUUID(),
			kind: "text_generation",
			input,
			...(context ? { context } : {}),
			expected: { type: "equals", value: expected },
			environment: {},
			metadata: from === "manual" ? {} : { source: from === "prompt" ? "quick_compare" : "drafted" },
			tags: [],
		};
	}

	// The panel mounts fresh for each prompt.
	// svelte-ignore state_referenced_locally
	let samples = $state<Sample[]>([textCase(prompt, "", "prompt")]);
	// svelte-ignore state_referenced_locally
	let name = $state(defaultName);
	// svelte-ignore state_referenced_locally
	let taskType = $state<DatasetTaskType>(
		TASK_CHOICES.some((task) => task.id === defaultTaskType) ? defaultTaskType! : "question_answering",
	);
	let description = $state("");
	let criteria = $state<string[]>([]);
	let drafting = $state(false);
	let draftError = $state<string | null>(null);
	let saving = $state(false);
	let saveError = $state<string | null>(null);
	let triedSave = $state(false);
	let stopped = false;
	onDestroy(() => {
		stopped = true;
	});

	const usesCriteria = $derived(taskTypeUsesCriteria(taskType));
	const expectedRequired = $derived(expectedAnswerRequired(taskType));
	const blocker = $derived.by(() => {
		const base = authoredDatasetBlocker({ name, taskType, samples });
		if (base) return base;
		if (usesCriteria && criteria.every((item) => !item.trim()) && samples.some((sample) => caseExpectedMissing(sample, null))) {
			return "Add what a good answer does, or an expected answer on every case.";
		}
		return null;
	});
	$effect(() => {
		unsaved = samples.length > 1 || samples.some((sample) => !!textOf(expectedValueOf(sample)).trim()) || criteria.length > 0;
	});
	const draftedCount = $derived(samples.filter((sample) => sample.metadata.source === "drafted").length);

	function sourceOf(sample: Sample): string | undefined {
		const source = sample.metadata.source;
		return typeof source === "string" ? source : undefined;
	}

	function textOf(value: unknown): string {
		if (value == null) return "";
		return typeof value === "string" ? value : JSON.stringify(value);
	}

	function update(index: number, patch: { input?: string; expected?: string }) {
		samples = samples.map((sample, i) => {
			if (i !== index) return sample;
			return {
				...sample,
				...(patch.input !== undefined ? { input: patch.input } : {}),
				...(patch.expected !== undefined ? { expected: { type: "equals" as const, value: patch.expected } } : {}),
			};
		});
	}

	function remove(index: number) {
		samples = samples.filter((_, i) => i !== index);
	}

	function addCase() {
		samples = [...samples, textCase("")];
	}

	async function draftCases() {
		if (drafting || samples.length >= MAX_CASES) return;
		drafting = true;
		draftError = null;
		try {
			const job = await runDraftJob(
				orgId,
				{
					mode: "draft_cases",
					projectId,
					casePrompt: prompt,
					...(context ? { caseContext: context } : {}),
					caseCount: DRAFT_COUNT,
					taskType,
				},
				{ isStopped: () => stopped, failure: "Could not draft cases." },
			);
			if (stopped) return;
			const drafted = (job.draftSamples ?? []) as Sample[];
			samples = [
				...samples,
				...drafted.slice(0, MAX_CASES - samples.length).map((draft) => textCase(textOf(draft.input), textOf(expectedValueOf(draft)), "draft")),
			];
		} catch (err) {
			if (!stopped) draftError = err instanceof Error ? err.message : "Could not draft cases.";
		} finally {
			drafting = false;
			void loadAllowance();
		}
	}

	onMount(async () => {
		await loadAllowance();
		// Starts drafting at once, unless the org can't pay for it (the hint says why).
		if (!cannotAfford) void draftCases();
	});

	async function save() {
		triedSave = true;
		if (blocker || saving) return;
		saving = true;
		saveError = null;
		try {
			const payload: Record<string, unknown> = {
				name: name.trim(),
				projectId,
				taskType,
				format: "json",
				samples: samples.map((sample) => ({ ...sample, input: textOf(sample.input).trim() })),
			};
			if (description.trim()) payload.description = description.trim();
			if (usesCriteria) {
				const parsed = normalizeCriteria(criteria);
				if ("error" in parsed) throw new Error(parsed.error);
				if (parsed.criteria.length > 0) payload.criteria = parsed.criteria;
			}
			const res = await fetch(`/api/orgs/${orgId}/datasets`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload),
			});
			const created = (await res.json().catch(() => ({}))) as { _id?: string; error?: string };
			if (!res.ok || !created._id) throw new Error(created.error ?? "Could not save the dataset");
			await onsave(created._id);
		} catch (err) {
			saveError = err instanceof Error ? err.message : "Could not save the dataset";
		} finally {
			saving = false;
		}
	}
</script>

<div class="space-y-5">
	<section class="space-y-3" aria-labelledby="prompt-cases-title">
		<div class="flex flex-wrap items-baseline justify-between gap-2">
			<h3 id="prompt-cases-title" class="text-sm font-semibold text-slate-900 dark:text-white">
				Cases <span class="font-normal text-slate-500 dark:text-slate-400">({samples.length})</span>
			</h3>
			<p class="text-xs text-slate-500 dark:text-slate-400">
				{expectedRequired
					? "Each model's answer is compared with the expected answer."
					: "Answers are judged against what a good answer does. Expected answers are optional."}
			</p>
		</div>

		<ol class="space-y-3">
			{#each samples as sample, index (sample.id)}
				{@const source = sourceOf(sample)}
				{@const noInput = triedSave && caseInputMissing(sample)}
				{@const noExpected = (triedSave || source === "quick_compare") && caseExpectedMissing(sample, taskType)}
				<li class="rounded-lg border border-slate-200 p-3 dark:border-gray-700">
					<div class="mb-2 flex items-center justify-between gap-2">
						<p class="text-xs font-medium text-slate-600 dark:text-slate-300">
							Case {index + 1}
							{#if source === "quick_compare"}<span class="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-slate-600 dark:bg-gray-800 dark:text-slate-300">Your prompt</span>{/if}
							{#if source === "drafted"}<span class="ml-1 rounded bg-brand-50 px-1.5 py-0.5 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300">Drafted, check it</span>{/if}
						</p>
						<button type="button" class="btn btn--ghost px-2 text-xs" disabled={samples.length === 1 || saving}
							aria-label="Remove case {index + 1}" onclick={() => remove(index)}>Remove</button>
					</div>
					<div class="grid gap-3 sm:grid-cols-2">
						<div>
							<label class="form-label text-xs" for="case-{sample.id}-input">Input <span class="text-danger">*</span></label>
							<textarea id="case-{sample.id}-input" class="form-input w-full text-sm" rows="4" disabled={saving}
								aria-invalid={noInput || undefined}
								value={textOf(sample.input)}
								oninput={(event) => update(index, { input: event.currentTarget.value })}></textarea>
							{#if noInput}<p class="mt-1 text-xs text-danger">Add the input.</p>{/if}
						</div>
						<div>
							<label class="form-label text-xs" for="case-{sample.id}-expected">
								Expected answer {#if expectedRequired}<span class="text-danger">*</span>{:else}<span class="font-normal text-slate-500">(optional)</span>{/if}
							</label>
							<textarea id="case-{sample.id}-expected" class="form-input w-full text-sm" rows="4" disabled={saving}
								aria-invalid={noExpected || undefined}
								placeholder="The answer a careful expert would give"
								value={textOf(expectedValueOf(sample))}
								oninput={(event) => update(index, { expected: event.currentTarget.value })}></textarea>
							{#if noExpected}<p class="mt-1 text-xs {triedSave ? 'text-danger' : 'text-slate-500 dark:text-slate-400'}">Add the expected answer.</p>{/if}
						</div>
					</div>
				</li>
			{/each}
			{#if drafting}
				{#each Array(DRAFT_COUNT) as _, i (i)}
					<li class="h-28 animate-pulse rounded-lg bg-slate-100 dark:bg-gray-800" aria-hidden="true"></li>
				{/each}
			{/if}
		</ol>

		<div class="flex flex-wrap items-center gap-2" aria-live="polite">
			<button aria-busy={drafting} type="button" class="btn btn--secondary text-sm" disabled={drafting || saving || cannotAfford || samples.length >= MAX_CASES} onclick={draftCases}>
				{drafting ? "Drafting cases…" : draftedCount > 0 || draftError ? `Draft ${DRAFT_COUNT} more` : `Draft ${DRAFT_COUNT} cases`}
			</button>
			<button type="button" class="btn btn--ghost text-sm" disabled={saving || samples.length >= MAX_CASES} onclick={addCase}>Add a case</button>
			{#if drafting}
				<span class="text-xs text-slate-500 dark:text-slate-400">Writing cases like your prompt. This takes a few seconds.</span>
			{:else if cannotAfford}
				<span class="text-xs text-amber-800 dark:text-amber-200">Drafting needs {DRAFT_COST} credits and your organization can spend {allowance?.available.toLocaleString()} right now. Ask an admin to top up or raise the limit.</span>
			{:else}
				<span class="text-xs text-slate-500 dark:text-slate-400">{DRAFT_COST} credits{allowance ? ` · ${allowance.balance.toLocaleString()} left` : ""}</span>
			{/if}
			{#if draftError}<span role="alert" class="text-sm text-danger">Could not draft cases: {draftError} You can still write cases yourself.</span>{/if}
		</div>
	</section>

	<section class="card space-y-4 p-4" aria-labelledby="prompt-dataset-settings">
		<h3 id="prompt-dataset-settings" class="text-sm font-semibold text-slate-900 dark:text-white">Dataset</h3>
		<div class="grid gap-3 sm:grid-cols-2">
			<div>
				<label class="form-label text-xs" for="prompt-dataset-name">Name <span class="text-danger">*</span></label>
				<input id="prompt-dataset-name" class="form-input w-full text-sm" maxlength="120" disabled={saving}
					aria-invalid={(triedSave && !name.trim()) || undefined} bind:value={name} />
			</div>
			<div>
				<label class="form-label text-xs" for="prompt-dataset-task">What are you testing? <span class="text-danger">*</span></label>
				<select id="prompt-dataset-task" class="form-input w-full text-sm" disabled={saving} bind:value={taskType}>
					{#each TASK_CHOICES as task (task.id)}<option value={task.id}>{task.label}</option>{/each}
				</select>
				<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">Sets the default metrics for benchmarks that use this dataset.</p>
			</div>
		</div>
		{#if usesCriteria}
			<CriteriaEditor {orgId} {projectId} {taskType} {criteria} disabled={saving} onchange={(next) => (criteria = next)} />
		{/if}
		<details>
			<summary class="cursor-pointer text-sm text-slate-600 dark:text-slate-300">More options</summary>
			<label class="form-label mt-2 text-xs" for="prompt-dataset-description">Description</label>
			<textarea id="prompt-dataset-description" class="form-input w-full text-sm" rows="2" disabled={saving}
				placeholder="Optional" bind:value={description}></textarea>
		</details>
	</section>

	{#if saveError}
		<p role="alert" class="notice notice--danger p-3 text-sm">{saveError}</p>
	{/if}

	<div class="flex flex-wrap items-center justify-end gap-3">
		{#if blocker}<p class="mr-auto text-sm text-slate-600 dark:text-slate-300" role="status">{blocker}</p>{/if}
		<button type="button" class="btn btn--secondary" disabled={saving} onclick={oncancel}>Cancel</button>
		<button aria-busy={saving} type="button" class="btn btn--primary" disabled={saving || drafting} onclick={save}>
			{saving ? "Saving…" : samples.length === 1 ? "Save 1 case and use it" : `Save ${samples.length} cases and use them`}
		</button>
	</div>
</div>
