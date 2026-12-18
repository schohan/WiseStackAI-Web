<script lang="ts">
	import { REGISTRY_ROUTES } from "../../lib/registry/routes";
	import {
		fetchCollectionEvalModels,
		listModelCollections,
		type ModelCollectionSummary,
	} from "../../lib/registry/model-collection-api";
	import type { ProjectMatchResult } from "../../lib/find";
	import ModelPickRow from "./ModelPickRow.svelte";

	interface Props {
		orgId: string;
		activeTeamId?: string;
		matchModelIds: Set<string>;
		selectedIds: Set<string>;
		onToggle: (modelId: string) => void;
		onSelectAll: (modelIds: string[]) => void;
		onRowsLoaded: (collectionId: string, rows: ProjectMatchResult[], name: string) => void;
		/** List models that are already in the catalog, so a collection can be selected on its own. */
		includeCatalogMatches?: boolean;
		/** Explain an empty list. Stacked catalog pages stay quiet when there are no collections. */
		showEmpty?: boolean;
		hideHeading?: boolean;
		listMaxClass?: string;
		onCount?: (count: number) => void;
	}

	let {
		orgId,
		activeTeamId,
		matchModelIds,
		selectedIds,
		onToggle,
		onSelectAll,
		onRowsLoaded,
		includeCatalogMatches = false,
		showEmpty = false,
		hideHeading = false,
		listMaxClass = "max-h-48",
		onCount,
	}: Props = $props();

	let collections = $state<ModelCollectionSummary[]>([]);
	let loadingCollections = $state(false);
	let error = $state<string | null>(null);
	let expandedIds = $state<Set<string>>(new Set());
	let loadingCollectionIds = $state<Set<string>>(new Set());
	let collectionRows = $state<Map<string, ProjectMatchResult[]>>(new Map());

	function entriesToMatchRows(
		data: Awaited<ReturnType<typeof fetchCollectionEvalModels>>,
	): { display: ProjectMatchResult[]; extras: ProjectMatchResult[] } {
		const byId = new Map(data.models.map((m) => [m._id, m]));
		const display: ProjectMatchResult[] = [];
		const extras: ProjectMatchResult[] = [];
		const seen = new Set<string>();

		for (const entry of data.entries ?? []) {
			if (!entry.catalogModelId || seen.has(entry.catalogModelId)) continue;
			seen.add(entry.catalogModelId);
			const catalog = byId.get(entry.catalogModelId);
			const row: ProjectMatchResult = {
				modelId: entry.catalogModelId,
				modelName: catalog?.displayName ?? entry.displayName ?? entry.inferenceId,
				providerName: catalog?.providerName ?? "—",
				fitScore: -1,
				criteriaMet: {},
				pricing: { input1kTokens: 0, output1kTokens: 0, currency: "USD" },
				contextWindow: 0,
				inferenceId: entry.inferenceId,
			};
			const listedInCatalog = matchModelIds.has(entry.catalogModelId);
			if (!listedInCatalog) extras.push(row);
			if (!listedInCatalog || includeCatalogMatches) display.push(row);
		}
		return { display, extras };
	}

	async function loadCollections() {
		if (!activeTeamId) {
			collections = [];
			onCount?.(0);
			return;
		}
		loadingCollections = true;
		error = null;
		try {
			collections = await listModelCollections(orgId, activeTeamId);
			onCount?.(collections.length);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load collections";
			collections = [];
			onCount?.(0);
		} finally {
			loadingCollections = false;
		}
	}

	async function loadCollectionModels(collectionId: string) {
		if (collectionRows.has(collectionId) || loadingCollectionIds.has(collectionId)) return;

		const nextLoading = new Set(loadingCollectionIds);
		nextLoading.add(collectionId);
		loadingCollectionIds = nextLoading;

		try {
			const data = await fetchCollectionEvalModels(orgId, collectionId);
			const { display, extras } = entriesToMatchRows(data);
			const nextRows = new Map(collectionRows);
			nextRows.set(collectionId, display);
			collectionRows = nextRows;
			onRowsLoaded(collectionId, extras, data.collection.name);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load collection";
		} finally {
			const doneLoading = new Set(loadingCollectionIds);
			doneLoading.delete(collectionId);
			loadingCollectionIds = doneLoading;
		}
	}

	function toggleExpanded(collectionId: string) {
		const next = new Set(expandedIds);
		if (next.has(collectionId)) {
			next.delete(collectionId);
		} else {
			next.add(collectionId);
			void loadCollectionModels(collectionId);
		}
		expandedIds = next;
	}

	function selectedCountInCollection(rows: ProjectMatchResult[]): number {
		return rows.filter((row) => selectedIds.has(row.modelId)).length;
	}

	function selectAllInCollection(rows: ProjectMatchResult[]) {
		const unselected = rows.filter((row) => !selectedIds.has(row.modelId)).map((r) => r.modelId);
		if (unselected.length > 0) onSelectAll(unselected);
	}

	$effect(() => {
		void loadCollections();
	});
</script>

{#if !activeTeamId}
	<p class="text-xs text-amber-700 dark:text-amber-400">
		Select a team in the header to browse saved model collections.
	</p>
{:else if loadingCollections}
	<div class="rounded-lg border border-line px-4 py-3">
		<p class="text-sm text-ink-subtle">Loading collections…</p>
	</div>
{:else if collections.length > 0}
	<div class="space-y-2">
		{#if !hideHeading}
			<div class="flex items-center justify-between gap-2">
				<p class="eyebrow">
					Saved collections
				</p>
				<a href={REGISTRY_ROUTES.collections()} class="link text-xs">
					Manage
				</a>
			</div>
		{/if}

		{#each collections as col (col._id)}
			{@const expanded = expandedIds.has(col._id)}
			{@const rows = collectionRows.get(col._id) ?? []}
			{@const loading = loadingCollectionIds.has(col._id)}
			{@const selectedInCol = selectedCountInCollection(rows)}
			<div class="rounded-lg border border-line overflow-hidden">
				<button
					type="button"
					class="w-full flex items-center gap-3 px-4 py-3 text-left bg-surface-muted hover:bg-surface-accent transition-colors"
					aria-expanded={expanded}
					onclick={() => toggleExpanded(col._id)}
				>
					<svg
						class="w-4 h-4 shrink-0 text-ink-subtle transition-transform {expanded
							? 'rotate-90'
							: ''}"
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
						<p class="text-sm font-medium text-ink truncate">{col.name}</p>
						<p class="text-xs text-ink-subtle mt-0.5">
							{col.inferenceIds.length} model{col.inferenceIds.length === 1 ? "" : "s"}
							{#if expanded && rows.length > 0}
								· {selectedInCol} selected
							{/if}
						</p>
					</div>
				</button>

				{#if expanded}
					<div class="border-t border-line">
						{#if loading}
							<div class="px-4 py-3 text-sm text-ink-subtle">Loading models…</div>
						{:else if rows.length === 0}
							<div class="px-4 py-3 text-sm text-ink-subtle">
								{includeCatalogMatches
									? "This collection has no catalog models to select."
									: "No additional models in this collection."}
							</div>
						{:else}
							<div
								class="flex items-center justify-between gap-2 px-4 py-2 border-b border-line bg-surface/20"
							>
								<span class="text-xs text-ink-subtle">
									{rows.length} model{rows.length === 1 ? "" : "s"}
								</span>
								<button
									type="button"
									class="btn btn--ghost btn--sm"
									disabled={rows.length > 0 && selectedInCol === rows.length}
									onclick={() => selectAllInCollection(rows)}
								>
									{rows.length > 0 && selectedInCol === rows.length ? "All selected" : "Select all"}
								</button>
							</div>
							<div class="divide-y divide-line {listMaxClass} overflow-y-auto">
								{#each rows as row (row.modelId)}
									<ModelPickRow
										name={row.modelName}
										creator={row.providerName}
										selected={selectedIds.has(row.modelId)}
										onToggle={() => onToggle(row.modelId)}
									/>
								{/each}
							</div>
						{/if}
					</div>
				{/if}
			</div>
		{/each}
	</div>
{:else if showEmpty}
	<div class="rounded-lg border border-line px-4 py-8 text-center">
		<p class="text-sm font-medium text-ink">No saved collections</p>
		<p class="text-xs text-ink-subtle mt-1">
			Save a set of models in the registry, then select that set here.
		</p>
		<a href={REGISTRY_ROUTES.collections()} class="inline-block mt-3 link text-xs">
			Manage collections
		</a>
	</div>
{/if}

{#if error}
	<p class="text-xs text-danger mt-1" role="alert">{error}</p>
{/if}
