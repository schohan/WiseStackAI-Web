<script lang="ts">
	/**
	 * Builds a small dataset from one prompt: the prompt is case 1, and the platform model can draft a
	 * few more like it when asked. The person checks the expected answers, then saves.
	 */
	import { onDestroy, onMount, tick } from "svelte";
	import CreditAction from "../../shared/CreditAction.svelte";
	import { refreshCreditBalance, watchCreditBalance } from "../../../lib/features/billing/workflows/accounts/credit-balance-events";
	import { autogrow } from "../../../lib/autogrow";
	import { DraftWaitError, cancelDraftJob, caseExpectedMissing, caseInputMissing, expectedAnswerRequired, runDraftJob } from "../../../lib/datasets/case-authoring";
	import { normalizeCriteria, taskTypeUsesCriteria, type DatasetTaskType } from "../../../lib/dataset-task-types";
	import CriteriaEditor from "../CriteriaEditor.svelte";
	import { expectedText, inputText } from "../record-text";
	import DatasetMetadataForm from "./DatasetMetadataForm.svelte";
	import { DRAFT_COUNT, MAX_CASES, TASK_CHOICES, casesToSave, draftCost, freeName, promptCasesProblem, textCase } from "./prompt-cases";
	import type { PromptCaseSource, Sample } from "./types";

	interface Props {
		orgId: string;
		projectId: string;
		source: PromptCaseSource;
		onsave: (datasetId: string) => void | Promise<void>;
		oncancel: () => void;
		/** True once closing would lose cases or stop a draft. */
		unsaved?: boolean;
		/** True while cases are being drafted. */
		drafting?: boolean;
	}

	let { orgId, projectId, source, onsave, oncancel, unsaved = $bindable(false), drafting = $bindable(false) }: Props = $props();

	// The panel mounts fresh for each prompt, so these only start from `source`.
	// svelte-ignore state_referenced_locally
	const start = source;
	const promptCase = textCase(start.prompt, "", "prompt", start);

	let samples = $state.raw<Sample[]>([promptCase]);
	let removed = $state.raw<ReadonlySet<string>>(new Set());
	let takenNames = $state.raw<string[]>(start.takenNames ?? []);
	let name = $state(freeName(start.datasetName ?? "Cases from my prompt", start.takenNames ?? []));
	let description = $state("");
	let context = $state(start.context ?? "");
	let taskType = $state<DatasetTaskType>(TASK_CHOICES.some((task) => task.id === start.taskType) ? start.taskType! : "question_answering");
	let criteria = $state<string[]>([]);
	let changed = $state(false);

	/** What drafting may spend now; null until loaded or when it can't be read. */
	let allowance = $state<{ balance: number; left: number; available: number } | null>(null);
	/** A draft that is taking long. Checking it again costs nothing more. */
	let waitingJobId = $state<string | null>(null);
	let draftError = $state<string | null>(null);
	let piiWarning = $state<string | null>(null);
	let draftNote = $state("");
	/** The draft under way. Stopping it cancels its job, so it isn't charged. */
	let run: { stopped: boolean } | null = null;

	let saving = $state(false);
	let saveError = $state<string | null>(null);
	let triedSave = $state(false);

	const kept = $derived(samples.filter((sample) => !removed.has(sample.id)));
	const usesCriteria = $derived(taskTypeUsesCriteria(taskType));
	const answerRequired = $derived(expectedAnswerRequired(taskType));
	const nameTaken = $derived(takenNames.includes(name.trim()));
	const problem = $derived(promptCasesProblem({ name, nameTaken, taskType, criteria, samples: kept }));
	/** Fewer than usual when the dataset is nearly full. */
	const draftCount = $derived(Math.max(1, Math.min(DRAFT_COUNT, MAX_CASES - kept.length)));
	const cost = $derived(draftCost(draftCount));
	const cannotAfford = $derived(allowance !== null && allowance.available < cost);
	const files = start.files ?? [];
	const fileNames = files.map((file) => file.name).join(", ");
	/** Drafts follow case 1 as it reads now, or the first case left. */
	const example = $derived(kept.find((sample) => !caseInputMissing(sample)));

	$effect(() => {
		unsaved = changed || drafting || waitingJobId !== null;
	});

	async function loadAllowance() {
		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets/generation-credits?projectId=${projectId}`, { credentials: "include" });
			if (res.ok) allowance = (await res.json()) as { balance: number; left: number; available: number };
		} catch {
			// The draft request itself still refuses with a clear message.
		}
	}
	onMount(() => {
		void loadAllowance();
		return watchCreditBalance(orgId, ({ available }) => {
			if (available !== allowance?.left) void loadAllowance();
		}, projectId);
	});
	onDestroy(() => {
		if (run) run.stopped = true;
		if (waitingJobId) void cancelDraftJob(orgId, waitingJobId);
	});

	async function focusOn(id: string) {
		await tick();
		document.getElementById(id)?.focus();
	}

	function update(id: string, patch: Partial<Pick<Sample, "input" | "expected">>) {
		samples = samples.map((sample) => (sample.id === id ? { ...sample, ...patch } : sample));
		changed = true;
	}

	function setAnswer(id: string, value: string) {
		update(id, { expected: { type: "equals", value } });
	}

	function remove(id: string, yes: boolean) {
		const next = new Set(removed);
		if (yes) next.add(id);
		else next.delete(id);
		removed = next;
		changed = true;
		void focusOn(`${yes ? "undo" : "remove"}-${id}`);
	}

	function addCase() {
		const added = textCase("");
		samples = [...samples, added];
		changed = true;
		void focusOn(`input-${added.id}`);
	}

	async function draftCases(jobId?: string) {
		if (drafting || (!jobId && !example)) return;
		const mine = { stopped: false };
		run = mine;
		drafting = true;
		draftError = null;
		draftNote = "";
		waitingJobId = null;
		try {
			const job = await runDraftJob(
				orgId,
				{
					mode: "draft_cases",
					projectId,
					casePrompt: example ? inputText(example.input, true) : "",
					...(context.trim() ? { caseContext: context } : {}),
					caseCount: draftCount,
					caseExisting: kept.filter((sample) => sample !== example).map((sample) => inputText(sample.input, true)),
					taskType,
				},
				{
					isStopped: () => mine.stopped,
					failure: "No cases came back. Try again.",
					jobId,
					onstart: (started) => (piiWarning = started.piiWarning ?? null),
				},
			);
			if (mine.stopped) return;
			const drafted = ((job.draftSamples ?? []) as Sample[])
				.slice(0, MAX_CASES - kept.length)
				.map((draft) => textCase(inputText(draft.input, true), expectedText(draft.expected, true), "draft"));
			samples = [...samples, ...drafted];
			changed = true;
			draftNote = drafted.length === 1 ? "1 case drafted. Check its answer." : `${drafted.length} cases drafted. Check their answers.`;
		} catch (err) {
			if (mine.stopped) return;
			if (err instanceof DraftWaitError) waitingJobId = err.jobId;
			else draftError = err instanceof Error ? err.message : "Try again.";
		} finally {
			if (run === mine) {
				run = null;
				drafting = false;
				if (!mine.stopped) {
					void loadAllowance();
					void refreshCreditBalance();
				}
			}
		}
	}

	function stopDrafting() {
		if (run) run.stopped = true;
		run = null;
		drafting = false;
		draftNote = "Drafting stopped.";
		void focusOn("draft-cases");
	}

	/** Puts the first thing to fix in view, ready to type. */
	function goToProblem() {
		const at = problem?.at;
		if (!at) return;
		if (at === "name") void focusOn("dataset-name");
		else if (at === "criteria") void focusOn("criteria-title");
		else void focusOn(`${at.field}-${at.id}`);
	}

	async function save() {
		if (saving || drafting) return;
		triedSave = true;
		if (problem) return goToProblem();
		saving = true;
		saveError = null;
		try {
			const payload: Record<string, unknown> = {
				name: name.trim(),
				projectId,
				taskType,
				format: "json",
				samples: casesToSave(kept, context),
				...(kept.some((sample) => sample.files?.length) ? { hasImages: true } : {}),
				...(description.trim() ? { description: description.trim() } : {}),
			};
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
			const created = (await res.json().catch(() => ({}))) as { _id?: string; error?: string; code?: string };
			if (created.code === "DATASET_NAME_CONFLICT") {
				takenNames = [...takenNames, name.trim()];
				return void focusOn("dataset-name");
			}
			if (!res.ok || !created._id) throw new Error(created.error ?? "Could not save the dataset");
			await onsave(created._id);
		} catch (err) {
			saveError = err instanceof Error ? err.message : "Could not save the dataset";
		} finally {
			saving = false;
		}
	}
</script>

<svelte:window onbeforeunload={(event) => { if (unsaved) event.preventDefault(); }} />

<fieldset class="min-w-0 space-y-6" disabled={saving}>
	<legend class="sr-only">Cases from your prompt</legend>
	<div class="space-y-4">
		<DatasetMetadataForm
			{name}
			{description}
			nameError={nameTaken ? "Another dataset in this project has this name." : undefined}
			onNameChange={(value) => { name = value; changed = true; }}
			onDescriptionChange={(value) => { description = value; changed = true; }}
		/>
		<div>
			<label class="form-label" for="prompt-dataset-task">What are you testing? <span class="text-danger">*</span></label>
			<select id="prompt-dataset-task" class="form-select w-full text-sm" aria-describedby="prompt-dataset-task-hint" bind:value={taskType} onchange={() => (changed = true)}>
				{#each TASK_CHOICES as task (task.id)}<option value={task.id}>{task.label}</option>{/each}
			</select>
			<p id="prompt-dataset-task-hint" class="mt-1 text-sm text-ink-subtle">
				{#if usesCriteria}Answers are judged on what a good answer does.
				{:else if taskType === "classification"}Answers are compared with the wording of yours.
				{:else}A judge model checks that answers say the same as yours, in any wording.{/if}
				You can change the scores in the benchmark.
			</p>
		</div>
		{#if usesCriteria}
			<CriteriaEditor {orgId} {projectId} {taskType} {criteria} disabled={saving} onchange={(next) => { criteria = next; changed = true; }} />
		{/if}
		{#if start.context}
			<div>
				<label class="form-label" for="prompt-context">Context sent with every case</label>
				<textarea id="prompt-context" class="form-input max-h-60 w-full resize-none text-sm" rows="1" aria-describedby="prompt-context-hint"
					value={context} use:autogrow={context}
					oninput={(event) => { context = event.currentTarget.value; changed = true; }}></textarea>
				<p id="prompt-context-hint" class="mt-1 text-sm text-ink-subtle">From your comparison. Clear it to send each input on its own.</p>
			</div>
		{/if}
	</div>

	<section aria-labelledby="prompt-cases-title">
		<h3 id="prompt-cases-title" class="section-title">Cases ({kept.length})</h3>
		<ol class="mt-3 divide-y divide-line border-y border-line">
			{#each samples as sample, index (sample.id)}
				{@const input = inputText(sample.input, true)}
				{#if removed.has(sample.id)}
					<li class="flex items-center justify-between gap-2 py-3">
						<p class="min-w-0 truncate text-sm text-ink-subtle">{index + 1} · Removed: {input || "blank case"}</p>
						<button type="button" id="undo-{sample.id}" class="btn btn--ghost btn--sm shrink-0" aria-label="Put back case {index + 1}"
							onclick={() => remove(sample.id, false)}>Undo</button>
					</li>
				{:else}
					{@const answer = expectedText(sample.expected, true)}
					{@const noInput = triedSave && caseInputMissing(sample)}
					{@const noAnswer = triedSave && caseExpectedMissing(sample, taskType)}
					<li class="space-y-3 py-4">
						<div class="flex items-center justify-between gap-2">
							<p class="flex items-center gap-2 text-sm text-ink-subtle">
								Case {index + 1}
								{#if sample.id === promptCase.id}<span class="badge badge--neutral">Your prompt</span>{/if}
								{#if sample.metadata.source === "drafted"}<span class="badge badge--info">Drafted, check it</span>{/if}
							</p>
							<button type="button" id="remove-{sample.id}" class="btn btn--ghost btn--sm shrink-0" aria-label="Remove case {index + 1}"
								onclick={() => remove(sample.id, true)}>Remove</button>
						</div>
						<div>
							<label class="form-label" for="input-{sample.id}">Input <span class="text-danger">*</span></label>
							<textarea id="input-{sample.id}" class="form-input w-full resize-none text-sm" rows="1" value={input} use:autogrow={input}
								aria-invalid={noInput || undefined} aria-describedby={noInput ? `input-${sample.id}-error` : undefined}
								oninput={(event) => update(sample.id, { input: event.currentTarget.value })}></textarea>
							{#if noInput}<p id="input-{sample.id}-error" class="text-error mt-1">Write the input, or remove this case.</p>{/if}
							{#if sample.files?.length}<p class="mt-1 text-sm text-ink-subtle wrap-anywhere">Sent with {fileNames}</p>{/if}
						</div>
						<div>
							<label class="form-label" for="expected-{sample.id}">
								Expected answer {#if answerRequired}<span class="text-danger">*</span>{:else}<span class="font-normal text-ink-subtle">(optional)</span>{/if}
							</label>
							<textarea id="expected-{sample.id}" class="form-input w-full resize-none text-sm" rows="2" value={answer} use:autogrow={answer}
								placeholder="The answer a careful expert would give"
								aria-invalid={noAnswer || undefined} aria-describedby={noAnswer ? `expected-${sample.id}-error` : undefined}
								oninput={(event) => setAnswer(sample.id, event.currentTarget.value)}></textarea>
							{#if noAnswer}<p id="expected-{sample.id}-error" class="text-error mt-1">Write the expected answer.</p>{/if}
							{#if sample.id === promptCase.id && start.answer && !answer.trim()}
								<button type="button" class="link mt-1 text-left text-sm" onclick={() => { setAnswer(sample.id, start.answer!.text); void focusOn(`expected-${sample.id}`); }}>
									Use the answer you picked, from {start.answer.modelName}
								</button>
							{/if}
						</div>
					</li>
				{/if}
			{/each}
		</ol>

		<div class="mt-3 space-y-2">
			<div class="flex flex-wrap items-center gap-2">
				<button type="button" id="draft-cases" class="btn btn--secondary btn--sm" aria-busy={drafting}
					disabled={drafting || !example || cannotAfford || kept.length >= MAX_CASES} onclick={() => void draftCases()}>
					{drafting ? "Drafting cases…" : `Draft ${draftCount} more ${draftCount === 1 ? "case" : "cases"} · ${cost} credits`}
				</button>
				{#if drafting}
					<button type="button" class="btn btn--ghost btn--sm" onclick={stopDrafting}>Stop</button>
				{/if}
				<button type="button" class="btn btn--ghost btn--sm" disabled={kept.length >= MAX_CASES} onclick={addCase}>Add a case</button>
			</div>
			<p class="text-sm text-ink-subtle">
				{#if cannotAfford}
					Drafting needs {cost} credits and you can spend {allowance?.available.toLocaleString()} right now. <CreditAction {orgId} {projectId} needed={cost} newTab />
				{:else if kept.length >= MAX_CASES}
					A dataset made here can have {MAX_CASES} cases.
				{:else}
					A model writes cases like your first one.{files.length > 0 ? ` They won't have ${files.length === 1 ? "its file" : "its files"}, so check that they make sense without ${files.length === 1 ? "it" : "them"}.` : ""}{allowance ? ` ${allowance.left.toLocaleString()} credits left.` : ""}
				{/if}
			</p>
			<p class="text-sm text-ink-muted" role="status">{drafting ? "Writing cases. You're charged when they're ready." : draftNote}</p>
			{#if waitingJobId}
				<div class="notice notice--warning" role="alert">
					Drafting is taking longer than usual.
					<button type="button" class="link" onclick={() => void draftCases(waitingJobId!)}>Check again</button>
					It's the same draft, so you won't pay twice.
				</div>
			{/if}
			{#if draftError}<div class="notice notice--danger" role="alert">Could not draft cases: {draftError}</div>{/if}
			{#if piiWarning}<div class="notice notice--warning" role="status">
					The prompt, context or cases hold personal data: {piiWarning}. It was sent to the drafting model.
				</div>{/if}
		</div>
	</section>
</fieldset>

<div class="drawer-footer">
	{#if saveError}<div class="notice notice--danger" role="alert">{saveError}</div>{/if}
	<div class="flex flex-wrap items-center justify-end gap-3">
		<p class="mr-auto text-sm {triedSave && problem ? 'text-error' : 'text-ink-subtle'}" role="status">{drafting ? "Wait for the drafts, or stop them, to save." : (problem?.text ?? "")}</p>
		<button type="button" class="btn btn--secondary" disabled={saving} onclick={oncancel}>Cancel</button>
		<button type="button" class="btn btn--primary" aria-busy={saving} disabled={saving || drafting} onclick={save}>
			{saving ? "Saving…" : kept.length === 1 ? "Save 1 case and use it" : `Save ${kept.length} cases and use them`}
		</button>
	</div>
</div>
