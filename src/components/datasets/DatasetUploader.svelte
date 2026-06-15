<script lang="ts">
	import GoldenDatasetHelp from "./GoldenDatasetHelp.svelte";
	import { workspaceTabNarrowPageClass } from "../../lib/find/workspace-tab-layout";

	interface Team {
		_id: string;
		name: string;
	}

	interface Sample {
		input: string;
		expectedOutput: string;
		evaluationCriteria?: string[];
	}

	type DatasetScope = "org" | "team" | "evaluation";

	interface Props {
		orgId: string;
		teams: Team[];
		datasetId?: string;
		/** Pre-select team (e.g. evaluation wizard). */
		defaultTeamId?: string;
		/** Default sharing scope for new datasets. */
		defaultScope?: DatasetScope;
		/** Workspace id when uploading evaluation-scoped data. */
		presetId?: string;
		/** Evaluation id when scope is evaluation. */
		evaluationId?: string;
		/** Show org-wide scope option (top-level datasets library). */
		allowOrgScope?: boolean;
		/** Show evaluation-only scope (workspace / eval flow). */
		allowEvaluationScope?: boolean;
		/** Parent provides page layout (workspace tab or DatasetManager shell). */
		embedded?: boolean;
		onsave: (datasetId?: string) => void;
		oncancel: () => void;
	}

	let {
		orgId,
		teams,
		datasetId,
		defaultTeamId = "",
		defaultScope = "team",
		presetId,
		evaluationId,
		allowOrgScope = false,
		allowEvaluationScope = false,
		embedded = false,
		onsave,
		oncancel,
	}: Props = $props();

	let isNewVersion = $derived(!!datasetId);

	// Form fields
	let name = $state("");
	let description = $state("");
	// svelte-ignore state_referenced_locally
	let selectedTeamId = $state(defaultTeamId || (teams[0]?._id ?? ""));
	// svelte-ignore state_referenced_locally
	let scope = $state<DatasetScope>(
		allowEvaluationScope && evaluationId
			? "evaluation"
			: defaultScope === "org" && allowOrgScope
				? "org"
				: defaultScope,
	);

	const showScopePicker = $derived(
		!isNewVersion && (allowOrgScope || allowEvaluationScope),
	);

	// File state
	let file = $state<File | null>(null);
	let format = $state<"json" | "csv" | null>(null);
	let samples = $state<Sample[]>([]);
	let parseError = $state<string | null>(null);
	let dragOver = $state(false);

	// Upload state
	let uploading = $state(false);
	let uploadError = $state<string | null>(null);

	let previewSamples = $derived(samples.slice(0, 5));
	let canSubmit = $derived(
		samples.length > 0 &&
		format !== null &&
		!uploading &&
		(isNewVersion ||
			(name.trim().length > 0 &&
				(scope === "org" ||
					(scope === "team" && selectedTeamId.length > 0) ||
					(scope === "evaluation" && !!evaluationId && selectedTeamId.length > 0)))),
	);

	function detectFormat(f: File): "json" | "csv" | null {
		const ext = f.name.split(".").pop()?.toLowerCase();
		if (ext === "json") return "json";
		if (ext === "csv") return "csv";
		return null;
	}

	async function handleFile(f: File) {
		file = f;
		format = detectFormat(f);
		parseError = null;
		samples = [];

		if (!format) {
			parseError = "Unsupported file type. Please upload a .json or .csv file.";
			return;
		}

		try {
			const text = await f.text();

			if (format === "json") {
				const parsed = JSON.parse(text);
				if (!Array.isArray(parsed)) {
					throw new Error("JSON file must contain an array of sample objects.");
				}
				validateSamples(parsed);
				samples = parsed;
			} else {
				samples = parseCsv(text);
			}
		} catch (err) {
			parseError = err instanceof Error ? err.message : "Failed to parse file";
			samples = [];
		}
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
			if (item.evaluationCriteria !== undefined) {
				if (!Array.isArray(item.evaluationCriteria) || !item.evaluationCriteria.every((c: unknown) => typeof c === "string")) {
					throw new Error(`Sample at index ${i}: "evaluationCriteria" must be an array of strings.`);
				}
			}
		}
	}

	function parseCsv(text: string): Sample[] {
		const lines = text.split("\n").filter((l) => l.trim());
		if (lines.length < 2) {
			throw new Error("CSV must have a header row and at least one data row.");
		}

		const header = lines[0].split(",").map((h) => h.trim().toLowerCase());
		const inputIdx = header.indexOf("input");
		const outputIdx = header.indexOf("expectedoutput");
		if (inputIdx === -1 || outputIdx === -1) {
			throw new Error('CSV header must contain "input" and "expectedOutput" columns.');
		}
		const criteriaIdx = header.indexOf("evaluationcriteria");

		const result: Sample[] = [];
		for (let i = 1; i < lines.length; i++) {
			const cols = parseCsvLine(lines[i]);
			const input = cols[inputIdx]?.trim() ?? "";
			const expectedOutput = cols[outputIdx]?.trim() ?? "";
			if (!input || !expectedOutput) {
				throw new Error(`Row ${i + 1}: "input" and "expectedOutput" must not be empty.`);
			}
			const sample: Sample = { input, expectedOutput };
			if (criteriaIdx !== -1 && cols[criteriaIdx]?.trim()) {
				sample.evaluationCriteria = cols[criteriaIdx].split(";").map((c) => c.trim()).filter(Boolean);
			}
			result.push(sample);
		}
		return result;
	}

	function parseCsvLine(line: string): string[] {
		const result: string[] = [];
		let current = "";
		let inQuotes = false;
		for (let i = 0; i < line.length; i++) {
			const char = line[i];
			if (char === '"') {
				if (inQuotes && line[i + 1] === '"') {
					current += '"';
					i++;
				} else {
					inQuotes = !inQuotes;
				}
			} else if (char === "," && !inQuotes) {
				result.push(current);
				current = "";
			} else {
				current += char;
			}
		}
		result.push(current);
		return result;
	}

	function handleDrop(e: DragEvent) {
		e.preventDefault();
		dragOver = false;
		const f = e.dataTransfer?.files[0];
		if (f) handleFile(f);
	}

	function handleDragOver(e: DragEvent) {
		e.preventDefault();
		dragOver = true;
	}

	function handleDragLeave() {
		dragOver = false;
	}

	function handleFileInput(e: Event) {
		const input = e.target as HTMLInputElement;
		const f = input.files?.[0];
		if (f) handleFile(f);
	}

	function clearFile() {
		file = null;
		format = null;
		samples = [];
		parseError = null;
	}

	function truncate(str: string, maxLen: number): string {
		if (str.length <= maxLen) return str;
		return str.slice(0, maxLen) + "...";
	}

	async function handleSubmit() {
		if (!canSubmit || !format) return;
		uploading = true;
		uploadError = null;

		try {
			const url = isNewVersion
				? `/api/orgs/${orgId}/datasets/${datasetId}/versions`
				: `/api/orgs/${orgId}/datasets`;

			const payload: Record<string, unknown> = {
				format,
				samples,
			};

			if (!isNewVersion) {
				payload.name = name.trim();
				payload.scope = scope;
				if (scope !== "org") {
					payload.teamId = selectedTeamId;
				}
				if (scope === "evaluation" && evaluationId) {
					payload.evaluationId = evaluationId;
					if (presetId) payload.presetId = presetId;
				}
				if (description.trim()) {
					payload.description = description.trim();
				}
			}

			const res = await fetch(url, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload),
			});

			const created = (await res.json().catch(() => ({}))) as { _id?: string } & Record<
				string,
				string
			>;

			if (!res.ok) {
				throw new Error(created.error ?? `Upload failed (HTTP ${res.status})`);
			}

			onsave(created._id);
		} catch (err) {
			uploadError = err instanceof Error ? err.message : "Upload failed";
		} finally {
			uploading = false;
		}
	}
</script>

<div class={workspaceTabNarrowPageClass(embedded)}>
	<!-- Header -->
	<div class="flex items-center gap-3 mb-6">
		<button
			class="flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
			onclick={oncancel}
		>
			<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
			</svg>
			Back
		</button>
		<h1 class="text-xl font-bold text-slate-900 dark:text-white">
			{isNewVersion ? "Upload New Version" : "Upload Dataset"}
		</h1>
	</div>

	<div class="space-y-6">
		<GoldenDatasetHelp variant="full" />

		<!-- Name & Description (only for new datasets) -->
		{#if !isNewVersion}
			<div class="card p-5 space-y-4">
				<div>
					<label for="dataset-name" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
						Dataset Name <span class="text-danger">*</span>
					</label>
					<input
						id="dataset-name"
						type="text"
						class="form-input w-full"
						bind:value={name}
						placeholder="e.g., Customer Support QA Pairs"
					/>
				</div>

				<div>
					<label for="dataset-desc" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
						Description
					</label>
					<textarea
						id="dataset-desc"
						class="form-input w-full"
						rows="2"
						bind:value={description}
						placeholder="Optional description of this dataset"
					></textarea>
				</div>

				{#if showScopePicker}
					<fieldset>
						<legend class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
							Visibility
						</legend>
						<div class="space-y-2">
							{#if allowOrgScope}
								<label class="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
									<input type="radio" name="dataset-scope" value="org" bind:group={scope} class="mt-0.5" />
									<span>
										<span class="font-medium">Organization</span>
										<span class="block text-xs text-slate-500 dark:text-slate-400">
											Reusable across all teams in this org
										</span>
									</span>
								</label>
							{/if}
							<label class="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
								<input type="radio" name="dataset-scope" value="team" bind:group={scope} class="mt-0.5" />
								<span>
									<span class="font-medium">Team</span>
									<span class="block text-xs text-slate-500 dark:text-slate-400">
										Shared with members of the selected team
									</span>
								</span>
							</label>
							{#if allowEvaluationScope && evaluationId}
								<label class="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
									<input
										type="radio"
										name="dataset-scope"
										value="evaluation"
										bind:group={scope}
										class="mt-0.5"
									/>
									<span>
										<span class="font-medium">This evaluation only</span>
										<span class="block text-xs text-slate-500 dark:text-slate-400">
											Visible only for the current evaluation run
										</span>
									</span>
								</label>
							{/if}
						</div>
					</fieldset>
				{/if}

				{#if scope !== "org"}
					<div>
						<label for="dataset-team" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
							Team <span class="text-danger">*</span>
						</label>
						<select id="dataset-team" class="form-input w-full" bind:value={selectedTeamId}>
							{#each teams as team (team._id)}
								<option value={team._id}>{team.name}</option>
							{/each}
						</select>
					</div>
				{/if}
			</div>
		{/if}

		<!-- File Upload Zone -->
		<div class="card p-5">
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-3">
				{file ? "File Selected" : "Upload File"}
			</h2>

			{#if !file}
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<div
					class="border-2 border-dashed rounded-lg p-8 text-center transition-colors {dragOver
						? 'border-blue-400 bg-blue-50 dark:bg-blue-900/20'
						: 'border-slate-300 dark:border-gray-600 hover:border-slate-400 dark:hover:border-gray-500'}"
					ondrop={handleDrop}
					ondragover={handleDragOver}
					ondragleave={handleDragLeave}
					role="region"
					aria-label="File upload drop zone"
				>
					<svg class="mx-auto w-10 h-10 text-slate-400 dark:text-gray-500 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
					</svg>
					<p class="text-sm text-slate-600 dark:text-slate-400 mb-2">
						Drag & drop your file here, or
					</p>
					<label class="btn btn--secondary text-sm cursor-pointer">
						Browse Files
						<input
							type="file"
							accept=".json,.csv"
							class="hidden"
							onchange={handleFileInput}
						/>
					</label>
					<p class="text-xs text-slate-400 dark:text-slate-500 mt-2">
						Accepts .json and .csv files
					</p>
				</div>
			{:else}
				<div class="flex items-center justify-between bg-slate-50 dark:bg-gray-800 rounded-lg p-3">
					<div class="flex items-center gap-3">
						<div class="w-8 h-8 rounded bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center">
							<svg class="w-4 h-4 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
							</svg>
						</div>
						<div>
							<p class="text-sm font-medium text-slate-900 dark:text-white">{file.name}</p>
							<p class="text-xs text-slate-500 dark:text-slate-400">
								{format?.toUpperCase()} &middot; {(file.size / 1024).toFixed(1)} KB &middot; {samples.length} samples parsed
							</p>
						</div>
					</div>
					<button
						class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
						onclick={clearFile}
						aria-label="Remove file"
					>
						<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
						</svg>
					</button>
				</div>
			{/if}

			{#if parseError}
				<div class="mt-3 rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-3">
					<p class="text-sm text-red-800 dark:text-red-200">{parseError}</p>
				</div>
			{/if}
		</div>

		<!-- Preview -->
		{#if previewSamples.length > 0}
			<div class="card p-5">
				<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-3">
					Preview ({previewSamples.length} of {samples.length} samples)
				</h2>
				<div class="overflow-x-auto">
					<table class="w-full text-sm">
						<thead>
							<tr class="border-b border-slate-200 dark:border-gray-700">
								<th class="text-left py-2 px-3 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">#</th>
								<th class="text-left py-2 px-3 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Input</th>
								<th class="text-left py-2 px-3 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Expected Output</th>
								<th class="text-left py-2 px-3 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Criteria</th>
							</tr>
						</thead>
						<tbody>
							{#each previewSamples as sample, i}
								<tr class="border-b border-slate-100 dark:border-gray-800">
									<td class="py-2 px-3 text-slate-400">{i + 1}</td>
									<td class="py-2 px-3 text-slate-700 dark:text-slate-300 max-w-xs">
										<span class="block truncate">{truncate(sample.input, 80)}</span>
									</td>
									<td class="py-2 px-3 text-slate-700 dark:text-slate-300 max-w-xs">
										<span class="block truncate">{truncate(sample.expectedOutput, 80)}</span>
									</td>
									<td class="py-2 px-3 text-slate-500 dark:text-slate-400">
										{sample.evaluationCriteria?.join(", ") ?? "—"}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				{#if samples.length > 5}
					<p class="text-xs text-slate-400 dark:text-slate-500 mt-2 text-center">
						... and {samples.length - 5} more samples
					</p>
				{/if}
			</div>
		{/if}

		<!-- Upload error -->
		{#if uploadError}
			<div class="rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-3">
				<p class="text-sm text-red-800 dark:text-red-200">{uploadError}</p>
			</div>
		{/if}

		<!-- Actions -->
		<div class="flex items-center justify-end gap-3">
			<button class="btn btn--secondary" onclick={oncancel} disabled={uploading}>
				Cancel
			</button>
			<button class="btn btn--primary" onclick={handleSubmit} disabled={!canSubmit}>
				{#if uploading}
					<svg class="animate-spin -ml-1 mr-2 h-4 w-4" fill="none" viewBox="0 0 24 24">
						<circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
						<path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
					</svg>
					Uploading...
				{:else}
					{isNewVersion ? "Upload Version" : "Upload Dataset"}
				{/if}
			</button>
		</div>
	</div>
</div>
