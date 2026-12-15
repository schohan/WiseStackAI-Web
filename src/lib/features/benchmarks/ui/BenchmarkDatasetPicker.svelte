<script lang="ts">
	import DatasetAddButton from "../../../../components/datasets/DatasetAddButton.svelte";
	import DatasetGenerationDrafts from "../../../../components/datasets/DatasetGenerationDrafts.svelte";
	import DatasetListRow from "../../../../components/datasets/DatasetListRow.svelte";
	import DatasetRecords from "../../../../components/datasets/DatasetRecords.svelte";
	import type { PromptCaseSource } from "../../../../components/datasets/intake/types";
	import { readyDatasetVersions, type DatasetAddIntent, type DatasetDisplay } from "../../../../components/datasets/dataset-display";
	import DatasetImportSlideOver from "../../../../components/datasets/DatasetImportSlideOver.svelte";
	import type { BenchmarkScenarioSummary } from "../../../find/types";
	import { scenarioTaskType, splitDatasetsByFit } from "../../../find/scenario-fit";

	interface Props {
		orgId: string;
		canCreate?: boolean;
		/** Only this project's datasets are offered, and new ones are saved here. */
		projectId: string;
		scenarioId?: string;
		/** Lists datasets that fit this scenario first and says what a good dataset holds. */
		scenario?: BenchmarkScenarioSummary | null;
		libraryHref?: string;
		matchPrompt?: { prompt: string; context?: string };
		/** The name a dataset built from `matchPrompt` starts with. */
		promptDatasetName?: string;
		datasets: DatasetDisplay[];
		loading: boolean;
		selectedDatasetId: string;
		selectedDatasetVersion: number;
		onselect: (dataset: DatasetDisplay, version?: number) => void;
		onimported: (dataset: DatasetDisplay) => void | Promise<void>;
	}

	let {
		orgId,
		canCreate = false,
		projectId,
		scenarioId,
		scenario = null,
		libraryHref,
		matchPrompt,
		promptDatasetName,
		datasets,
		loading,
		selectedDatasetId,
		selectedDatasetVersion,
		onselect,
		onimported,
	}: Props = $props();

	let searchQuery = $state("");
	let createIntent = $state<DatasetAddIntent | null>(null);
	let resumeJobId = $state<string>();
	let jobsRefresh = $state(0);
	let previewOpen = $state(false);
	let promptSource = $state<PromptCaseSource>();

	const selectedDataset = $derived(
		datasets.find((d) => d._id === selectedDatasetId) ?? null,
	);

	const filteredDatasets = $derived.by(() => {
		const rows = datasets;
		const q = searchQuery.trim().toLowerCase();
		if (!q) return rows;
		return rows.filter((d) => d.name.toLowerCase().includes(q));
	});

	const groups = $derived(splitDatasetsByFit(filteredDatasets, scenario));

	const selectedVersions = $derived(selectedDataset ? readyDatasetVersions(selectedDataset) : []);

	function openCreate(intent: DatasetAddIntent, jobId?: string) {
		promptSource = undefined;
		resumeJobId = jobId;
		createIntent = intent;
	}

	let copyState = $state<"idle" | "copied" | "failed">("idle");

	async function copyMatchPrompt() {
		try {
			await navigator.clipboard.writeText([matchPrompt?.prompt, matchPrompt?.context].filter(Boolean).join("\n\n"));
			copyState = "copied";
		} catch {
			copyState = "failed";
		}
	}

	function startFromMatch() {
		if (!matchPrompt) return;
		openCreate("upload");
		promptSource = {
			prompt: matchPrompt.prompt,
			...(matchPrompt.context ? { context: matchPrompt.context } : {}),
			datasetName: promptDatasetName?.trim() ? `${promptDatasetName.trim()} cases` : "Cases from my prompt",
			taskType: scenarioTaskType(scenario),
		};
	}

	function closeCreate() {
		if (createIntent === "generate") jobsRefresh++;
		createIntent = null;
		resumeJobId = undefined;
	}
</script>

{#snippet rows(list: DatasetDisplay[])}
	<div class="divide-y divide-slate-100 dark:divide-gray-800">
		{#each list as dataset (dataset._id)}
			{@const selected = selectedDatasetId === dataset._id}
			{@const latest = readyDatasetVersions(dataset)[0]}
			<DatasetListRow {dataset} {selected}
				version={selected ? selectedDatasetVersion : latest?.version ?? 0}
				disabled={!latest}
				onclick={() => {
					if (!selected && latest) onselect(dataset, latest.version);
				}} />
		{/each}
	</div>
{/snippet}

<div class="min-w-0 space-y-4">
	{#if matchPrompt}
		<details class="card p-4" open={!selectedDatasetId}>
			<summary class="cursor-pointer font-semibold">Prompt from the Quick Compare</summary>
			<p class="mt-2 text-sm text-slate-600 dark:text-slate-400">Choose a dataset below{canCreate ? ", or turn this prompt into test cases" : ""}.</p>
			<pre class="mt-2 wrap-anywhere whitespace-pre-wrap rounded bg-slate-50 p-3 text-sm dark:bg-gray-800">{matchPrompt.prompt}</pre>
			{#if matchPrompt.context}
				<p class="mt-2 text-sm font-medium">Context</p>
				<pre class="wrap-anywhere whitespace-pre-wrap rounded bg-slate-50 p-3 text-sm dark:bg-gray-800">{matchPrompt.context}</pre>
			{/if}
			<div class="mt-3 flex flex-wrap items-center gap-2">
				{#if canCreate}<button type="button" class="btn btn--secondary btn--sm" onclick={startFromMatch}>Create cases from this prompt</button>{/if}
				<button type="button" class="btn btn--ghost btn--sm" onclick={copyMatchPrompt}>{copyState === "copied" ? "Copied" : "Copy prompt and context"}</button>
				{#if copyState === "failed"}<p role="alert" class="text-sm text-danger">Could not copy. Select the text above instead.</p>{/if}
			</div>
		</details>
	{/if}
	<div class="flex flex-wrap items-center justify-between gap-3">
		<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Choose a dataset</h2>
		<div class="flex flex-wrap items-center gap-2">
			{#if libraryHref}<a class="btn btn--ghost text-sm" href={libraryHref}>Open library</a>{/if}
			{#if canCreate}<DatasetAddButton onadd={openCreate} />{/if}
		</div>
	</div>
	{#if canCreate}
		<DatasetGenerationDrafts {orgId} {projectId} refresh={jobsRefresh}
			onresume={(jobId) => openCreate("generate", jobId)} />
	{/if}

	{#if scenario?.goldenDatasetRequirements}
		<div class="rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-900/40 px-4 py-3">
			<p class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">What a good dataset looks like</p>
			<p class="mt-1 text-sm text-slate-700 dark:text-slate-300">{scenario.goldenDatasetRequirements}</p>
		</div>
	{/if}

	<div class="card overflow-hidden">
		<div
			class="px-4 py-3 border-b border-slate-200 dark:border-gray-700 bg-slate-50/80 dark:bg-gray-800/40 space-y-3"
		>
			<div class="flex flex-col sm:flex-row sm:items-end gap-3">
				<div class="flex-1">
					<label for="dataset-search" class="form-label text-xs">Search</label>
					<input
						id="dataset-search"
						type="search"
						class="form-input text-sm"
						placeholder="Filter by name…"
						bind:value={searchQuery}
					/>
				</div>
			</div>
		</div>

		<div class="max-h-[min(52vh,32rem)] overflow-y-auto">
			{#if loading}
				<div class="p-6 space-y-2">
					{#each Array(4) as _}
						<div class="h-14 bg-slate-100 dark:bg-gray-800 rounded-lg animate-pulse"></div>
					{/each}
				</div>
			{:else if filteredDatasets.length === 0}
				<div class="p-8 text-center">
					<p class="text-sm text-slate-600 dark:text-slate-400 mb-1">
						{#if datasets.length === 0}
							No datasets yet.
						{:else}
							No datasets match your search.
						{/if}
					</p>
					{#if datasets.length === 0 && canCreate && matchPrompt}
						<p class="mb-3 text-xs text-slate-500 dark:text-slate-400">Start from your Quick Compare prompt. A few more cases are drafted for you.</p>
						<button type="button" class="btn btn--primary" onclick={startFromMatch}>Create cases from this prompt</button>
					{:else if datasets.length === 0 && canCreate}
						<p class="text-xs text-slate-500 dark:text-slate-400">Use Add dataset to get started.</p>
					{/if}
				</div>
			{:else if scenario}
				<p class="px-4 pt-3 pb-1 text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Fits {scenario.title}</p>
				{#if groups.fitting.length}
					{@render rows(groups.fitting)}
				{:else}
					<div class="px-4 pb-3 text-sm text-slate-600 dark:text-slate-400">
						No datasets fit this scenario yet.
						{#if canCreate}
							<button type="button" class="link" onclick={() => openCreate("templates")}>Start from its sample</button>
							or <button type="button" class="link" onclick={() => openCreate("generate")}>generate cases</button>.
						{/if}
					</div>
				{/if}
				{#if groups.other.length}
					<p class="px-4 pt-3 pb-1 border-t border-slate-100 dark:border-gray-800 text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Other datasets</p>
					{@render rows(groups.other)}
				{/if}
			{:else}
				{@render rows(filteredDatasets)}
			{/if}
		</div>
	</div>
	{#if selectedDataset && selectedVersions.length}
		<div class="flex flex-wrap items-center gap-3">
			<label class="flex items-center gap-2 text-sm">
				Version
				<select class="form-input text-sm" value={selectedDatasetVersion}
					onchange={(event) => onselect(selectedDataset, Number(event.currentTarget.value))}>
					{#each selectedVersions as version (version.version)}
						<option value={version.version}>v{version.version} · {version.sampleCount} records</option>
					{/each}
				</select>
			</label>
			<button type="button" class="btn btn--secondary text-sm" aria-expanded={previewOpen}
				onclick={() => (previewOpen = !previewOpen)}>
				{previewOpen ? "Hide preview" : "Preview records"}
			</button>
		</div>
		{#if previewOpen && selectedDatasetVersion > 0}
			{#key selectedDataset._id}
				<DatasetRecords {orgId} dataset={selectedDataset} selectedVersion={selectedDatasetVersion} pageSize={5} />
			{/key}
		{/if}
	{/if}
</div>

{#if createIntent && canCreate}
	<DatasetImportSlideOver
		{orgId}
		{projectId}
		{scenarioId}
		intent={createIntent}
		{promptSource}
		resumeSynthesisJobId={resumeJobId}
		{onimported}
		onclose={closeCreate}
	/>
{/if}
