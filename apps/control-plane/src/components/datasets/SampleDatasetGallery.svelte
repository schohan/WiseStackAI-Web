<script lang="ts">
	import DatasetRecordSlideOver from "./DatasetRecordSlideOver.svelte";
	import type { ExpectedAssertion, JsonValue } from "../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";
	import {
		expectedPreviewText,
		jsonPreviewText,
	} from "../../lib/features/golden-datasets/workflows/datasets/sample-catalog/preview-text";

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
		input: JsonValue | string;
		expected?: ExpectedAssertion;
		expectedOutput?: string;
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
		scenarioIdFilter?: string;
		/** When set, imports use this team (e.g. evaluation wizard’s selected team). */
		importTeamId?: string | null;
		/** After successful import; parent should refetch datasets. */
		onimported?: (dataset: OrgDataset) => void | Promise<void>;
		/** `gallery` = list + preview panel; `accordion` = collapsible rows for wizards. */
		variant?: "gallery" | "accordion";
		/** Auto-open first sample preview on load (gallery default). */
		autoSelectFirst?: boolean;
	}

	let {
		orgId,
		teams,
		canCreate,
		scenarioIdFilter,
		importTeamId = null,
		onimported,
		variant = "gallery",
		autoSelectFirst = variant === "gallery",
	}: Props = $props();

	let catalog = $state<CatalogEntry[]>([]);
	let orgDatasets = $state<OrgDataset[]>([]);
	let loading = $state(true);
	let listError = $state<string | null>(null);

	let selectedSampleId = $state<string | null>(null);
	let previewLoading = $state(false);
	let previewError = $state<string | null>(null);
	let previewEntry = $state<CatalogEntry | null>(null);
	let previewRows = $state<GoldenSampleRow[]>([]);

	let selectedTeamId = $state(teams[0]?._id ?? "");
	let importLoading = $state(false);
	let importError = $state<string | null>(null);

	let expandedSampleId = $state<string | null>(null);
	let recordOpen = $state(false);
	let recordTitle = $state("Row");
	let record = $state<Record<string, unknown> | null>(null);

	function openRow(row: GoldenSampleRow, index: number) {
		record = row as unknown as Record<string, unknown>;
		recordTitle = `Row ${index + 1}`;
		recordOpen = true;
	}

	function closeRecord() {
		recordOpen = false;
	}

	function onRowKey(event: KeyboardEvent, row: GoldenSampleRow, index: number) {
		if (event.key !== "Enter" && event.key !== " ") return;
		event.preventDefault();
		openRow(row, index);
	}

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
		if (categoryFilter === "all") return catalog;
		return catalog.filter((c) => c.category === categoryFilter);
	});

	function truncate(str: string, max: number): string {
		if (str.length <= max) return str;
		return str.slice(0, max) + "…";
	}

	function rowInput(row: GoldenSampleRow): string {
		return jsonPreviewText(row.input);
	}

	function rowExpected(row: GoldenSampleRow): string {
		if (typeof row.expectedOutput === "string" && row.expectedOutput.length > 0) {
			return row.expectedOutput;
		}
		return expectedPreviewText(row.expected);
	}

	let catalogLoadedForOrgId = $state<string | null>(null);

	async function loadAll(force = false) {
		if (!orgId) return;
		if (!force && catalogLoadedForOrgId === orgId) return;

		const id = orgId;
		const filter = categoryFilter;
		loading = true;
		listError = null;
		try {
			const [cRes, dRes] = await Promise.all([
				fetch("/api/sample-datasets"),
				fetch(`/api/orgs/${orgId}/datasets`),
			]);
			if (!cRes.ok) {
				const data = (await cRes.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to load dataset templates");
			}
			const cData = (await cRes.json()) as { catalog: CatalogEntry[] };
			const matching = cData.catalog.filter((entry) => entry.scenarioId === scenarioIdFilter);
			catalog = matching.length ? matching : cData.catalog;

			if (dRes.ok) {
				const dData = (await dRes.json()) as { datasets: OrgDataset[] };
				orgDatasets = dData.datasets;
			} else {
				orgDatasets = [];
			}

			const visible =
				filter === "all"
					? catalog
					: catalog.filter((c) => c.category === filter);
			if (autoSelectFirst) {
				const pick = visible[0] ?? catalog[0];
				if (pick) await selectSample(pick.id);
			}
			catalogLoadedForOrgId = id;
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

		if (variant === "accordion") {
			expandedSampleId = expandedSampleId === id ? null : id;
			if (expandedSampleId !== id) {
				previewError = null;
				previewEntry = null;
				previewRows = [];
				return;
			}
		}

		previewLoading = true;
		previewError = null;
		const requestId = id;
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
			if (selectedSampleId !== requestId) return;
			previewEntry = data.entry;
			previewRows = data.preview;
		} catch (e) {
			if (selectedSampleId !== requestId) return;
			previewError = e instanceof Error ? e.message : "Preview failed";
			previewEntry = null;
			previewRows = [];
		} finally {
			if (selectedSampleId === requestId) previewLoading = false;
		}
	}

	async function useExistingImport() {
		if (!selectedSampleId) return;
		const existing = findImportedDataset(selectedSampleId);
		if (existing) await onimported?.(existing);
	}

	function useTemplateLabel(sampleId: string): string {
		if (importLoading && selectedSampleId === sampleId) return "Adding…";
		return "Add dataset";
	}

	async function attachSample(entryId: string, event?: MouseEvent) {
		event?.stopPropagation();
		selectedSampleId = entryId;
		importError = null;
		if (importedSampleIds.has(entryId)) {
			await useExistingImport();
			return;
		}
		await importSelected();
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
				await loadAll(true);
				await onimported?.(dataset);
			}
		} catch (e) {
			importError = e instanceof Error ? e.message : "Import failed";
		} finally {
			importLoading = false;
		}
	}

	$effect(() => {
		const id = orgId;
		if (!id || catalogLoadedForOrgId === id) return;
		void loadAll();
	});
</script>

<div class="space-y-6">
	{#if variant === "gallery"}
		<div class="space-y-4">
			<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
			<div>
				<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Dataset templates</h2>
				<p class="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
					Curated starters by use case — import to explore the product without uploading your own files.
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

		<div class="flex flex-wrap gap-2">
			{#each categories as cat (cat)}
				<button
					type="button"
					class="px-3 py-1.5 rounded-full text-xs font-medium transition-colors {categoryFilter === cat
						? 'bg-primary text-white'
						: 'bg-slate-100 dark:bg-gray-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-gray-700'}"
					onclick={() => {
						categoryFilter = cat;
						if (autoSelectFirst) {
							const first = visibleCatalog[0];
							if (first) void selectSample(first.id);
						} else {
							expandedSampleId = null;
							selectedSampleId = null;
							previewEntry = null;
							previewRows = [];
						}
					}}
				>
					{cat === "all" ? "All categories" : cat}
				</button>
			{/each}
		</div>
		</div>
	{:else}
		<div class="card overflow-hidden">
			<div
				class="px-4 py-3 border-b border-slate-200 dark:border-gray-700 bg-slate-50/80 dark:bg-gray-800/40 flex flex-col sm:flex-row sm:items-end gap-3"
			>
				<div class="flex-1">
					<p class="text-sm text-slate-600 dark:text-slate-400">
						Expand a template to preview rows, then use it for your evaluation.
					</p>
				</div>
				<div class="sm:w-48">
					<label for="sample-category" class="form-label text-xs">Category</label>
					<select
						id="sample-category"
						class="form-input text-sm"
						bind:value={categoryFilter}
						onchange={() => {
							expandedSampleId = null;
							selectedSampleId = null;
							previewEntry = null;
							previewRows = [];
						}}
					>
						{#each categories as cat (cat)}
							<option value={cat}>{cat === "all" ? "All categories" : cat}</option>
						{/each}
					</select>
				</div>
			</div>

			{#if loading}
				<div class="p-4 space-y-2">
					{#each Array(4) as _, i (i)}
						<div class="h-12 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
					{/each}
				</div>
			{:else if visibleCatalog.length === 0}
				<p class="text-sm text-slate-500 dark:text-slate-400 p-4">No templates match this filter.</p>
			{:else}
				<div class="divide-y divide-slate-200 dark:divide-gray-700 max-h-[min(52vh,32rem)] overflow-y-auto">
					{#each visibleCatalog as entry (entry.id)}
						{@const expanded = expandedSampleId === entry.id}
						<div>
							<div
								class="flex items-center gap-3 px-4 py-3 transition-colors
									{expanded ? 'bg-primary/5' : 'hover:bg-slate-50 dark:hover:bg-gray-800/50'}"
							>
								<button
									type="button"
									class="flex flex-1 items-center gap-3 min-w-0 text-left"
									aria-expanded={expanded}
									onclick={() => selectSample(entry.id)}
								>
									<svg
										class="w-4 h-4 shrink-0 text-slate-400 transition-transform {expanded ? 'rotate-90' : ''}"
										viewBox="0 0 20 20"
										fill="currentColor"
										aria-hidden="true"
									>
										<path
											fill-rule="evenodd"
											d="M7.21 14.77a.75.75 0 01.02-1.06L10.94 10 7.23 6.29a.75.75 0 111.06-1.06l4.25 4.25a.75.75 0 010 1.06l-4.25 4.25a.75.75 0 01-1.06-.02z"
											clip-rule="evenodd"
										/>
									</svg>
									<div class="flex-1 min-w-0">
										<div class="flex items-center gap-2 flex-wrap">
											<p class="text-sm font-medium text-slate-900 dark:text-white">{entry.title}</p>
											<span class="text-xs text-slate-500 dark:text-slate-400">{entry.category}</span>
											{#if importedSampleIds.has(entry.id)}
												<span class="badge badge--success text-[10px]">In library</span>
											{/if}
										</div>
										<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
											{entry.description}
										</p>
									</div>
									<span class="text-xs text-slate-400 shrink-0 hidden sm:inline">{entry.sampleCount} records</span>
								</button>
							</div>

							{#if expanded}
								<div class="px-4 pb-4 border-t border-slate-100 dark:border-gray-800 bg-white dark:bg-gray-900/20">
									{#if previewLoading}
										<p class="text-sm text-slate-500 py-3">Loading preview…</p>
									{:else if previewError}
										<p class="text-sm text-amber-800 dark:text-amber-100 py-3">{previewError}</p>
									{:else if previewEntry}
										<p class="text-xs text-slate-500 dark:text-slate-400 py-3">{previewEntry.description}</p>
										<p class="text-xs font-medium text-slate-500 uppercase tracking-wide mb-2">
											Preview (first {previewRows.length} rows)
										</p>
										<div class="overflow-x-auto border border-slate-200 dark:border-gray-700 rounded-lg mb-4">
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
														<tr
															class="cursor-pointer border-t border-slate-100 hover:bg-slate-50 dark:border-gray-800 dark:hover:bg-gray-800/60"
															tabindex="0"
															role="button"
															aria-label="View full row {i + 1}"
															onclick={() => openRow(row, i)}
															onkeydown={(event) => onRowKey(event, row, i)}
														>
															<td class="p-2 text-slate-400 align-top">{i + 1}</td>
															<td class="p-2 text-slate-700 dark:text-slate-300 align-top max-w-[14rem]">{truncate(rowInput(row), 120)}</td>
															<td class="p-2 text-slate-700 dark:text-slate-300 align-top max-w-[14rem]">{truncate(rowExpected(row), 120)}</td>
														</tr>
													{/each}
												</tbody>
											</table>
										</div>
										{#if canCreate}
											<div class="flex justify-end">
												<button
													type="button"
													class="btn btn--secondary text-xs"
													disabled={importLoading || !effectiveTeamId}
													onclick={(e) => attachSample(entry.id, e)}
												>
													{useTemplateLabel(entry.id)}
												</button>
											</div>
										{/if}
									{/if}
								</div>
							{/if}
						</div>
					{/each}
				</div>
			{/if}
		</div>
	{/if}

	{#if variant === "gallery"}
		<div class="space-y-4 pt-2">
		{#if listError}
			<div class="rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-3 text-sm text-red-800 dark:text-red-200">
				{listError}
				<button type="button" class="underline ml-2" onclick={() => loadAll(true)}>Retry</button>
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
			<p class="text-sm text-slate-500 dark:text-slate-400">No templates match this filter.</p>
		{:else}
			<div class="grid gap-5 lg:grid-cols-[minmax(18rem,2fr)_minmax(0,3fr)]">
				<div class="space-y-2 max-h-[min(36rem,58vh)] overflow-y-auto p-2">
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
									<span class="badge badge--success text-[10px] shrink-0">In library</span>
								{/if}
							</div>
							<p class="text-xs text-slate-500 dark:text-slate-400 mt-2 line-clamp-2">{entry.description}</p>
							<span class="text-[10px] uppercase tracking-wide text-slate-400 mt-2 inline-block">{entry.sampleCount} records</span>
						</button>
					{/each}
				</div>

				<div class="card p-4 min-h-[20rem]">
					{#if previewLoading}
						<p class="text-sm text-slate-500">Loading preview…</p>
					{:else if previewError}
						<p class="text-sm text-amber-800 dark:text-amber-100">{previewError}</p>
					{:else if previewEntry}
						<div class="flex items-start justify-between gap-2 mb-3">
							<div>
								<h3 class="text-sm font-semibold text-slate-900 dark:text-white">{previewEntry.title}</h3>
								<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">{previewEntry.description}</p>
							</div>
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
										<tr
											class="cursor-pointer border-t border-slate-100 hover:bg-slate-50 dark:border-gray-800 dark:hover:bg-gray-800/60"
											tabindex="0"
											role="button"
											aria-label="View full row {i + 1}"
											onclick={() => openRow(row, i)}
											onkeydown={(event) => onRowKey(event, row, i)}
										>
											<td class="p-2 text-slate-400 align-top">{i + 1}</td>
											<td class="p-2 text-slate-700 dark:text-slate-300 align-top max-w-[14rem]">{truncate(rowInput(row), 120)}</td>
											<td class="p-2 text-slate-700 dark:text-slate-300 align-top max-w-[14rem]">{truncate(rowExpected(row), 120)}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
						{#if canCreate}
							<div class="flex justify-end mt-3">
								<button
									type="button"
									class="btn btn--secondary text-xs"
									disabled={importLoading || !effectiveTeamId}
									onclick={(e) => attachSample(previewEntry.id, e)}
								>
									{useTemplateLabel(previewEntry.id)}
								</button>
							</div>
						{/if}
					{:else}
						<p class="text-sm text-slate-500">Select a template to preview.</p>
					{/if}
				</div>
			</div>
		{/if}
		</div>
	{:else if importError}
		<div class="rounded-md bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 p-3 text-sm text-amber-900 dark:text-amber-100">
			{importError}
		</div>
	{/if}

	{#if !canCreate}
		<p class="text-xs text-slate-500 dark:text-slate-400">You don’t have permission to import datasets. Ask an admin for dataset.create access.</p>
	{/if}

	<DatasetRecordSlideOver
		open={recordOpen}
		title={recordTitle}
		subtitle={previewEntry?.title}
		{record}
		onclose={closeRecord}
	/>
</div>
