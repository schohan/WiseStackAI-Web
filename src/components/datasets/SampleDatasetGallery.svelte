<script lang="ts">
	interface Team {
		_id: string;
		name: string;
	}

	interface CatalogEntry {
		id: string;
		scenarioId: string;
		title: string;
		description: string;
		sampleCount: number;
		format: string;
		evaluationCriteria: string[];
		category: string;
	}

	interface GoldenSampleRow {
		input: string;
		expectedOutput: string;
		evaluationCriteria?: string[];
	}

	interface OrgDataset {
		_id: string;
		name: string;
		teamId: string;
		sampleId?: string;
		isSample?: boolean;
		currentVersion: number;
		versions: Array<{ version: number; sampleCount: number }>;
	}

	interface Props {
		orgId: string;
		teams: Team[];
		canCreate: boolean;
		/** When set, only the matching scenario sample is shown (wizard flow). */
		scenarioIdFilter?: string | null;
		/** When set, imports use this team (e.g. evaluation wizard’s selected team). */
		importTeamId?: string | null;
		/** After successful import; parent should refetch datasets. */
		onimported?: (dataset: OrgDataset) => void;
	}

	let {
		orgId,
		teams,
		canCreate,
		scenarioIdFilter = null,
		importTeamId = null,
		onimported,
	}: Props = $props();

	let catalog = $state<CatalogEntry[]>([]);
	let orgDatasets = $state<OrgDataset[]>([]);
	let loading = $state(true);
	let listError = $state<string | null>(null);

	let selectedSampleId = $state<string | null>(null);
	let previewLoading = $state(false);
	let previewEntry = $state<CatalogEntry | null>(null);
	let previewRows = $state<GoldenSampleRow[]>([]);

	let selectedTeamId = $state(teams[0]?._id ?? "");
	let importLoading = $state(false);
	let importError = $state<string | null>(null);

	let effectiveTeamId = $derived(
		importTeamId && importTeamId.length > 0 ? importTeamId : selectedTeamId,
	);

	let categoryFilter = $state<string>("all");

	let importedSampleIds = $derived(
		new Set(
			orgDatasets
				.filter((d) => d.isSample && d.sampleId)
				.map((d) => d.sampleId as string),
		),
	);

	let categories = $derived.by(() => {
		const uniq = [...new Set(catalog.map((c) => c.category))].sort();
		return ["all", ...uniq];
	});

	let visibleCatalog = $derived.by(() => {
		let rows = catalog;
		if (scenarioIdFilter) {
			rows = rows.filter((c) => c.scenarioId === scenarioIdFilter);
		} else if (categoryFilter !== "all") {
			rows = rows.filter((c) => c.category === categoryFilter);
		}
		return rows;
	});

	function truncate(str: string, max: number): string {
		if (str.length <= max) return str;
		return str.slice(0, max) + "…";
	}

	async function loadAll() {
		loading = true;
		listError = null;
		try {
			const [cRes, dRes] = await Promise.all([
				fetch("/api/sample-datasets"),
				fetch(`/api/orgs/${orgId}/datasets`),
			]);
			if (!cRes.ok) {
				const data = (await cRes.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to load sample catalog");
			}
			const cData = (await cRes.json()) as { catalog: CatalogEntry[] };
			catalog = cData.catalog;

			if (dRes.ok) {
				const dData = (await dRes.json()) as { datasets: OrgDataset[] };
				orgDatasets = dData.datasets;
			} else {
				orgDatasets = [];
			}

			const visible = scenarioIdFilter
				? cData.catalog.filter((c) => c.scenarioId === scenarioIdFilter)
				: categoryFilter === "all"
					? cData.catalog
					: cData.catalog.filter((c) => c.category === categoryFilter);
			const pick = visible[0] ?? cData.catalog[0];
			if (pick) {
				await selectSample(pick.id);
			}
		} catch (e) {
			listError = e instanceof Error ? e.message : "Failed to load";
		} finally {
			loading = false;
		}
	}

	function findImportedDataset(sampleId: string): OrgDataset | undefined {
		return orgDatasets.find((d) => d.isSample && d.sampleId === sampleId);
	}

	async function selectSample(id: string) {
		selectedSampleId = id;
		importError = null;

		previewLoading = true;
		try {
			const res = await fetch(`/api/sample-datasets/${encodeURIComponent(id)}`);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to load preview");
			}
			const data = (await res.json()) as {
				entry: CatalogEntry;
				preview: GoldenSampleRow[];
			};
			previewEntry = data.entry;
			previewRows = data.preview;
		} catch (e) {
			importError = e instanceof Error ? e.message : "Preview failed";
			previewEntry = null;
			previewRows = [];
		} finally {
			previewLoading = false;
		}
	}

	function useExistingImport() {
		if (!selectedSampleId) return;
		const existing = findImportedDataset(selectedSampleId);
		if (existing) onimported?.(existing);
	}

	async function importSelected() {
		if (!canCreate || !selectedSampleId || !selectedTeamId) return;
		importLoading = true;
		importError = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets/from-sample`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ sampleId: selectedSampleId, teamId: effectiveTeamId }),
			});
			const data = (await res.json().catch(() => ({}))) as Record<string, string> & OrgDataset;
			if (!res.ok) {
				throw new Error(data.error ?? `Import failed (${res.status})`);
			}
			const dataset = data as unknown as OrgDataset;
			if (dataset._id) {
				await loadAll();
				onimported?.(dataset);
			}
		} catch (e) {
			importError = e instanceof Error ? e.message : "Import failed";
		} finally {
			importLoading = false;
		}
	}

	$effect(() => {
		orgId;
		scenarioIdFilter;
		void loadAll();
	});
</script>

<div class="space-y-4">
	<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
		<div>
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Sample datasets</h2>
			<p class="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
				One curated starter per evaluation scenario — import to explore the product without uploading your own files.
			</p>
		</div>
		{#if importTeamId && importTeamId.length > 0}
			<p class="text-xs text-slate-500 dark:text-slate-400 shrink-0">
				Team:
				<strong class="text-slate-700 dark:text-slate-300">{teams.find((t) => t._id === importTeamId)?.name ?? "Selected team"}</strong>
			</p>
		{:else if teams.length > 1}
			<div class="shrink-0">
				<label for="sample-team" class="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Import into team</label>
				<select id="sample-team" class="form-input text-sm min-w-[10rem]" bind:value={selectedTeamId}>
					{#each teams as team (team._id)}
						<option value={team._id}>{team.name}</option>
					{/each}
				</select>
			</div>
		{/if}
	</div>

	{#if !scenarioIdFilter}
		<div class="flex flex-wrap gap-2">
			{#each categories as cat (cat)}
				<button
					type="button"
					class="px-3 py-1.5 rounded-full text-xs font-medium transition-colors {categoryFilter === cat
						? 'bg-primary text-white'
						: 'bg-slate-100 dark:bg-gray-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-gray-700'}"
					onclick={() => {
						categoryFilter = cat;
						const first = visibleCatalog[0];
						if (first) void selectSample(first.id);
					}}
				>
					{cat === "all" ? "All categories" : cat}
				</button>
			{/each}
		</div>
	{/if}

	{#if listError}
		<div class="rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-3 text-sm text-red-800 dark:text-red-200">
			{listError}
			<button type="button" class="underline ml-2" onclick={() => loadAll()}>Retry</button>
		</div>
	{/if}

	{#if importError}
		<div class="rounded-md bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 p-3 text-sm text-amber-900 dark:text-amber-100">
			{importError}
		</div>
	{/if}

	{#if loading}
		<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
			{#each Array(6) as _, i (i)}
				<div class="card p-4 animate-pulse h-24 bg-slate-100 dark:bg-gray-800 rounded-lg"></div>
			{/each}
		</div>
	{:else if visibleCatalog.length === 0}
		<p class="text-sm text-slate-500 dark:text-slate-400">No samples match this filter.</p>
	{:else}
		<div class="grid gap-4 lg:grid-cols-5">
			<div class="lg:col-span-2 space-y-2 max-h-[28rem] overflow-y-auto pr-1">
				{#each visibleCatalog as entry (entry.id)}
					<button
						type="button"
						class="w-full text-left card p-3 transition-all {selectedSampleId === entry.id
							? 'ring-2 ring-primary bg-primary/5'
							: 'hover:shadow-sm'}"
						onclick={() => selectSample(entry.id)}
					>
						<div class="flex items-start justify-between gap-2">
							<div>
								<p class="text-sm font-semibold text-slate-900 dark:text-white line-clamp-2">{entry.title}</p>
								<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{entry.category}</p>
							</div>
							{#if importedSampleIds.has(entry.id)}
								<span class="badge badge--success text-[10px] shrink-0">Imported</span>
							{/if}
						</div>
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-2 line-clamp-2">{entry.description}</p>
						<span class="text-[10px] uppercase tracking-wide text-slate-400 mt-2 inline-block">{entry.sampleCount} rows</span>
					</button>
				{/each}
			</div>

			<div class="lg:col-span-3 card p-4 min-h-[16rem]">
				{#if previewLoading}
					<p class="text-sm text-slate-500">Loading preview…</p>
				{:else if previewEntry}
					<div class="flex items-start justify-between gap-2 mb-3">
						<div>
							<h3 class="text-sm font-semibold text-slate-900 dark:text-white">{previewEntry.title}</h3>
							<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">{previewEntry.description}</p>
						</div>
						{#if canCreate}
							{#if importedSampleIds.has(previewEntry.id) && onimported}
								<button
									type="button"
									class="btn btn--primary text-sm shrink-0"
									onclick={useExistingImport}
								>
									Use this dataset
								</button>
							{:else}
								<button
									type="button"
									class="btn btn--primary text-sm shrink-0"
									disabled={importLoading || importedSampleIds.has(previewEntry.id) || !effectiveTeamId}
									onclick={importSelected}
								>
									{#if importLoading}
										Importing…
									{:else if importedSampleIds.has(previewEntry.id)}
										Already imported
									{:else}
										Import dataset
									{/if}
								</button>
							{/if}
						{/if}
					</div>
					<p class="text-xs font-medium text-slate-500 uppercase tracking-wide mb-2">Preview (first {previewRows.length} rows)</p>
					<div class="overflow-x-auto border border-slate-200 dark:border-gray-700 rounded-lg">
						<table class="w-full text-xs">
							<thead>
								<tr class="bg-slate-50 dark:bg-gray-800/80">
									<th class="text-left p-2 font-medium text-slate-600 dark:text-slate-300">#</th>
									<th class="text-left p-2 font-medium text-slate-600 dark:text-slate-300">Input</th>
									<th class="text-left p-2 font-medium text-slate-600 dark:text-slate-300">Expected</th>
								</tr>
							</thead>
							<tbody>
								{#each previewRows as row, i (i)}
									<tr class="border-t border-slate-100 dark:border-gray-800">
										<td class="p-2 text-slate-400 align-top">{i + 1}</td>
										<td class="p-2 text-slate-700 dark:text-slate-300 align-top max-w-[14rem]">{truncate(row.input, 120)}</td>
										<td class="p-2 text-slate-700 dark:text-slate-300 align-top max-w-[14rem]">{truncate(row.expectedOutput, 120)}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{:else}
					<p class="text-sm text-slate-500">Select a sample to preview.</p>
				{/if}
			</div>
		</div>
	{/if}

	{#if !canCreate}
		<p class="text-xs text-slate-500 dark:text-slate-400">You don’t have permission to import datasets. Ask an admin for dataset.create access.</p>
	{/if}
</div>
