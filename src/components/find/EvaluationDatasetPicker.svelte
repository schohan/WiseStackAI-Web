<script lang="ts">
	import SampleDatasetGallery from "../datasets/SampleDatasetGallery.svelte";
	import DatasetImportSlideOver from "../datasets/DatasetImportSlideOver.svelte";

	interface Team {
		_id: string;
		name: string;
	}

	interface Dataset {
		_id: string;
		name: string;
		scope?: "org" | "team" | "evaluation";
		teamId: string | null;
		currentVersion: number;
		versions: Array<{ version: number; sampleCount: number }>;
		sampleId?: string;
		isSample?: boolean;
	}

	type DatasetSource = "library" | "samples" | "upload" | "generate";

	interface Props {
		orgId: string;
		teams: Team[];
		activeTeamId: string;
		canCreate?: boolean;
		presetId?: string;
		evaluationId?: string;
		datasets: Dataset[];
		loading: boolean;
		selectedDatasetId: string;
		selectedDatasetVersion: number;
		onselect: (dataset: Dataset, version?: number) => void;
		onimported: (dataset: Dataset) => void | Promise<void>;
	}

	let {
		orgId,
		teams,
		activeTeamId,
		canCreate = false,
		presetId,
		evaluationId,
		datasets,
		loading,
		selectedDatasetId,
		selectedDatasetVersion,
		onselect,
		onimported,
	}: Props = $props();

	let source = $state<DatasetSource>("library");
	let scopeFilter = $state<"all" | "org" | "team" | "evaluation">("all");
	let searchQuery = $state("");
	let showUploadSlideOver = $state(false);
	let sourceInitialized = $state(false);

	const selectedDataset = $derived(
		datasets.find((d) => d._id === selectedDatasetId) ?? null,
	);

	const filteredDatasets = $derived.by(() => {
		let rows = datasets;
		if (scopeFilter === "org") {
			rows = rows.filter((d) => d.scope === "org" || !d.teamId);
		} else if (scopeFilter === "team") {
			rows = rows.filter((d) => d.scope === "team" || d.teamId === activeTeamId);
		} else if (scopeFilter === "evaluation") {
			rows = rows.filter((d) => d.scope === "evaluation");
		}

		const q = searchQuery.trim().toLowerCase();
		if (!q) return rows;
		return rows.filter((d) => d.name.toLowerCase().includes(q));
	});

	const sampleCount = $derived.by(() => {
		if (!selectedDataset) return 0;
		const version = selectedDataset.versions.find(
			(v) => v.version === (selectedDatasetVersion || selectedDataset.currentVersion),
		);
		return version?.sampleCount ?? 0;
	});

	function scopeLabel(dataset: Dataset): string {
		if (dataset.scope === "evaluation") return "This evaluation";
		if (dataset.scope === "org" || !dataset.teamId) return "Organization";
		return "Team";
	}

	function switchSource(next: DatasetSource) {
		source = next;
		if (next === "upload" || next === "generate") {
			showUploadSlideOver = true;
		}
	}

	function clearSelection() {
		onselect({ _id: "", name: "", teamId: null, currentVersion: 0, versions: [] });
	}

	async function handleImported(dataset: Dataset) {
		await onimported(dataset);
		source = "library";
	}

	$effect(() => {
		if (sourceInitialized || loading) return;
		source = datasets.length > 0 ? "library" : "samples";
		sourceInitialized = true;
	});
</script>

<div class="flex flex-col lg:flex-row gap-4 lg:gap-6 items-start">
	<div class="flex-1 min-w-0 w-full space-y-4">
		<div
			class="inline-flex rounded-lg border border-slate-200 dark:border-gray-700 p-1 bg-slate-50 dark:bg-gray-900/40"
			role="tablist"
			aria-label="Dataset source"
		>
			{#each [
				{ id: "library", label: "Datasets", count: datasets.length },
				{ id: "samples", label: "Sample templates" },
				{ id: "upload", label: "Upload file" },
				{ id: "generate", label: "Generate" },
			] as tab (tab.id)}
				<button
					type="button"
					role="tab"
					aria-selected={source === tab.id}
					class="px-3 py-2 text-sm font-medium rounded-md transition-colors
						{source === tab.id
						? 'bg-white dark:bg-gray-800 text-slate-900 dark:text-white shadow-sm'
						: 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}"
					onclick={() => switchSource(tab.id as DatasetSource)}
				>
					{tab.label}
					{#if tab.count != null && tab.count > 0}
						<span class="ml-1 text-xs text-slate-400">({tab.count})</span>
					{/if}
				</button>
			{/each}
		</div>

		{#if source === "library"}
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
							<p class="text-xs text-slate-500 dark:text-slate-400 mb-4">
								Import a curated sample to get started, or upload your own golden dataset.
							</p>
							<div class="flex flex-wrap justify-center gap-2">
								<button
									type="button"
									class="btn btn--primary text-sm"
									onclick={() => (source = "samples")}
								>
									Browse sample templates
								</button>
								{#if canCreate}
									<button
										type="button"
										class="btn btn--secondary text-sm"
										onclick={() => switchSource("upload")}
									>
										Upload file
									</button>
								{/if}
							</div>
						</div>
					{:else}
						<div class="divide-y divide-slate-100 dark:divide-gray-800">
							{#each filteredDatasets as dataset (dataset._id)}
								{@const selected = selectedDatasetId === dataset._id}
								{@const count =
									dataset.versions.find((v) => v.version === dataset.currentVersion)
										?.sampleCount ?? 0}
								<button
									type="button"
									class="w-full flex items-center gap-3 px-4 py-3 text-left transition-colors
										{selected
										? 'bg-primary/5 ring-1 ring-inset ring-primary/30'
										: 'hover:bg-slate-50 dark:hover:bg-gray-800/50'}"
									aria-pressed={selected}
									onclick={() => onselect(dataset)}
								>
									<span
										class="w-4 h-4 shrink-0 rounded-full border-2 flex items-center justify-center
											{selected ? 'border-primary' : 'border-slate-300 dark:border-gray-600'}"
										aria-hidden="true"
									>
										{#if selected}
											<span class="w-2 h-2 rounded-full bg-primary"></span>
										{/if}
									</span>
									<div class="flex-1 min-w-0">
										<p class="text-sm font-medium text-slate-900 dark:text-white truncate">
											{dataset.name}
										</p>
										<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
											v{dataset.currentVersion} · {count} samples · {scopeLabel(dataset)}
											{#if dataset.isSample}
												· Sample
											{/if}
										</p>
									</div>
								</button>
							{/each}
						</div>
					{/if}
				</div>
			</div>
		{:else if source === "samples"}
			<SampleDatasetGallery
				{orgId}
				{teams}
				canCreate={canCreate}
				importTeamId={activeTeamId}
				variant="accordion"
				autoSelectFirst={false}
				onimported={handleImported}
			/>
		{:else if source === "upload" || source === "generate"}
			<div class="card p-8 text-center">
				<p class="text-sm text-slate-600 dark:text-slate-400 mb-1">
					{source === "generate"
						? "Generate goldens from documents or pasted contexts."
						: "Upload a CSV, JSON, or JSONL golden dataset."}
				</p>
				<p class="text-xs text-slate-500 dark:text-slate-400 mb-4">
					{source === "generate"
						? "Review and edit draft rows before saving."
						: "Your file should include input/expected-output pairs for evaluation."}
				</p>
				{#if canCreate}
					<button
						type="button"
						class="btn btn--primary text-sm"
						onclick={() => (showUploadSlideOver = true)}
					>
						Open {source === "generate" ? "generate" : "upload"} panel
					</button>
				{:else}
					<p class="text-xs text-slate-500 dark:text-slate-400">
						You don't have permission to create datasets. Use sample templates instead.
					</p>
				{/if}
			</div>
		{/if}
	</div>

	<aside
		class="w-full lg:w-72 shrink-0 lg:sticky lg:top-4 card overflow-hidden lg:max-h-[calc(100vh-8rem)]"
		aria-label="Selected dataset"
	>
		<div
			class="px-4 py-3 border-b border-slate-200 dark:border-gray-700 bg-slate-50/80 dark:bg-gray-800/40"
		>
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Attached dataset</h2>
			<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
				Required to score your models
			</p>
		</div>

		<div class="p-4">
			{#if selectedDataset}
				<div class="space-y-3">
					<div>
						<p class="text-sm font-medium text-slate-900 dark:text-white">
							{selectedDataset.name}
						</p>
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
							v{selectedDatasetVersion || selectedDataset.currentVersion} · {sampleCount} samples
						</p>
					</div>
					<button
						type="button"
						class="btn btn--ghost text-xs w-full text-danger hover:bg-danger/10"
						onclick={clearSelection}
					>
						Change selection
					</button>
				</div>
			{:else}
				<p class="text-xs text-slate-500 dark:text-slate-400">
					Select a dataset from your library, import a sample template, or upload a file.
				</p>
			{/if}
		</div>
	</aside>
</div>

{#if showUploadSlideOver}
	<DatasetImportSlideOver
		{orgId}
		{teams}
		{canCreate}
		importTeamId={activeTeamId}
		{presetId}
		{evaluationId}
		allowEvaluationScope={!!evaluationId}
		initialTab={source === "generate" ? "generate" : "upload"}
		onimported={(dataset) => {
			handleImported(dataset as Dataset);
			showUploadSlideOver = false;
			source = "library";
		}}
		onclose={() => {
			showUploadSlideOver = false;
			if ((source === "upload" || source === "generate") && !selectedDatasetId) {
				source = datasets.length > 0 ? "library" : "samples";
			}
		}}
	/>
{/if}
