<script lang="ts">
	/** The last step of a generation: a person checks the questions, and they become a dataset. */
	import { onDestroy, tick, untrack } from "svelte";
	import { refreshCreditBalance } from "../../../lib/features/billing/workflows/accounts/credit-balance-events";
	import { autogrow } from "../../../lib/autogrow";
	import { estimateSynthesisCredits } from "../../../lib/features/billing/workflows/accounts/credit-costs";
	import {
		applyReviewEdits,
		REVIEW_TEXT_MAX,
		UNANSWERABLE_REFERENCE,
		type ReviewEdit,
	} from "../../../lib/features/golden-synthesis/workflows/synthesis/review-edits";
	import ConfirmDialog from "../../ui/ConfirmDialog.svelte";
	import { expectedText, inputText } from "../record-text";
	import DatasetMetadataForm from "./DatasetMetadataForm.svelte";
	import { ReviewKeeper, type KeepReply, type KeepState } from "./review-keeper";
	import {
		filterOptions,
		hasNoAnswer,
		isBlankQuestion,
		matchesFilter,
		reviewProblem,
		splitPassages,
		type ReviewFilter,
		type ReviewState,
	} from "./synthesis-review";
	import type { Sample } from "./types";

	interface Props {
		/** `/api/orgs/…/synthesis-jobs/…` */
		jobUrl: string;
		drafts: Sample[];
		review: ReviewState;
		datasetName: string;
		modelLabel: string | null;
		/** Credits the organization has left; null when unknown. */
		balance: number | null;
		/** True while closing would lose a change the server doesn't have. */
		unsaved?: boolean;
		onsave: (datasetId?: string) => void;
		/** Closes the panel, asking first when something would be lost. */
		onclose: () => void;
		/** The generation is gone. */
		ondiscarded: () => void;
		/** Loads the questions again, after they were changed somewhere else. */
		onreload: () => void;
	}

	let {
		jobUrl, drafts, review, datasetName, modelLabel, balance,
		unsaved = $bindable(false), onsave, onclose, ondiscarded, onreload,
	}: Props = $props();

	const PAGE = 25;

	// Mounted once per loaded job, so the first values are the ones to edit.
	const start = untrack(() => ({ drafts, review, name: datasetName }));
	let samples = $state.raw<Sample[]>(start.drafts);
	let removedIds = $state.raw<string[]>(start.review.removedIds);
	let name = $state(start.name);
	let description = $state(start.review.description);
	let nameTaken = $state(start.review.nameTaken);

	let keepState = $state<KeepState>("kept");
	let keepError = $state<string>();
	let changed = $state(false);
	let saving = $state(false);
	let saveError = $state<string | null>(null);
	let askDiscard = $state(false);
	let discarding = $state(false);

	let filter = $state<ReviewFilter>("all");
	let source = $state("");
	let shown = $state(PAGE);
	/** Which questions the filter found when it was chosen, so one doesn't vanish while it is being fixed. */
	let found = $state.raw<string[] | null>(null);
	/** The answer each question had before it was marked as one that can't be answered. */
	const answersBefore = new Map<string, string>();

	async function send(body: object, leaving: boolean): Promise<KeepReply> {
		const res = await fetch(jobUrl, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
			keepalive: leaving,
		});
		const data = (await res.json().catch(() => ({}))) as { revision?: number; nameTaken?: boolean; error?: string; code?: string };
		if (data.code === "REVIEW_CONFLICT") return { conflict: true };
		if (!res.ok || data.revision === undefined) return { error: res.status === 400 ? (data.error ?? "") : "" };
		return { revision: data.revision, nameTaken: data.nameTaken === true };
	}

	const keeper = new ReviewKeeper(start.review.revision, send, (state, detail) => {
		keepState = state;
		keepError = detail.error;
		if (detail.nameTaken !== undefined) nameTaken = detail.nameTaken;
	});

	$effect(() => {
		// Changes still on their way are sent as the panel closes.
		unsaved = keepState === "failed" || keepState === "conflict";
	});
	onDestroy(() => void keeper.flush(true));

	const removed = $derived(new Set(removedIds));
	const kept = $derived(samples.filter((sample) => !removed.has(sample.id)));
	const sources = $derived([...new Set(samples.flatMap((sample) => sample.sourceFile ?? []))]);
	const options = $derived(filterOptions(kept, filter));
	const listed = $derived.by(() => {
		const ids = found && new Set(found);
		return samples
			.map((sample, index) => ({ sample, number: index + 1 }))
			.filter(({ sample }) => (!ids || ids.has(sample.id)) && (!source || sample.sourceFile === source));
	});
	const problem = $derived(reviewProblem({ name, nameTaken, kept }));
	const cost = $derived(
		estimateSynthesisCredits({ contextCount: kept.length, documentCount: review.documentCount, maxGoldensPerContext: 1 }),
	);

	function edit(change: ReviewEdit) {
		({ samples, removedIds } = applyReviewEdits(samples, removedIds, [change]));
		changed = true;
		saveError = null;
		keeper.change({ edits: [change] });
	}

	function rename(value: string) {
		name = value;
		nameTaken = false;
		changed = true;
		saveError = null;
		keeper.change({ name: value });
	}

	function describe(value: string) {
		description = value;
		changed = true;
		keeper.change({ description: value });
	}

	function showFilter(next: ReviewFilter) {
		filter = next;
		found = next === "all" ? null : kept.filter((sample) => matchesFilter(sample, next)).map((sample) => sample.id);
		shown = PAGE;
	}

	async function focusOn(id: string) {
		await tick();
		document.getElementById(id)?.focus();
	}

	function markAnswerable(sample: Sample, answerable: boolean) {
		if (answerable) {
			const answer = answersBefore.get(sample.id) ?? "";
			edit({ id: sample.id, answerable, answer });
			if (!answer) void focusOn(`answer-${sample.id}`);
			return;
		}
		answersBefore.set(sample.id, expectedText(sample.expected, true));
		edit({ id: sample.id, answerable, answer: UNANSWERABLE_REFERENCE });
	}

	function remove(sample: Sample, yes: boolean) {
		edit({ id: sample.id, removed: yes });
		void focusOn(`${yes ? "undo" : "remove"}-${sample.id}`);
	}

	/** Puts the first thing to fix in view, ready to type. */
	async function goToProblem() {
		if (!problem?.at) return;
		if (problem.at === "name") return focusOn("dataset-name");
		const { id } = problem.at;
		if (!listed.some(({ sample }) => sample.id === id)) {
			source = "";
			showFilter("all");
		}
		shown = Math.max(shown, listed.findIndex(({ sample }) => sample.id === id) + 1);
		await focusOn(`question-${id}`);
	}

	async function save() {
		if (saving) return;
		if (problem) return void goToProblem();
		saving = true;
		saveError = null;
		try {
			if (!(await keeper.flush())) return;
			// The name is checked again as the last change is kept.
			if (nameTaken) return void focusOn("dataset-name");
			const res = await fetch(`${jobUrl}/commit`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ revision: keeper.revision }),
			});
			const data = (await res.json()) as { datasetId?: string; error?: string; code?: string };
			if (data.code === "REVIEW_CONFLICT") {
				keepState = "conflict";
				return;
			}
			if (data.code === "DATASET_NAME_CONFLICT") {
				nameTaken = true;
				return void focusOn("dataset-name");
			}
			if (!res.ok) throw new Error(data.error ?? "Could not save the dataset");
			void refreshCreditBalance();
			onsave(data.datasetId);
		} catch (err) {
			saveError = err instanceof Error ? err.message : "Could not save the dataset";
		} finally {
			saving = false;
		}
	}

	async function discard() {
		discarding = true;
		saveError = null;
		try {
			const res = await fetch(jobUrl, { method: "DELETE" });
			if (!res.ok) throw new Error();
			ondiscarded();
		} catch {
			saveError = "Could not discard these questions. Try again.";
		} finally {
			discarding = false;
			askDiscard = false;
		}
	}
</script>

<svelte:window onbeforeunload={(event) => { if (keepState !== "kept") event.preventDefault(); }} />

{#snippet passageList(passages: string[], answer: boolean)}
	<ul class="mt-2 space-y-2">
		{#each passages as passage, i (i)}
			<li class="{answer ? 'notice notice--success' : 'rounded-lg border border-line p-3 text-ink-muted'} whitespace-pre-wrap text-sm wrap-anywhere">{passage}</li>
		{/each}
	</ul>
{/snippet}

<div class="space-y-6">
	{#if keepState === "conflict"}
		<div class="notice notice--warning" role="alert">
			These questions were changed in another tab.
			<button type="button" class="link" onclick={onreload}>Load the latest</button> to carry on. Your last change here isn't kept.
		</div>
	{/if}

	<DatasetMetadataForm
		{name}
		{description}
		nameError={nameTaken ? "Another dataset in this project has this name." : undefined}
		onNameChange={rename}
		onDescriptionChange={describe}
	/>

	<section aria-labelledby="review-title">
		<h3 id="review-title" class="section-title">Check the questions ({kept.length})</h3>
		<p class="text-sm text-ink-muted">Fix or remove what isn't right. Benchmarks score models against these answers.</p>
		<p class="mt-1 text-sm text-ink-subtle">
			{#if modelLabel}Written by {modelLabel}.{/if}
			{#if samples.length < review.requestedCount}{samples.length} of {review.requestedCount} questions were written.{/if}
		</p>

		{#if sources.length > 1 || options.length > 1}
			<div class="mt-3 flex flex-wrap gap-3">
				{#if options.length > 1}
					<div class="max-w-full"><select class="form-select text-sm" aria-label="Show questions" value={filter}
						onchange={(event) => showFilter(event.currentTarget.value as ReviewFilter)}>
						{#each options as option (option.id)}<option value={option.id}>{option.label}</option>{/each}
					</select></div>
				{/if}
				{#if sources.length > 1}
					<div class="max-w-full"><select class="form-select text-sm" aria-label="Document" bind:value={source} onchange={() => (shown = PAGE)}>
						<option value="">All documents</option>
						{#each sources as file (file)}<option value={file}>{file}</option>{/each}
					</select></div>
				{/if}
			</div>
		{/if}

		<ol class="mt-3 divide-y divide-line border-y border-line">
			{#each listed.slice(0, shown) as { sample, number } (sample.id)}
				{#if removed.has(sample.id)}
					<li class="flex items-center justify-between gap-2 py-3">
						<p class="min-w-0 truncate text-sm text-ink-subtle">{number} · Removed: {inputText(sample.input) || "blank question"}</p>
						<button type="button" id="undo-{sample.id}" class="btn btn--ghost btn--sm shrink-0" aria-label="Put back question {number}"
							onclick={() => remove(sample, false)}>Undo</button>
					</li>
				{:else}
					{@const passages = splitPassages(sample)}
					{@const question = inputText(sample.input, true)}
					{@const answer = expectedText(sample.expected, true)}
					{@const blank = isBlankQuestion(sample)}
					<li class="space-y-3 py-4">
						<div class="flex items-center justify-between gap-2">
							<p class="flex min-w-0 items-center gap-2 text-sm text-ink-subtle">
								<span class="min-w-0 truncate">{number}{sample.sourceFile ? ` · ${sample.sourceFile}` : ""}</span>
								{#if matchesFilter(sample, "multi_hop")}<span class="badge badge--neutral shrink-0">Needs two passages</span>{/if}
							</p>
							<button type="button" id="remove-{sample.id}" class="btn btn--ghost btn--sm shrink-0" aria-label="Remove question {number}"
								onclick={() => remove(sample, true)}>Remove</button>
						</div>
						<div>
							<label class="form-label" for="question-{sample.id}">Question</label>
							<textarea id="question-{sample.id}" class="form-input w-full resize-none text-sm" rows="1" maxlength={REVIEW_TEXT_MAX} value={question} use:autogrow={question}
								aria-invalid={blank} aria-describedby={blank ? `question-${sample.id}-error` : undefined}
								oninput={(event) => edit({ id: sample.id, question: event.currentTarget.value })}></textarea>
							{#if blank}<p id="question-{sample.id}-error" class="text-error mt-1">Write the question, or remove it.</p>{/if}
						</div>
						<div>
							<label class="form-label" for="answer-{sample.id}">Expected answer</label>
							<textarea id="answer-{sample.id}" class="form-input w-full resize-none text-sm" rows="1" maxlength={REVIEW_TEXT_MAX} value={answer} use:autogrow={answer}
								aria-describedby={hasNoAnswer(sample) ? `answer-${sample.id}-note` : undefined}
								oninput={(event) => edit({ id: sample.id, answer: event.currentTarget.value })}></textarea>
							{#if hasNoAnswer(sample)}
								<p id="answer-{sample.id}-note" class="mt-1 text-sm text-ink-subtle">Without an answer, scores that compare answers skip this question.</p>
							{/if}
						</div>
						<label class="flex items-center gap-2 text-sm text-ink">
							<input type="checkbox" checked={sample.answerable === false}
								onchange={(event) => markAnswerable(sample, !event.currentTarget.checked)} />
							Its passages can't answer this
						</label>
						{#if passages.answer.length > 0}
							<div>
								<p class="text-sm text-ink-muted">{passages.answer.length === 1 ? "The passage with the answer" : "The passages with the answer"}</p>
								{@render passageList(passages.answer, true)}
							</div>
						{/if}
						{#if passages.others.length > 0}
							<details class="text-sm">
								<summary class="cursor-pointer text-ink-muted">
									{passages.others.length}{passages.answer.length > 0 ? " other" : ""} {passages.others.length === 1 ? "passage" : "passages"} the model sees
								</summary>
								{@render passageList(passages.others, false)}
							</details>
						{/if}
					</li>
				{/if}
			{:else}
				<li class="py-4 text-sm text-ink-muted">No questions here.</li>
			{/each}
		</ol>
		{#if listed.length > shown}
			<button type="button" class="btn btn--secondary btn--sm mt-3" onclick={() => (shown += PAGE)}>
				Show {Math.min(PAGE, listed.length - shown)} more
			</button>
		{/if}
	</section>
</div>

<div class="drawer-footer">
	{#if saveError}
		<div class="notice notice--danger"><p role="alert">{saveError}</p></div>
	{/if}
	<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
		<p class={balance !== null && cost > balance ? "text-error" : "text-ink-muted"}>
			{cost.toLocaleString()} credits when you save{balance !== null ? ` · ${balance.toLocaleString()} left` : ""}
		</p>
		<p class="text-ink-subtle" role="status">
			{#if problem}{problem.text}
			{:else if keepState === "failed"}
				<span class="text-error">{keepError ?? "Your last change isn't kept."}</span>
				<button type="button" class="link" onclick={() => void keeper.flush()}>Try again</button>
			{:else if keepState === "keeping"}Keeping your changes…
			{:else if keepState === "kept" && changed}Changes kept. You can close this and come back.
			{/if}
		</p>
	</div>
	<div class="flex flex-wrap items-center gap-3">
		<button type="button" class="btn btn--ghost mr-auto" disabled={saving} onclick={() => (askDiscard = true)}>Discard</button>
		<button type="button" class="btn btn--secondary" disabled={saving} onclick={onclose}>Close</button>
		<button type="button" class="btn btn--primary" aria-busy={saving} disabled={saving || keepState === "conflict"} onclick={save}>
			{saving ? "Saving…" : "Save dataset"}
		</button>
	</div>
</div>

<ConfirmDialog bind:open={askDiscard} title="Discard these questions?" confirmLabel="Discard" tone="danger" busy={discarding} onconfirm={discard}>
	All {samples.length} generated questions and your changes to them will be gone. You won't be charged.
</ConfirmDialog>
