<script module lang="ts">
	/** A production-log file, sent as-is and mapped to cases on the server. */
	export interface ProductionLogFile {
		format: "json" | "csv" | "jsonl";
		data: unknown[] | string;
		rows: number;
	}
</script>

<script lang="ts">
	import type { GoldenDatasetCaseKind, Sample } from "./types";
	import { GOLDEN_DATASET_CASE_KINDS } from "../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";

	interface Props {
		samples: Sample[];
		onsampleschange: (samples: Sample[]) => void;
		onformatchange: (format: "json" | "csv" | "jsonl" | null) => void;
		/** Offered on Document Q&A datasets. */
		allowProductionLogs?: boolean;
		onproductionlogschange?: (file: ProductionLogFile | null) => void;
		/** True while the cases are typed here rather than read from a file. */
		onauthoredchange?: (authored: boolean) => void;
		/** Whether a typed case needs an expected answer (not for checklist-graded task types). */
		expectedRequired?: boolean;
	}

	let {
		samples,
		onsampleschange,
		onformatchange,
		allowProductionLogs = false,
		onproductionlogschange,
		onauthoredchange,
		expectedRequired = true,
	}: Props = $props();

	const kindLabels: Record<string, string> = {
		text_generation: "Text answer",
		chat: "Chat conversation",
		rag: "Answer from documents",
		structured_output: "Structured output (JSON)",
		agent: "Agent with tools",
		retrieval: "Retrieval",
	};

	let contents = $state<"cases" | "production_logs">("cases");
	let logRows = $state(0);

	let file = $state<File | null>(null);
	let format = $state<"json" | "csv" | "jsonl" | null>(null);
	let parseError = $state<string | null>(null);
	let dragOver = $state(false);

	let previewSamples = $derived(samples.slice(0, 5));

	function detectFormat(f: File): "json" | "csv" | "jsonl" | null {
		const ext = f.name.split(".").pop()?.toLowerCase();
		if (ext === "json") return "json";
		if (ext === "csv") return "csv";
		if (ext === "jsonl") return "jsonl";
		return null;
	}

	const kinds: readonly GoldenDatasetCaseKind[] = GOLDEN_DATASET_CASE_KINDS;

	function createSample(
		input: string,
		expectedValue: string,
		kind: GoldenDatasetCaseKind = "text_generation",
		id = crypto.randomUUID(),
	): Sample {
		return {
			id,
			kind,
			input,
			expected: { type: "equals", value: expectedValue },
			environment: {},
			metadata: {},
			tags: [],
		};
	}

	function expectedText(sample: Sample): string {
		const value = sample.expected.value;
		return typeof value === "string" ? value : JSON.stringify(value);
	}

	function validateSamples(data: unknown[]): Sample[] {
		const rows: Sample[] = [];
		for (let i = 0; i < data.length; i++) {
			const item = data[i] as Record<string, unknown>;
			if (!item || typeof item !== "object") {
				throw new Error(`Sample at index ${i} is not an object.`);
			}
			if (
				typeof item.id !== "string" ||
				!kinds.includes(item.kind as GoldenDatasetCaseKind) ||
				!("input" in item) ||
				!item.expected ||
				typeof item.expected !== "object" ||
				!item.environment ||
				typeof item.environment !== "object" ||
				!item.metadata ||
				typeof item.metadata !== "object" ||
				!Array.isArray(item.tags)
			) {
				throw new Error(
					`Sample ${i + 1} must use the typed contract: id, kind, input, expected, environment, metadata, and tags.`,
				);
			}
			rows.push(item as unknown as Sample);
		}
		return rows;
	}

	function parseCsv(text: string): Sample[] {
		const lines = text.split("\n").filter((l) => l.trim());
		if (lines.length < 2) throw new Error("CSV must have a header row and at least one data row.");
		const header = lines[0].split(",").map((h) => h.trim().toLowerCase());
		const inputIdx = header.indexOf("input");
		const outputIdx = header.indexOf("expectedoutput");
		if (inputIdx === -1 || outputIdx === -1) {
			throw new Error('CSV header must contain "input" and "expectedOutput" columns.');
		}
		const kindIdx = header.indexOf("kind");
		const idIdx = header.indexOf("id");
		const result: Sample[] = [];
		for (let i = 1; i < lines.length; i++) {
			const cols = lines[i].split(",");
			const input = cols[inputIdx]?.trim() ?? "";
			const expected = cols[outputIdx]?.trim() ?? "";
			const kind = (kindIdx >= 0 ? cols[kindIdx]?.trim() : "text_generation") as GoldenDatasetCaseKind;
			if (!input || !expected || !kinds.includes(kind)) {
				throw new Error(`Row ${i + 1}: input, expectedOutput, and a valid kind are required.`);
			}
			result.push(createSample(input, expected, kind, idIdx >= 0 ? cols[idIdx]?.trim() || undefined : undefined));
		}
		return result;
	}

	function parseJsonl(text: string): Sample[] {
		const lines = text.split("\n").filter((l) => l.trim());
		const result: Sample[] = [];
		for (let i = 0; i < lines.length; i++) {
			const item = JSON.parse(lines[i]);
			result.push(...validateSamples([item]));
		}
		return result;
	}

	function clearFile() {
		onauthoredchange?.(false);
		file = null;
		format = null;
		parseError = null;
		logRows = 0;
		onsampleschange([]);
		onformatchange(null);
		onproductionlogschange?.(null);
	}

	async function handleProductionLogs(text: string, fileFormat: "json" | "csv" | "jsonl") {
		if (fileFormat === "json") {
			const data = JSON.parse(text);
			if (!Array.isArray(data)) throw new Error("JSON must be an array of logged requests.");
			logRows = data.length;
			onproductionlogschange?.({ format: "json", data, rows: data.length });
			return;
		}
		const lines = text.split(/\r?\n/).filter((line) => line.trim());
		logRows = fileFormat === "csv" ? Math.max(0, lines.length - 1) : lines.length;
		if (logRows === 0) throw new Error("The file has no rows.");
		onproductionlogschange?.({ format: fileFormat, data: text, rows: logRows });
	}

	async function handleFile(f: File) {
		clearFile();
		file = f;
		format = detectFormat(f);

		if (!format) {
			parseError = "Unsupported file type. Use .json, .csv, or .jsonl";
			return;
		}

		try {
			const text = await f.text();
			if (contents === "production_logs") {
				await handleProductionLogs(text, format);
				return;
			}
			let parsed: Sample[];
			if (format === "json") {
				const data = JSON.parse(text);
				if (!Array.isArray(data)) throw new Error("JSON must be an array of samples.");
				parsed = validateSamples(data);
			} else if (format === "jsonl") {
				parsed = parseJsonl(text);
			} else {
				parsed = parseCsv(text);
			}
			onsampleschange(parsed);
			onformatchange(format);
		} catch (err) {
			parseError = err instanceof Error ? err.message : "Failed to parse file";
		}
	}

	function truncate(value: unknown, maxLen: number): string {
		const str = typeof value === "string" ? value : value == null ? "" : JSON.stringify(value);
		return str.length <= maxLen ? str : str.slice(0, maxLen) + "...";
	}

	function addManualSample() {
		const next = [...samples, createSample("", "")];
		onsampleschange(next);
		onformatchange("json");
		onauthoredchange?.(true);
	}

	function removeManualSample(index: number) {
		const next = samples.filter((_, i) => i !== index);
		onsampleschange(next);
		if (next.length === 0) {
			onformatchange(null);
			onauthoredchange?.(false);
		}
	}
</script>

<div class="card p-5">
	<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-1">
		{file ? "File Selected" : "Upload golden file"}
	</h2>
	{#if allowProductionLogs && !file}
		<fieldset class="mb-3">
			<legend class="text-sm text-slate-700 dark:text-slate-300 mb-1">What's in the file?</legend>
			<div class="flex flex-wrap gap-4 text-sm">
				<label class="flex items-center gap-2">
					<input type="radio" name="import-contents" value="cases" checked={contents === "cases"} onchange={() => (contents = "cases")} />
					Test cases
				</label>
				<label class="flex items-center gap-2">
					<input
						type="radio"
						name="import-contents"
						value="production_logs"
						checked={contents === "production_logs"}
						onchange={() => (contents = "production_logs")}
					/>
					Production logs
				</label>
			</div>
		</fieldset>
	{/if}
	{#if contents === "production_logs"}
		<p class="text-xs text-slate-500 dark:text-slate-400 mb-3">
			One row per request: <code>query</code>, <code>retrieved_chunks</code> (a list, or <code>|</code>-separated in
			CSV) and optional <code>answer</code>. Every model is asked again with the same chunks. Imported cases start
			unreviewed.
		</p>
	{:else}
		<p class="text-xs text-slate-500 dark:text-slate-400 mb-3">
			JSON and JSONL must contain typed samples. CSV maps <code>input</code>, <code>expectedOutput</code>, and optional <code>id</code>/<code>kind</code> to typed samples.
		</p>
	{/if}

	{#if !file}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="border-2 border-dashed rounded-lg p-8 text-center transition-colors {dragOver
				? 'border-blue-400 bg-blue-50 dark:bg-blue-900/20'
				: 'border-slate-300 dark:border-gray-600'}"
			ondrop={(e) => {
				e.preventDefault();
				dragOver = false;
				const f = e.dataTransfer?.files[0];
				if (f) void handleFile(f);
			}}
			ondragover={(e) => {
				e.preventDefault();
				dragOver = true;
			}}
			ondragleave={() => (dragOver = false)}
			role="region"
			aria-label="File upload drop zone"
		>
			<label class="btn btn--secondary text-sm cursor-pointer">
				Browse Files
				<input
					type="file"
					accept=".json,.csv,.jsonl"
					class="hidden"
					onchange={(e) => {
						const f = (e.currentTarget as HTMLInputElement).files?.[0];
						if (f) void handleFile(f);
					}}
				/>
			</label>
			<p class="text-xs text-slate-400 dark:text-slate-500 mt-2">Accepts .json, .csv, and .jsonl</p>
		</div>
		{#if contents === "cases" && samples.length === 0}
		<div class="mt-3 flex items-center gap-3">
			<span class="text-xs text-slate-500 dark:text-slate-400">Or write cases here:</span>
			<button type="button" class="btn btn--secondary text-xs" onclick={addManualSample}>
				Add a case
			</button>
		</div>
		{/if}
	{:else}
		<div class="flex items-center justify-between bg-slate-50 dark:bg-gray-800 rounded-lg p-3">
			<div>
				<p class="text-sm font-medium text-slate-900 dark:text-white">{file.name}</p>
				<p class="text-xs text-slate-500">
					{format?.toUpperCase()} · {contents === "production_logs" ? `${logRows} logged requests` : `${samples.length} samples`}
				</p>
			</div>
			<button class="text-slate-400 hover:text-slate-600 p-1" onclick={clearFile} aria-label="Remove file">×</button>
		</div>
	{/if}

	{#if !file && samples.length > 0}
		<ol class="mt-4 space-y-3">
			{#each samples as sample, index (sample.id)}
				<li class="rounded-lg border border-slate-200 p-3 dark:border-gray-700">
					<div class="mb-2 flex items-center justify-between gap-2">
						<p class="text-xs font-medium text-slate-600 dark:text-slate-300">Case {index + 1}</p>
						<button type="button" class="btn btn--ghost px-2 text-xs" aria-label={`Remove case ${index + 1}`}
							onclick={() => removeManualSample(index)}>Remove</button>
					</div>
					<div class="grid gap-3 sm:grid-cols-2">
						<div>
							<label class="form-label text-xs" for={`manual-${sample.id}-input`}>Input <span class="text-danger">*</span></label>
							<textarea
								id={`manual-${sample.id}-input`}
								class="form-input w-full text-sm"
								rows="3"
								value={typeof sample.input === "string" ? sample.input : JSON.stringify(sample.input)}
								oninput={(e) => {
									const next = [...samples];
									next[index] = { ...sample, input: (e.currentTarget as HTMLTextAreaElement).value };
									onsampleschange(next);
								}}
							></textarea>
						</div>
						<div>
							<label class="form-label text-xs" for={`manual-${sample.id}-expected`}>
								Expected answer {#if expectedRequired}<span class="text-danger">*</span>{:else}<span class="font-normal text-slate-500">(optional)</span>{/if}
							</label>
							<textarea
								id={`manual-${sample.id}-expected`}
								class="form-input w-full text-sm"
								rows="3"
								value={expectedText(sample)}
								oninput={(e) => {
									const next = [...samples];
									next[index] = { ...sample, expected: { ...sample.expected, value: (e.currentTarget as HTMLTextAreaElement).value } };
									onsampleschange(next);
								}}
							></textarea>
						</div>
					</div>
					<details class="mt-2">
						<summary class="cursor-pointer text-xs text-slate-500 dark:text-slate-400">More</summary>
						<div class="mt-2 grid gap-3 sm:grid-cols-2">
							<div>
								<label class="form-label text-xs" for={`manual-${sample.id}-kind`}>Answer type</label>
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
									{#each kinds as kind}<option value={kind}>{kindLabels[kind] ?? kind}</option>{/each}
								</select>
							</div>
							<div>
								<label class="form-label text-xs" for={`manual-${sample.id}-tags`}>Tags</label>
								<input
									id={`manual-${sample.id}-tags`}
									class="form-input w-full text-sm"
									placeholder="Comma separated"
									value={sample.tags.join(", ")}
									oninput={(e) => {
										const next = [...samples];
										next[index] = { ...sample, tags: (e.currentTarget as HTMLInputElement).value.split(",").map((tag) => tag.trim()).filter(Boolean) };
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

	{#if parseError}
		<div class="mt-3 rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 p-3">
			<p class="text-sm text-red-800 dark:text-red-200">{parseError}</p>
		</div>
	{/if}

	{#if file && previewSamples.length > 0}
		<div class="mt-4 overflow-x-auto">
			<table class="w-full text-sm">
				<thead>
					<tr class="border-b border-slate-200 dark:border-gray-700">
						<th class="text-left py-2 px-2 text-xs uppercase text-slate-500">Kind</th>
						<th class="text-left py-2 px-2 text-xs uppercase text-slate-500">Input</th>
						<th class="text-left py-2 px-2 text-xs uppercase text-slate-500">Expected</th>
					</tr>
				</thead>
				<tbody>
					{#each previewSamples as sample}
						<tr class="border-b border-slate-100 dark:border-gray-800">
							<td class="py-2 px-2 text-xs text-slate-500">{sample.kind}</td>
							<td class="py-2 px-2 max-w-xs truncate">{truncate(sample.input, 60)}</td>
							<td class="py-2 px-2 max-w-xs truncate">{truncate(expectedText(sample), 60)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>
