<script lang="ts">
	import type { Sample } from "./types";

	interface Props {
		samples: Sample[];
		onsampleschange: (samples: Sample[]) => void;
	}

	let { samples, onsampleschange }: Props = $props();

	function updateField(index: number, field: keyof Sample, value: string) {
		const next = [...samples];
		next[index] = { ...next[index], [field]: value };
		onsampleschange(next);
	}

	function removeRow(index: number) {
		onsampleschange(samples.filter((_, i) => i !== index));
	}
</script>

<div class="card p-5">
	<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-3">
		Review draft goldens ({samples.length})
	</h2>

	<div class="space-y-4 max-h-96 overflow-y-auto">
		{#each samples as sample, i (i)}
			<div class="border border-slate-200 dark:border-gray-700 rounded-lg p-3 space-y-2">
				<div class="flex items-center justify-between">
					<span class="text-xs text-slate-500">Row {i + 1}{sample.sourceFile ? ` · ${sample.sourceFile}` : ""}</span>
					<button type="button" class="text-xs text-red-500" onclick={() => removeRow(i)}>Delete</button>
				</div>
				<div>
					<label class="text-xs text-slate-500">Input</label>
					<textarea
						class="form-input w-full text-sm"
						rows="2"
						value={sample.input}
						oninput={(e) => updateField(i, "input", (e.currentTarget as HTMLTextAreaElement).value)}
					></textarea>
				</div>
				<div>
					<label class="text-xs text-slate-500">Expected output</label>
					<textarea
						class="form-input w-full text-sm"
						rows="2"
						value={sample.expectedOutput}
						oninput={(e) =>
							updateField(i, "expectedOutput", (e.currentTarget as HTMLTextAreaElement).value)}
					></textarea>
				</div>
				{#if sample.context && sample.context.length > 0}
					<details class="text-xs text-slate-500">
						<summary>Context ({sample.context.length} chunks)</summary>
						<pre class="mt-1 whitespace-pre-wrap">{sample.context.join("\n\n")}</pre>
					</details>
				{/if}
			</div>
		{/each}
	</div>
</div>
