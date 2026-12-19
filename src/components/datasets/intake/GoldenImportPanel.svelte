<script module lang="ts">
	/** A file of logged requests. The server reads the same text again when it is saved. */
	export interface ProductionLogFile {
		format: "json" | "csv" | "jsonl";
		data: unknown[] | string;
		rows: number;
	}
</script>

<script lang="ts">
	import type { GoldenDatasetCaseKind, Sample } from "./types";
	import { GOLDEN_DATASET_CASE_KINDS } from "../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";
	import { hasNoExpectedAnswer, readDatasetFile } from "../../../lib/features/golden-datasets/workflows/datasets/dataset-rows";
	import { expectedText, inputText } from "../record-text";

	interface Props {
		samples: Sample[];
		onsampleschange: (samples: Sample[]) => void;
		/** Lets the person read any file as logged requests, not just one that looks like it. */
		allowProductionLogs?: boolean;
		onproductionlogschange?: (file: ProductionLogFile | null) => void;
		/** True while the cases are typed here rather than read from a file. */
		onauthoredchange?: (authored: boolean) => void;
		/** A file was read; its name can name the dataset. */
		onfile?: (fileName: string) => void;
		/** Whether a typed case needs an expected answer (not for checklist-graded task types). */
		expectedRequired?: boolean;
	}

	let {
		samples,
		onsampleschange,
		allowProductionLogs = false,
		onproductionlogschange,
		onauthoredchange,
		onfile,
		expectedRequired = true,
	}: Props = $props();

	const PREVIEW_RECORDS = 3;

	const kindLabels: Record<GoldenDatasetCaseKind, string> = {
		text_generation: "Text answer",
		chat: "Chat conversation",
		rag: "Answer from documents",
		structured_output: "Structured output (JSON)",
		agent: "Agent with tools",
		retrieval: "Retrieval",
	};

	let file = $state<{ name: string; format: ProductionLogFile["format"]; text: string } | null>(null);
	let productionLogs = $state(false);
	/** The file looked like logged requests, so both readings are offered. */
	let looksLikeLogs = $state(false);
	let fileError = $state<string | null>(null);
	let dragOver = $state(false);

	const unanswered = $derived(file && !productionLogs ? samples.filter(hasNoExpectedAnswer).length : 0);

	function formatOf(name: string): ProductionLogFile["format"] | null {
		const extension = name.split(".").pop()?.toLowerCase();
		return extension === "json" || extension === "csv" || extension === "jsonl" ? extension : null;
	}

	function clearFile() {
		file = null;
		fileError = null;
		productionLogs = false;
		looksLikeLogs = false;
		onauthoredchange?.(false);
		onsampleschange([]);
		onproductionlogschange?.(null);
	}

	async function chooseFile(chosen: File) {
		clearFile();
		const format = formatOf(chosen.name);
		if (!format) {
			fileError = `${chosen.name} isn't a CSV, JSON or JSONL file. In Excel or Google Sheets, save or download the sheet as CSV.`;
			return;
		}
		try {
			file = { name: chosen.name, format, text: await chosen.text() };
		} catch {
			fileError = `${chosen.name} couldn't be read. Choose it again.`;
			return;
		}
		if (readFile()) {
			looksLikeLogs = productionLogs;
			onfile?.(chosen.name);
		}
	}

	/** Reads the chosen file. Without `contents`, the parser decides what it holds. */
	function readFile(contents?: "cases" | "production_logs"): boolean {
		if (!file) return false;
		fileError = null;
		try {
			const read = readDatasetFile(file.text, file.format, contents);
			productionLogs = read.productionLogs;
			onsampleschange(read.samples);
			onproductionlogschange?.(
				read.productionLogs
					? { format: file.format, data: file.format === "json" ? (JSON.parse(file.text) as unknown[]) : file.text, rows: read.samples.length }
					: null,
			);
			return true;
		} catch (err) {
			productionLogs = contents === "production_logs";
			onsampleschange([]);
			onproductionlogschange?.(null);
			fileError = err instanceof Error ? err.message : "The file couldn't be read.";
			return false;
		}
	}

	function countOf(count: number, one: string, many: string): string {
		return `${count.toLocaleString()} ${count === 1 ? one : many}`;
	}

	function addManualSample() {
		fileError = null;
		onsampleschange([
			...samples,
			{ id: crypto.randomUUID(), kind: "text_generation", input: "", expected: { type: "equals", value: "" }, environment: {}, metadata: {}, tags: [] },
		]);
		onauthoredchange?.(true);
	}

	function removeManualSample(index: number) {
		const next = samples.filter((_, i) => i !== index);
		onsampleschange(next);
		if (next.length === 0) onauthoredchange?.(false);
	}
</script>

<section class="space-y-3" aria-label="Records">
	{#if file}
		<div class="flex items-center justify-between gap-3 rounded-lg bg-surface-muted px-3 py-2">
			<div class="min-w-0">
				<p class="truncate text-sm font-medium text-ink">{file.name}</p>
				{#if !fileError}
					<p class="text-sm text-ink-muted" role="status">
						{productionLogs ? countOf(samples.length, "logged request", "logged requests") : countOf(samples.length, "record", "records")}
					</p>
				{/if}
			</div>
			<button type="button" class="btn btn--ghost btn--sm" onclick={clearFile}>Choose another</button>
		</div>
		{#if looksLikeLogs || allowProductionLogs}
			<fieldset>
				<legend class="text-sm font-medium text-ink">What's in the file?</legend>
				<div class="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink">
					<label class="flex items-center gap-2">
						<input type="radio" name="import-contents" checked={!productionLogs} onchange={() => readFile("cases")} />
						Questions with expected answers
					</label>
					<label class="flex items-center gap-2">
						<input type="radio" name="import-contents" checked={productionLogs} onchange={() => readFile("production_logs")} />
						Logged requests from production
					</label>
				</div>
				{#if productionLogs}
					<p class="mt-1 text-sm text-ink-muted">Each model is asked the same questions with the same passages. The records start unreviewed.</p>
				{/if}
			</fieldset>
		{/if}
	{:else if samples.length === 0}
		<div
			class="rounded-lg border-2 border-dashed p-6 text-center {dragOver ? 'border-line-accent bg-surface-accent' : 'border-line'}"
			role="region"
			aria-label="Drop a file here"
			ondrop={(event) => {
				event.preventDefault();
				dragOver = false;
				const dropped = event.dataTransfer?.files[0];
				if (dropped) void chooseFile(dropped);
			}}
			ondragover={(event) => {
				event.preventDefault();
				dragOver = true;
			}}
			ondragleave={() => (dragOver = false)}
		>
			<label class="btn btn--primary cursor-pointer text-sm focus-within:ring-2 focus-within:ring-brand-500 focus-within:ring-offset-2">
				Choose a file
				<input
					type="file"
					accept=".json,.csv,.jsonl"
					class="sr-only"
					onchange={(event) => {
						const input = event.currentTarget;
						const chosen = input.files?.[0];
						if (chosen) void chooseFile(chosen);
					}}
				/>
			</label>
			<p class="mt-2 text-sm text-ink-subtle">CSV, JSON or JSONL. You can drop it here.</p>
		</div>
		<p class="text-sm text-ink-muted">
			No file? <button type="button" class="link" onclick={addManualSample}>Write the records here</button>
		</p>
	{/if}

	{#if fileError}
		<div class="notice notice--danger"><p role="alert">{fileError}</p></div>
	{/if}

	{#if unanswered > 0 && expectedRequired}
		<p class="notice notice--warning">
			{unanswered === samples.length
				? "None of the records has an expected answer."
				: `${countOf(unanswered, "record has", "records have")} no expected answer.`}
			Scores that compare with one will skip {unanswered === 1 ? "it" : "them"}.
		</p>
	{/if}

	{#if file && samples.length > 0}
		<div>
			<h3 class="eyebrow">First {Math.min(PREVIEW_RECORDS, samples.length) === 1 ? "record" : `${Math.min(PREVIEW_RECORDS, samples.length)} records`}</h3>
			<ol class="mt-1 divide-y divide-line rounded-lg border border-line text-sm">
				{#each samples.slice(0, PREVIEW_RECORDS) as sample (sample.id)}
					<li class="px-3 py-2 wrap-anywhere">
						<p class="line-clamp-2 font-medium text-ink">{inputText(sample.input)}</p>
						<p class="line-clamp-2 text-ink-muted">
							{#if productionLogs}
								{countOf(Array.isArray(sample.context) ? sample.context.length : 1, "passage", "passages")}
							{:else}
								{hasNoExpectedAnswer(sample) ? "No expected answer" : `Expects: ${expectedText(sample.expected)}`}
							{/if}
						</p>
					</li>
				{/each}
			</ol>
		</div>
	{/if}

	{#if !file && samples.length > 0}
		<ol class="mt-4 space-y-3">
			{#each samples as sample, index (sample.id)}
				<li class="rounded-lg border border-line p-3">
					<div class="mb-2 flex items-center justify-between gap-2">
						<p class="text-xs font-medium text-ink-muted">Case {index + 1}</p>
						<button type="button" class="btn btn--ghost px-2 text-xs" aria-label={`Remove case ${index + 1}`}
							onclick={() => removeManualSample(index)}>Remove</button>
					</div>
					<div class="grid gap-3 sm:grid-cols-2">
						<div>
							<label class="form-label" for={`manual-${sample.id}-input`}>Input <span class="text-danger">*</span></label>
							<textarea
								id={`manual-${sample.id}-input`}
								class="form-input w-full text-sm"
								rows="3"
								value={typeof sample.input === "string" ? sample.input : JSON.stringify(sample.input)}
								oninput={(e) => {
									const next = [...samples];
									next[index] = { ...sample, input: e.currentTarget.value };
									onsampleschange(next);
								}}
							></textarea>
						</div>
						<div>
							<label class="form-label" for={`manual-${sample.id}-expected`}>
								Expected answer {#if expectedRequired}<span class="text-danger">*</span>{:else}<span class="font-normal text-ink-subtle">(optional)</span>{/if}
							</label>
							<textarea
								id={`manual-${sample.id}-expected`}
								class="form-input w-full text-sm"
								rows="3"
								value={expectedText(sample)}
								oninput={(e) => {
									const next = [...samples];
									next[index] = { ...sample, expected: { type: "equals", value: e.currentTarget.value } };
									onsampleschange(next);
								}}
							></textarea>
						</div>
					</div>
					<details class="mt-2">
						<summary class="cursor-pointer text-xs text-ink-subtle">More</summary>
						<div class="mt-2 grid gap-3 sm:grid-cols-2">
							<div>
								<label class="form-label" for={`manual-${sample.id}-kind`}>Answer type</label>
								<select
									id={`manual-${sample.id}-kind`}
									class="form-input w-full text-sm"
									value={sample.kind}
									onchange={(e) => {
										const next = [...samples];
										next[index] = { ...sample, kind: (e.currentTarget as HTMLSelectElement).value as GoldenDatasetCaseKind };
										onsampleschange(next);
									}}
								>
									{#each GOLDEN_DATASET_CASE_KINDS as kind (kind)}<option value={kind}>{kindLabels[kind]}</option>{/each}
								</select>
							</div>
							<div>
								<label class="form-label" for={`manual-${sample.id}-tags`}>Tags</label>
								<input
									id={`manual-${sample.id}-tags`}
									class="form-input w-full text-sm"
									placeholder="Comma separated"
									value={sample.tags.join(", ")}
									oninput={(e) => {
										const next = [...samples];
										next[index] = { ...sample, tags: e.currentTarget.value.split(",").map((tag) => tag.trim()).filter(Boolean) };
										onsampleschange(next);
									}}
								/>
							</div>
						</div>
					</details>
				</li>
			{/each}
		</ol>
		<button type="button" class="btn btn--ghost mt-2 text-xs" onclick={addManualSample}>Add another case</button>
	{/if}
</section>
