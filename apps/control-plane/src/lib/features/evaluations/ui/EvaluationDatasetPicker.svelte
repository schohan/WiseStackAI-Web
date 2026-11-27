<script lang="ts">
	import DatasetAddButton from "../../../../components/datasets/DatasetAddButton.svelte";
	import DatasetGenerationDrafts from "../../../../components/datasets/DatasetGenerationDrafts.svelte";
	import DatasetListRow from "../../../../components/datasets/DatasetListRow.svelte";
	import DatasetRecords from "../../../../components/datasets/DatasetRecords.svelte";
	import type { Sample } from "../../../../components/datasets/intake/types";
	import { readyDatasetVersions, type DatasetAddIntent, type DatasetDisplay } from "../../../../components/datasets/dataset-display";
	import DatasetImportSlideOver from "../../../../components/datasets/DatasetImportSlideOver.svelte";

	interface Team {
		_id: string;
		name: string;
	}

	interface Props {
		orgId: string;
		teams: Team[];
		activeTeamId: string;
		canCreate?: boolean;
		presetId?: string;
		evaluationId?: string;
		scenarioId?: string;
		libraryHref?: string;
		matchPrompt?: { prompt: string; context?: string };
		datasets: DatasetDisplay[];
		loading: boolean;
		selectedDatasetId: string;
		selectedDatasetVersion: number;
		onselect: (dataset: DatasetDisplay, version?: number) => void;
		onimported: (dataset: DatasetDisplay) => void | Promise<void>;
	}

	let {
		orgId,
		teams,
		activeTeamId,
		canCreate = false,
		presetId,
		evaluationId,
		scenarioId,
		libraryHref,
		matchPrompt,
		datasets,
		loading,
		selectedDatasetId,
		selectedDatasetVersion,
		onselect,
		onimported,
	}: Props = $props();

	let scopeFilter = $state<"all" | "org" | "team" | "evaluation">("all");
	let searchQuery = $state("");
	let createIntent = $state<DatasetAddIntent | null>(null);
	let resumeJobId = $state<string>();
	let jobsRefresh = $state(0);
	let previewOpen = $state(false);
	let initialSample = $state<Sample>();

	const selectedDataset = $derived(
		datasets.find((d) => d._id === selectedDatasetId) ?? null,
	);

	const filteredDatasets = $derived.by(() => {
		let rows = datasets;
		if (scopeFilter === "org") {
			rows = rows.filter((d) => d.scope === "org" || (!d.scope && !d.teamId));
		} else if (scopeFilter === "team") {
			rows = rows.filter((d) => d.scope === "team" || (!d.scope && !!d.teamId));
		} else if (scopeFilter === "evaluation") {
			rows = rows.filter((d) => d.scope === "evaluation");
		}

		const q = searchQuery.trim().toLowerCase();
		if (!q) return rows;
		return rows.filter((d) => d.name.toLowerCase().includes(q));
	});

	const selectedVersions = $derived(selectedDataset ? readyDatasetVersions(selectedDataset) : []);

	function openCreate(intent: DatasetAddIntent, jobId?: string) {
		initialSample = undefined;
		resumeJobId = jobId;
		createIntent = intent;
	}

	function startFromMatch() {
		if (!matchPrompt) return;
		openCreate("upload");
		initialSample = {
			id: crypto.randomUUID(),
			kind: "text_generation",
			input: matchPrompt.prompt,
			context: matchPrompt.context,
			expected: { type: "equals", value: "" },
			environment: {},
			metadata: {},
			tags: [],
		};
	}

	function closeCreate() {
		if (createIntent === "generate") jobsRefresh++;
		createIntent = null;
		resumeJobId = undefined;
	}
</script>

<div class="min-w-0 space-y-4">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Choose a dataset</h2>
		<div class="flex flex-wrap items-center gap-2">
			{#if libraryHref}<a class="btn btn--ghost text-sm" href={libraryHref}>Open library</a>{/if}
			{#if canCreate && matchPrompt}<button type="button" class="btn btn--secondary" onclick={startFromMatch}>Build dataset from prompt</button>{/if}
			{#if canCreate}<DatasetAddButton onadd={openCreate} />{/if}
		</div>
	</div>
	{#if canCreate}
		<DatasetGenerationDrafts {orgId} {activeTeamId} {evaluationId} refresh={jobsRefresh}
			onresume={(jobId) => openCreate("generate", jobId)} />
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
				<div class="sm:w-44">
					<label for="dataset-scope" class="form-label text-xs">Scope</label>
					<select id="dataset-scope" class="form-input text-sm" bind:value={scopeFilter}>
						<option value="all">All accessible</option>
						<option value="org">Organization</option>
						<option value="team">Team</option>
						<option value="evaluation">This evaluation</option>
					</select>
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
							No datasets match your filters.
						{/if}
					</p>
					{#if datasets.length === 0 && canCreate}
						<p class="text-xs text-slate-500 dark:text-slate-400">Use Add dataset to get started.</p>
					{/if}
				</div>
			{:else}
				<div class="divide-y divide-slate-100 dark:divide-gray-800">
					{#each filteredDatasets as dataset (dataset._id)}
						{@const selected = selectedDatasetId === dataset._id}
						{@const latest = readyDatasetVersions(dataset)[0]}
						<DatasetListRow {dataset} {teams} {selected}
							version={selected ? selectedDatasetVersion : latest?.version ?? 0}
							disabled={!latest}
							onclick={() => {
								if (!selected && latest) onselect(dataset, latest.version);
							}} />
					{/each}
				</div>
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
		{teams}
		importTeamId={activeTeamId}
		{presetId}
		{evaluationId}
		{scenarioId}
		allowEvaluationScope={!!evaluationId}
		intent={createIntent}
		{initialSample}
		resumeSynthesisJobId={resumeJobId}
		{onimported}
		onclose={closeCreate}
	/>
{/if}
