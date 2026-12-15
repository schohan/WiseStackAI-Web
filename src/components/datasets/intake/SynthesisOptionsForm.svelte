<script lang="ts">
	interface DocumentQaOptions {
		contextChunks: number;
		unanswerableShare: number;
		multiHopShare: number;
	}

	interface Props {
		maxGoldensPerContext: number;
		includeExpectedOutput: boolean;
		creditsEstimated: number;
		onmaxchange: (v: number) => void;
		onincludechange: (v: boolean) => void;
		/** Set when generating from documents: each case gets the answer chunk(s) among distractors. */
		documentQa?: DocumentQaOptions;
		ondocumentqachange?: (v: DocumentQaOptions) => void;
	}

	let {
		maxGoldensPerContext,
		includeExpectedOutput,
		creditsEstimated,
		onmaxchange,
		onincludechange,
		documentQa,
		ondocumentqachange,
	}: Props = $props();

	function clamp(value: number, min: number, max: number, fallback: number): number {
		return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
	}

	function update(patch: Partial<DocumentQaOptions>) {
		if (documentQa) ondocumentqachange?.({ ...documentQa, ...patch });
	}

	const lookupShare = $derived(
		documentQa ? Math.max(0, 100 - Math.round(documentQa.unanswerableShare * 100) - Math.round(documentQa.multiHopShare * 100)) : 0,
	);
</script>

<div class="card p-5 space-y-4">
	<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Generation options</h2>

	<div>
		<label for="max-goldens" class="block text-sm text-slate-700 dark:text-slate-300 mb-1">
			{documentQa ? "Questions per document" : "Max goldens per context"}
		</label>
		<input
			id="max-goldens"
			type="number"
			min="1"
			max="20"
			class="form-input w-24"
			value={maxGoldensPerContext}
			oninput={(e) => onmaxchange(Number((e.currentTarget as HTMLInputElement).value) || 2)}
		/>
	</div>

	{#if documentQa}
		<fieldset class="space-y-3">
			<legend class="text-sm font-medium text-slate-900 dark:text-white">Make it realistic</legend>
			<p class="text-xs text-slate-500 dark:text-slate-400">
				Each question gets the chunk that answers it mixed in with other chunks from your documents, like a retriever
				returns. Every model sees the same chunks.
			</p>
			<div class="flex flex-wrap gap-4">
				<div>
					<label for="context-chunks" class="block text-sm text-slate-700 dark:text-slate-300 mb-1">Chunks per question</label>
					<input
						id="context-chunks"
						type="number"
						min="5"
						max="10"
						class="form-input w-24"
						value={documentQa.contextChunks}
						oninput={(e) => update({ contextChunks: clamp(Math.round(Number(e.currentTarget.value)), 5, 10, 6) })}
					/>
				</div>
				<div>
					<label for="unanswerable-share" class="block text-sm text-slate-700 dark:text-slate-300 mb-1">Unanswerable (%)</label>
					<input
						id="unanswerable-share"
						type="number"
						min="0"
						max="50"
						step="5"
						class="form-input w-24"
						aria-describedby="question-mix-hint"
						value={Math.round(documentQa.unanswerableShare * 100)}
						oninput={(e) => update({ unanswerableShare: clamp(Number(e.currentTarget.value), 0, 50, 15) / 100 })}
					/>
				</div>
				<div>
					<label for="multi-hop-share" class="block text-sm text-slate-700 dark:text-slate-300 mb-1">Multi-hop (%)</label>
					<input
						id="multi-hop-share"
						type="number"
						min="0"
						max="50"
						step="5"
						class="form-input w-24"
						aria-describedby="question-mix-hint"
						value={Math.round(documentQa.multiHopShare * 100)}
						oninput={(e) => update({ multiHopShare: clamp(Number(e.currentTarget.value), 0, 50, 20) / 100 })}
					/>
				</div>
			</div>
			<p id="question-mix-hint" class="text-xs text-slate-500 dark:text-slate-400">
				Unanswerable questions leave out the chunk with the answer, so a good model says it doesn't know. Multi-hop
				questions need two chunks. The other {lookupShare}% are answered by one chunk.
			</p>
		</fieldset>
	{/if}

	<label class="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
		<input
			type="checkbox"
			checked={includeExpectedOutput}
			onchange={(e) => onincludechange((e.currentTarget as HTMLInputElement).checked)}
		/>
		Generate expected outputs
	</label>

	<p class="text-xs text-slate-500">Estimated cost: <strong>{creditsEstimated}</strong> credits</p>
</div>
