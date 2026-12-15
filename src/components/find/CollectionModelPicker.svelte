<script lang="ts">
	import { REGISTRY_ROUTES } from "../../lib/registry/routes";
	import {
		fetchCollectionEvalModels,
		listModelCollections,
		type ModelCollectionSummary,
	} from "../../lib/registry/model-collection-api";
	import type { ProjectMatchResult } from "../../lib/find";

	interface Props {
		orgId: string;
		activeTeamId?: string;
		/** Scenario match rows — used to avoid duplicate list entries. */
		matchModelIds: Set<string>;
		selectedIds: Set<string>;
		onMergeSelection: (modelIds: string[]) => void;
		onExtraRowsChange: (rows: ProjectMatchResult[], collectionName: string | null) => void;
	}

	let {
		orgId,
		activeTeamId,
		matchModelIds,
		selectedIds,
		onMergeSelection,
		onExtraRowsChange,
	}: Props = $props();

	let collections = $state<ModelCollectionSummary[]>([]);
	let loadingCollections = $state(false);
	let loadingModels = $state(false);
	let pickerCollectionId = $state("");
	let activeCollectionName = $state<string | null>(null);
	let error = $state<string | null>(null);

	function entriesToMatchRows(
		data: Awaited<ReturnType<typeof fetchCollectionEvalModels>>,
	): ProjectMatchResult[] {
		const byId = new Map(data.models.map((m) => [m._id, m]));
		const rows: ProjectMatchResult[] = [];

		for (const entry of data.entries ?? []) {
			if (!entry.catalogModelId || matchModelIds.has(entry.catalogModelId)) continue;
			const catalog = byId.get(entry.catalogModelId);
			rows.push({
				modelId: entry.catalogModelId,
				modelName: catalog?.displayName ?? entry.displayName ?? entry.inferenceId,
				providerName: catalog?.providerName ?? "—",
				fitScore: -1,
				criteriaMet: {},
				pricing: { input1kTokens: 0, output1kTokens: 0, currency: "USD" },
				contextWindow: 0,
			});
		}
		return rows;
	}

	async function loadCollections() {
		if (!activeTeamId) {
			collections = [];
			return;
		}
		loadingCollections = true;
		error = null;
		try {
			collections = await listModelCollections(orgId, activeTeamId);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load collections";
			collections = [];
		} finally {
			loadingCollections = false;
		}
	}

	async function loadCollectionIntoList() {
		if (!pickerCollectionId) {
			activeCollectionName = null;
			onExtraRowsChange([], null);
			return;
		}
		loadingModels = true;
		error = null;
		try {
			const data = await fetchCollectionEvalModels(orgId, pickerCollectionId);
			activeCollectionName = data.collection.name;
			const rows = entriesToMatchRows(data);
			onExtraRowsChange(rows, data.collection.name);

			const toSelect = data.modelIds.filter((id) => !selectedIds.has(id));
			if (toSelect.length > 0) {
				onMergeSelection(toSelect);
			}
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load collection";
			onExtraRowsChange([], null);
			activeCollectionName = null;
		} finally {
			loadingModels = false;
		}
	}

	function clearCollectionView() {
		pickerCollectionId = "";
		activeCollectionName = null;
		onExtraRowsChange([], null);
	}

	$effect(() => {
		void loadCollections();
	});
</script>

<div class="card p-4 mb-4 shrink-0 border-slate-200 dark:border-gray-700 bg-slate-50/60 dark:bg-gray-900/30">
	<div class="flex flex-col sm:flex-row sm:items-end gap-3">
		<div class="form-group flex-1 mb-0">
			<label for="candidates-collection" class="form-label text-xs">
				Add models from a saved collection
			</label>
			<select
				id="candidates-collection"
				class="form-input text-sm"
				bind:value={pickerCollectionId}
				disabled={loadingCollections || loadingModels || !activeTeamId}
			>
				<option value="">
					{loadingCollections ? "Loading collections…" : "Choose a collection"}
				</option>
				{#each collections as col (col._id)}
					<option value={col._id}>{col.name} ({col.inferenceIds.length} models)</option>
				{/each}
			</select>
		</div>
		<div class="flex flex-wrap gap-2 shrink-0">
			<button aria-busy={loadingModels}
				type="button"
				class="btn btn--secondary text-sm"
				disabled={!pickerCollectionId || loadingModels}
				onclick={loadCollectionIntoList}
			>
				{loadingModels ? "Loading…" : "Add to selection"}
			</button>
			{#if activeCollectionName}
				<button type="button" class="btn btn--ghost text-sm" onclick={clearCollectionView}>
					Clear collection view
				</button>
			{/if}
			<a href={REGISTRY_ROUTES.collections()} class="btn btn--ghost text-sm">Manage</a>
		</div>
	</div>
	<p class="text-xs text-slate-500 dark:text-slate-400 mt-2">
		Models from collections appear below scenario matches. You can select both — nothing is
		replaced.
		{#if activeCollectionName}
			Showing extras from <strong class="font-medium text-slate-700 dark:text-slate-300"
				>{activeCollectionName}</strong
			>.
		{/if}
	</p>
	{#if !activeTeamId}
		<p class="text-xs text-amber-700 dark:text-amber-400 mt-1">
			Select a team in the header to use collections.
		</p>
	{/if}
	{#if error}
		<p class="text-xs text-danger mt-1" role="alert">{error}</p>
	{/if}
</div>
