<script lang="ts">
	import type { Snippet } from "svelte";
	import DatasetAddButton from "../../../../components/datasets/DatasetAddButton.svelte";
	import DatasetGenerationDrafts from "../../../../components/datasets/DatasetGenerationDrafts.svelte";
	import DatasetListRow from "../../../../components/datasets/DatasetListRow.svelte";
	import DatasetRecords from "../../../../components/datasets/DatasetRecords.svelte";
	import type { PromptCaseSource } from "../../../../components/datasets/intake/types";
	import { readyDatasetVersions, type DatasetAddIntent, type DatasetDisplay } from "../../../../components/datasets/dataset-display";
	import DatasetImportSlideOver from "../../../../components/datasets/DatasetImportSlideOver.svelte";
	import type { BenchmarkSourceMatch } from "../workflows/runs/benchmark.schema";
	import type { BenchmarkScenarioSummary } from "../../../find/types";
	import { datasetFitsScenario, scenarioTaskType, splitDatasetsByFit } from "../../../find/scenario-fit";
	import { SEARCH_THRESHOLD, matchesSearch } from "../../../find/project-tab-views";

	/** Datasets listed before "Show all". */
	const FIRST = 10;

	interface Props {
		orgId: string;
		canCreate?: boolean;
		/** Only this project's datasets are offered, and new ones are saved here. */
		projectId: string;
		scenarioId?: string;
		/** Lists datasets that fit this scenario first and says what a good dataset holds. */
		scenario?: BenchmarkScenarioSummary | null;
		libraryHref?: string;
		matchPrompt?: BenchmarkSourceMatch;
		/** The page already shows the prompt, so its box starts closed. */
		promptOnPage?: boolean;
		/** The name a dataset built from `matchPrompt` starts with. */
		promptDatasetName?: string;
		datasets: DatasetDisplay[];
		loading: boolean;
		/** Why the list could not be loaded. */
		loadError?: string | null;
		onretry?: () => void;
		selectedDatasetId: string;
		selectedDatasetVersion: number;
		onselect: (dataset: DatasetDisplay, version?: number) => void;
		onimported: (dataset: DatasetDisplay) => void | Promise<void>;
		/** What to know about the chosen dataset, shown under it. */
		checks?: Snippet;
	}

	let {
		orgId,
		canCreate = false,
		projectId,
		scenarioId,
		scenario = null,
		libraryHref,
		matchPrompt,
		promptOnPage = false,
		promptDatasetName,
		datasets,
		loading,
		loadError = null,
		onretry,
		selectedDatasetId,
		selectedDatasetVersion,
		onselect,
		onimported,
		checks,
	}: Props = $props();

	let searchQuery = $state("");
	let createIntent = $state<DatasetAddIntent | null>(null);
	let resumeJobId = $state<string>();
	let jobsRefresh = $state(0);
	let previewOpen = $state(false);
	let promptSource = $state<PromptCaseSource>();

	const uid = $props.id();
	let showAll = $state(false);

	const selectedDataset = $derived(datasets.find((dataset) => dataset._id === selectedDatasetId) ?? null);
	const searching = $derived(searchQuery.trim() !== "");
	const matching = $derived(datasets.filter((dataset) => matchesSearch(searchQuery, [dataset.name])));
	/** Fitting ones first, so "Show all" never hides a fit behind the rest. */
	const ordered = $derived.by(() => {
		const { fitting, other } = splitDatasetsByFit(matching, scenario);
		return [...fitting, ...other];
	});
	const limited = $derived(!showAll && !searching && ordered.length > FIRST);
	/** The chosen dataset stays listed whatever the search or the limit. */
	const listed = $derived.by(() => {
		const rows = limited ? ordered.slice(0, FIRST) : ordered;
		return selectedDataset && !rows.includes(selectedDataset) ? [...rows, selectedDataset] : rows;
	});
	const groups = $derived(splitDatasetsByFit(listed, scenario));
	/** Generating always makes questions about documents. */
	const canGenerate = $derived(!scenario || datasetFitsScenario({ taskType: "document_qa" }, scenario));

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
			...(matchPrompt.attachments ? { files: matchPrompt.attachments } : {}),
			...(matchPrompt.answer ? { answer: matchPrompt.answer } : {}),
			matchId: matchPrompt.matchId,
			takenNames: datasets.map((dataset) => dataset.name),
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
	<ul class="divide-y divide-line">
		{#each list as dataset (dataset._id)}
			{@const selected = selectedDatasetId === dataset._id}
			{@const latest = readyDatasetVersions(dataset)[0]}
			<li class={selected ? "bg-surface-accent" : ""}>
				<DatasetListRow {dataset} {selected} group="dataset-{uid}"
					version={selected ? selectedDatasetVersion : latest?.version ?? 0}
					disabled={!latest}
					onclick={() => { if (latest) onselect(dataset, latest.version); }} />
				{#if selected && selectedVersions.length > 0}
					<div class="space-y-3 px-4 pb-4 sm:pl-11">
						<div class="flex flex-wrap items-center gap-3">
							{#if selectedVersions.length > 1}
								<div class="max-w-full">
									<select class="form-select text-sm" aria-label="Version of {dataset.name}" value={selectedDatasetVersion}
										onchange={(event) => onselect(dataset, Number(event.currentTarget.value))}>
										{#each selectedVersions as version (version.version)}
											<option value={version.version}>v{version.version} · {version.sampleCount} {version.sampleCount === 1 ? "case" : "cases"}</option>
										{/each}
									</select>
								</div>
							{/if}
							<button type="button" class="btn btn--secondary btn--sm" aria-expanded={previewOpen} onclick={() => (previewOpen = !previewOpen)}>
								{previewOpen ? "Hide cases" : "Preview cases"}
							</button>
						</div>
						{@render checks?.()}
						{#if previewOpen}
							<DatasetRecords {orgId} {dataset} selectedVersion={selectedDatasetVersion} noun="case" pageSize={5} />
						{/if}
					</div>
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<div class="min-w-0 space-y-4">
	{#if matchPrompt}
		<details class="card p-4" open={!selectedDatasetId && !promptOnPage}>
			<summary class="cursor-pointer font-semibold">Prompt from the comparison</summary>
			<p class="mt-2 text-sm text-ink-muted">Choose a dataset below{canCreate ? ", or turn this prompt into test cases" : ""}.</p>
			<pre class="mt-2 wrap-anywhere whitespace-pre-wrap rounded bg-surface-muted p-3 text-sm">{matchPrompt.prompt}</pre>
			{#if matchPrompt.context}
				<p class="mt-2 text-sm font-medium">Context</p>
				<pre class="wrap-anywhere whitespace-pre-wrap rounded bg-surface-muted p-3 text-sm">{matchPrompt.context}</pre>
			{/if}
			<div class="mt-3 flex flex-wrap items-center gap-2">
				{#if canCreate}<button type="button" class="btn btn--secondary btn--sm" onclick={startFromMatch}>Create cases from this prompt</button>{/if}
				<button type="button" class="btn btn--ghost btn--sm" onclick={copyMatchPrompt}>{copyState === "copied" ? "Copied" : "Copy prompt and context"}</button>
				{#if copyState === "failed"}<p role="alert" class="text-error">Could not copy. Select the text above instead.</p>{/if}
			</div>
		</details>
	{/if}
	<div class="flex flex-wrap items-center justify-between gap-3">
		<h2 class="section-title">Choose a dataset</h2>
		<div class="flex flex-wrap items-center gap-2">
			{#if libraryHref}<a class="btn btn--ghost btn--sm" href={libraryHref}>Open library</a>{/if}
			{#if canCreate}<DatasetAddButton onadd={openCreate} />{/if}
		</div>
	</div>
	{#if scenario?.goldenDatasetRequirements}
		<!-- From lg the summary beside the list says this. -->
		<p class="text-sm text-ink-muted lg:hidden">{scenario.goldenDatasetRequirements}</p>
	{/if}

	{#if loadError}
		<div class="notice notice--danger flex flex-wrap items-center justify-between gap-3">
			<p role="alert">{loadError}</p>
			<button type="button" class="btn btn--secondary btn--sm" onclick={onretry}>Retry</button>
		</div>
	{/if}

	{#if datasets.length > SEARCH_THRESHOLD}
		<input type="search" class="form-input text-sm" placeholder="Search datasets" aria-label="Search datasets" bind:value={searchQuery} />
	{/if}

	{#if loading && datasets.length === 0}
		<div class="card space-y-2 p-4" role="status" aria-label="Loading datasets">
			{#each Array(4) as _}<div class="h-14 animate-pulse rounded-lg bg-surface-muted"></div>{/each}
		</div>
	{:else if datasets.length > 0}
		<fieldset class="card min-w-0 overflow-hidden">
			<legend class="sr-only">Dataset</legend>
			{#if searching && matching.length === 0}
				<p class="px-4 py-3 text-sm text-ink-muted" role="status">
					No datasets match “{searchQuery.trim()}”.
					<button type="button" class="link" onclick={() => (searchQuery = "")}>Show all</button>
				</p>
			{/if}
			{#if scenario}
				{#if groups.fitting.length > 0}
					<p class="eyebrow px-4 pt-3 pb-1">Fits {scenario.title}</p>
					{@render rows(groups.fitting)}
				{:else if !searching}
					<p class="px-4 py-3 text-sm text-ink-muted">
						No datasets fit {scenario.title} yet.
						{#if canCreate}
							<button type="button" class="link" onclick={() => openCreate("templates")}>Start from a template</button>{#if canGenerate},
								<button type="button" class="link" onclick={() => openCreate("generate")}>generate cases</button>{/if}
							or <button type="button" class="link" onclick={() => openCreate("upload")}>upload a file</button>.
						{/if}
					</p>
				{/if}
				{#if groups.other.length > 0}
					<p class="eyebrow border-t border-line px-4 pt-3 pb-1">Other datasets</p>
					{@render rows(groups.other)}
				{/if}
			{:else}
				{@render rows(listed)}
			{/if}
			{#if limited}
				<div class="border-t border-line px-4 py-3">
					<button type="button" class="btn btn--secondary btn--sm" onclick={() => (showAll = true)}>Show all {ordered.length} datasets</button>
				</div>
			{/if}
		</fieldset>
	{:else if !loadError}
		<div class="card p-8 text-center text-sm text-ink-muted">
			<p>No datasets in this project yet.</p>
			{#if canCreate && matchPrompt}
				<p class="mt-1">Start from your comparison's prompt, then add more cases like it.</p>
				<button type="button" class="btn btn--primary mt-3" onclick={startFromMatch}>Create cases from this prompt</button>
			{:else if canCreate}
				<p class="mt-1">
					<button type="button" class="link" onclick={() => openCreate("templates")}>Start from a template</button>{#if canGenerate},
						<button type="button" class="link" onclick={() => openCreate("generate")}>generate cases</button>{/if}
					or <button type="button" class="link" onclick={() => openCreate("upload")}>upload a file</button>.
				</p>
			{/if}
		</div>
	{/if}

	{#if canCreate}
		<DatasetGenerationDrafts {orgId} {projectId} refresh={jobsRefresh}
			onresume={(jobId) => openCreate("generate", jobId)} />
	{:else}
		<p class="text-sm text-ink-subtle">You can use this project's datasets but not add one. Ask a team admin for access.</p>
	{/if}
</div>

{#if createIntent && canCreate}
	<DatasetImportSlideOver
		{orgId}
		{projectId}
		{scenarioId}
		intent={createIntent}
		{promptSource}
		existingLabel="Use"
		resumeSynthesisJobId={resumeJobId}
		{onimported}
		onclose={closeCreate}
	/>
{/if}
