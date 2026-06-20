<script lang="ts">
	import type { Sample } from "./types";

	interface Props {
		samples: Sample[];
		onsampleschange: (samples: Sample[]) => void;
		onformatchange: (format: "json" | "csv" | "jsonl" | null) => void;
	}

	let { samples, onsampleschange, onformatchange }: Props = $props();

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

	function validateSamples(data: unknown[]) {
		for (let i = 0; i < data.length; i++) {
			const item = data[i] as Record<string, unknown>;
			if (!item || typeof item !== "object") {
				throw new Error(`Sample at index ${i} is not an object.`);
			}
			if (typeof item.input !== "string" || !item.input.trim()) {
				throw new Error(`Sample at index ${i}: "input" must be a non-empty string.`);
			}
			if (typeof item.expectedOutput !== "string" || !item.expectedOutput.trim()) {
				throw new Error(`Sample at index ${i}: "expectedOutput" must be a non-empty string.`);
			}
		}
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
		const result: Sample[] = [];
		for (let i = 1; i < lines.length; i++) {
			const cols = lines[i].split(",");
			const input = cols[inputIdx]?.trim() ?? "";
			const expectedOutput = cols[outputIdx]?.trim() ?? "";
			if (!input || !expectedOutput) {
				throw new Error(`Row ${i + 1}: input and expectedOutput must not be empty.`);
			}
			result.push({ input, expectedOutput });
		}
		return result;
	}

	function parseJsonl(text: string): Sample[] {
		const lines = text.split("\n").filter((l) => l.trim());
		const result: Sample[] = [];
		for (let i = 0; i < lines.length; i++) {
			const item = JSON.parse(lines[i]) as Record<string, unknown>;
			if (typeof item.input !== "string" || !item.input.trim()) {
				throw new Error(`JSONL line ${i + 1}: input required`);
			}
			if (typeof item.expectedOutput !== "string" || !item.expectedOutput.trim()) {
				throw new Error(`JSONL line ${i + 1}: expectedOutput required`);
			}
			result.push({ input: item.input, expectedOutput: item.expectedOutput });
		}
		return result;
	}

	async function handleFile(f: File) {
		file = f;
		format = detectFormat(f);
		parseError = null;
		onsampleschange([]);
		onformatchange(null);

		if (!format) {
			parseError = "Unsupported file type. Use .json, .csv, or .jsonl";
			return;
		}

		try {
			const text = await f.text();
			let parsed: Sample[];
			if (format === "json") {
				const data = JSON.parse(text);
				if (!Array.isArray(data)) throw new Error("JSON must be an array of samples.");
				validateSamples(data);
				parsed = data as Sample[];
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

	function truncate(str: string, maxLen: number): string {
		return str.length <= maxLen ? str : str.slice(0, maxLen) + "...";
	}
</script>

<div class="card p-5">
	<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-3">
		{file ? "File Selected" : "Upload golden file"}
	</h2>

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
	{:else}
		<div class="flex items-center justify-between bg-slate-50 dark:bg-gray-800 rounded-lg p-3">
			<div>
				<p class="text-sm font-medium text-slate-900 dark:text-white">{file.name}</p>
				<p class="text-xs text-slate-500">{format?.toUpperCase()} · {samples.length} samples</p>
			</div>
			<button
				class="text-slate-400 hover:text-slate-600 p-1"
				onclick={() => {
					file = null;
					format = null;
					parseError = null;
					onsampleschange([]);
					onformatchange(null);
				}}
				aria-label="Remove file"
			>×</button>
		</div>
	{/if}

	{#if parseError}
		<div class="mt-3 rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 p-3">
			<p class="text-sm text-red-800 dark:text-red-200">{parseError}</p>
		</div>
	{/if}

	{#if previewSamples.length > 0}
		<div class="mt-4 overflow-x-auto">
			<table class="w-full text-sm">
				<thead>
					<tr class="border-b border-slate-200 dark:border-gray-700">
						<th class="text-left py-2 px-2 text-xs uppercase text-slate-500">Input</th>
						<th class="text-left py-2 px-2 text-xs uppercase text-slate-500">Expected</th>
					</tr>
				</thead>
				<tbody>
					{#each previewSamples as sample}
						<tr class="border-b border-slate-100 dark:border-gray-800">
							<td class="py-2 px-2 max-w-xs truncate">{truncate(sample.input, 60)}</td>
							<td class="py-2 px-2 max-w-xs truncate">{truncate(sample.expectedOutput, 60)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>
