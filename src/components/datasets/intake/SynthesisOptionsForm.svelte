<script lang="ts">
	interface DocumentQaOptions {
		contextChunks: number;
		unanswerableShare: number;
		multiHopShare: number;
	}

	interface Props {
		maxGoldensPerContext: number;
		includeExpectedOutput: boolean;
		onmaxchange: (v: number) => void;
		onincludechange: (v: boolean) => void;
		/** Set when generating from documents: each question comes with passages that don't answer it too. */
		documentQa?: DocumentQaOptions;
		ondocumentqachange?: (v: DocumentQaOptions) => void;
	}

	let { maxGoldensPerContext, includeExpectedOutput, onmaxchange, onincludechange, documentQa, ondocumentqachange }: Props = $props();

	/** Reads a number box when the person leaves it, and shows the value that will be used. */
	function readNumber(input: HTMLInputElement, fallback: number): number {
		const value = input.value.trim() === "" ? Number.NaN : Math.round(Number(input.value));
		const used = Number.isFinite(value) ? Math.min(Number(input.max), Math.max(Number(input.min), value)) : fallback;
		input.value = String(used);
		return used;
	}

	function update(patch: Partial<DocumentQaOptions>) {
		if (documentQa) ondocumentqachange?.({ ...documentQa, ...patch });
	}

	const unanswerable = $derived(documentQa ? Math.round(documentQa.unanswerableShare * 100) : 0);
	const multiHop = $derived(documentQa ? Math.round(documentQa.multiHopShare * 100) : 0);
</script>

{#snippet numberBox(id: string, label: string, hint: string, value: number, min: number, max: number, step: number, onvalue: (value: number) => void)}
	<div>
		<label for={id} class="form-label">{label}</label>
		<div class="w-24">
			<input {id} type="number" {min} {max} {step} class="form-input" aria-describedby="{id}-hint" {value}
				onchange={(event) => onvalue(readNumber(event.currentTarget, value))} />
		</div>
		<p id="{id}-hint" class="mt-1 text-sm text-ink-subtle">{hint}</p>
	</div>
{/snippet}

<section class="space-y-4">
	{@render numberBox("max-goldens", documentQa ? "Questions per document" : "Questions per topic", "1 to 20", maxGoldensPerContext, 1, 20, 1, onmaxchange)}

	<details>
		<summary class="cursor-pointer text-sm text-ink-muted">
			{documentQa ? `Question mix: ${unanswerable}% can't be answered, ${multiHop}% need two passages` : "More options"}
		</summary>
		<div class="mt-3 space-y-4 rounded-lg border border-line p-4">
			{#if documentQa}
				{@render numberBox("unanswerable-share", "Can't be answered (%)", "0 to 50. The passage with the answer is left out, so a good model says it doesn't know.", unanswerable, 0, 50, 5, (value) => update({ unanswerableShare: value / 100 }))}
				{@render numberBox("multi-hop-share", "Need two passages (%)", "0 to 50. The answer has to be put together from two places.", multiHop, 0, 50, 5, (value) => update({ multiHopShare: value / 100 }))}
				{@render numberBox("context-chunks", "Passages with each question", "5 to 10. The right passage is mixed with others from your documents, as a search would return them. Every model sees the same ones.", documentQa.contextChunks, 5, 10, 1, (value) => update({ contextChunks: value }))}
			{/if}
			<label class="flex items-center gap-2 text-sm text-ink">
				<input type="checkbox" checked={includeExpectedOutput} onchange={(event) => onincludechange(event.currentTarget.checked)} />
				Write the expected answers too
			</label>
		</div>
	</details>
</section>
