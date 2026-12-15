<script lang="ts">
	import type { GoldenDatasetCaseKind, Sample } from "./types";
	import { GOLDEN_DATASET_CASE_KINDS } from "../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";

	interface Props {
		samples: Sample[];
		onsampleschange: (samples: Sample[]) => void;
	}

	let { samples, onsampleschange }: Props = $props();

	const kinds: readonly GoldenDatasetCaseKind[] = GOLDEN_DATASET_CASE_KINDS;

	function inputText(sample: Sample): string {
		return typeof sample.input === "string" ? sample.input : JSON.stringify(sample.input);
	}

	function expectedText(sample: Sample): string {
		const value = "value" in sample.expected ? sample.expected.value : sample.expected;
		return typeof value === "string" ? value : JSON.stringify(value);
	}

	function updateText(index: number, field: "input" | "expected", value: string) {
		const next = [...samples];
		const sample = next[index];
		if (!sample) return;
		next[index] =
			field === "input"
				? { ...sample, input: value }
				: { ...sample, expected: { type: "equals", value } };
		onsampleschange(next);
	}

	function updateKind(index: number, kind: GoldenDatasetCaseKind) {
		const next = [...samples];
		if (!next[index]) return;
		next[index] = { ...next[index], kind };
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
					<label class="text-xs text-slate-500">Task kind</label>
						<select
							class="form-input text-sm"
							value={sample.kind}
							onchange={(e) => updateKind(i, (e.currentTarget as HTMLSelectElement).value as GoldenDatasetCaseKind)}
						>
							{#each kinds as kind}<option value={kind}>{kind}</option>{/each}
						</select>
					</div>
					<div>
						<label class="text-xs text-slate-500">Input</label>
						<textarea
						class="form-input w-full text-sm"
						rows="2"
							value={inputText(sample)}
							oninput={(e) => updateText(i, "input", (e.currentTarget as HTMLTextAreaElement).value)}
					></textarea>
				</div>
				<div>
					<label class="text-xs text-slate-500">Expected output</label>
					<textarea
						class="form-input w-full text-sm"
						rows="2"
						value={expectedText(sample)}
						oninput={(e) =>
							updateText(i, "expected", (e.currentTarget as HTMLTextAreaElement).value)}
					></textarea>
				</div>
				{#if sample.context}
					<details class="text-xs text-slate-500">
						<summary>Context</summary>
						<pre class="mt-1 whitespace-pre-wrap">{JSON.stringify(sample.context, null, 2)}</pre>
					</details>
				{/if}
			</div>
		{/each}
	</div>
</div>
