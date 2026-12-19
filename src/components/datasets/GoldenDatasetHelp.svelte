<script lang="ts">
	/** What an upload can hold, beyond the one-line rule above the file picker. Folded by default. */
	const base = "/samples/golden-datasets";

	const samples = [
		{ title: "Content moderation", desc: "Yes or no labels for policy violations.", file: "sample-content-moderation.json" },
		{ title: "Customer support", desc: "Reference replies to customer questions.", file: "sample-customer-support.json" },
		{ title: "Structured extraction", desc: "Answers written as JSON.", file: "sample-structured-labels.json" },
	] as const;
</script>

<details class="text-sm text-ink-muted">
	<summary class="cursor-pointer">Other formats and sample files</summary>
	<div class="mt-3 space-y-3">
		<ul class="list-disc space-y-1.5 pl-5">
			<li><strong class="font-medium text-ink">CSV</strong>: the first row names the columns. Put text with commas or line breaks in double quotes.</li>
			<li><strong class="font-medium text-ink">JSON</strong>: a list of records. <strong class="font-medium text-ink">JSONL</strong>: one record per line.</li>
			<li>Optional columns: <code>id</code>, <code>kind</code> and <code>tags</code>.</li>
			<li>DeepEval and Ragas files work as they are.</li>
			<li>Logged requests work too: <code>query</code>, <code>retrieved_chunks</code> (a list, or split with <code>|</code> in a CSV) and an optional <code>answer</code>.</li>
		</ul>
		<ul class="space-y-1">
			{#each samples as sample (sample.file)}
				<li><a href="{base}/{sample.file}" download={sample.file} class="link">{sample.title}</a> · {sample.desc}</li>
			{/each}
		</ul>
	</div>
</details>
