<script lang="ts">
	import { expectedText, inputText } from "../record-text";
	import type { Sample } from "./types";

	interface Props {
		samples: Sample[];
		onsampleschange: (samples: Sample[]) => void;
	}

	let { samples, onsampleschange }: Props = $props();

	function change(index: number, patch: Partial<Sample>) {
		onsampleschange(samples.map((sample, i) => (i === index ? { ...sample, ...patch } : sample)));
	}

	/** The passages a question comes with, as text. */
	function passages(context: unknown): string[] {
		const items = Array.isArray(context) ? context : [context];
		return items.map((item) => {
			if (typeof item === "string") return item;
			const text = item && typeof item === "object" ? ((item as Record<string, unknown>).text ?? (item as Record<string, unknown>).content) : undefined;
			return typeof text === "string" ? text : JSON.stringify(item, null, 2);
		});
	}
</script>

<section aria-labelledby="review-title">
	<h3 id="review-title" class="section-title">Check the questions ({samples.length})</h3>
	<p class="text-sm text-ink-muted">Fix or remove what isn't right. Benchmarks score models against these answers.</p>
	<ol class="mt-3 divide-y divide-line border-y border-line">
		{#each samples as sample, index (sample.id ?? index)}
			<li class="space-y-3 py-4">
				<div class="flex items-center justify-between gap-2">
					<p class="min-w-0 truncate text-sm text-ink-subtle">
						{index + 1}{sample.sourceFile ? ` · ${sample.sourceFile}` : ""}
						{#if sample.answerable === false}<span class="badge badge--warning ml-1">Can't be answered</span>{/if}
					</p>
					<button type="button" class="btn btn--ghost btn--sm" aria-label="Remove question {index + 1}"
						onclick={() => onsampleschange(samples.filter((_, i) => i !== index))}>Remove</button>
				</div>
				<div>
					<label class="form-label" for="review-{index}-input">Question</label>
					<textarea id="review-{index}-input" class="form-input w-full text-sm" rows="2" value={inputText(sample.input, true)}
						oninput={(event) => change(index, { input: event.currentTarget.value })}></textarea>
				</div>
				<div>
					<label class="form-label" for="review-{index}-expected">Expected answer</label>
					<textarea id="review-{index}-expected" class="form-input w-full text-sm" rows="3" value={expectedText(sample.expected, true)}
						oninput={(event) => change(index, { expected: { type: "equals", value: event.currentTarget.value } })}></textarea>
				</div>
				{#if sample.context}
					{@const found = passages(sample.context)}
					<details class="text-sm">
						<summary class="cursor-pointer text-ink-muted">{found.length === 1 ? "Its passage" : `Its ${found.length} passages`}</summary>
						<ol class="mt-2 space-y-2">
							{#each found as passage, i (i)}
								<li class="rounded-lg border border-line p-3 whitespace-pre-wrap text-ink-muted wrap-anywhere">{passage}</li>
							{/each}
						</ol>
					</details>
				{/if}
			</li>
		{/each}
	</ol>
</section>
