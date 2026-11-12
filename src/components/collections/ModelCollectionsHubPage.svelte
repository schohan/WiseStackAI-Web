<script lang="ts">
	import { untrack } from "svelte";
	import ModelCollectionDetailPanel from "./ModelCollectionDetailPanel.svelte";
	import ModelCollectionListPanel from "./ModelCollectionListPanel.svelte";
	import {
		listAccessibleModelCollections,
		type CollectionTeamOption,
		type ModelCollectionSummary,
	} from "../../lib/registry/model-collection-api";

	interface Props {
		orgId: string;
		initialCollectionId?: string | null;
		canUpdate?: boolean;
		canDelete?: boolean;
	}

	let {
		orgId,
		initialCollectionId = null,
		canUpdate = false,
		canDelete = false,
	}: Props = $props();

	let collections = $state<ModelCollectionSummary[]>([]);
	let teams = $state<CollectionTeamOption[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let selectedId = $state<string | null>(untrack(() => initialCollectionId));

	const selected = $derived(collections.find((collection) => collection._id === selectedId) ?? null);

	function readCollectionFromUrl(): string | null {
		if (typeof window === "undefined") return null;
		const params = new URLSearchParams(window.location.search);
		return params.get("collection") || params.get("collectionId");
	}

	function syncSelectionToUrl(id: string | null) {
		if (typeof window === "undefined") return;
		const url = new URL(window.location.href);
		url.searchParams.delete("collectionId");
		url.searchParams.delete("tab");
		if (id) url.searchParams.set("collection", id);
		else url.searchParams.delete("collection");
		window.history.replaceState({}, "", url.pathname + url.search);
	}

	function selectCollection(id: string) {
		selectedId = id;
		syncSelectionToUrl(id);
	}

	function onCollectionsLoaded(rows: ModelCollectionSummary[]) {
		const stillExists = Boolean(
			selectedId && rows.some((collection) => collection._id === selectedId),
		);
		if (stillExists) return;
		const next = rows[0]?._id ?? null;
		if (next === selectedId) return;
		selectedId = next;
		syncSelectionToUrl(next);
	}

	async function load() {
		loading = true;
		error = null;
		try {
			const result = await listAccessibleModelCollections(orgId);
			collections = result.collections;
			teams = result.teams;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load collections";
			collections = [];
			teams = [];
		} finally {
			loading = false;
		}
	}

	function onSaved(updated: ModelCollectionSummary) {
		collections = collections.map((collection) =>
			collection._id === updated._id
				? {
						...collection,
						...updated,
						creator: updated.creator ?? collection.creator,
						teamName: updated.teamName ?? collection.teamName,
					}
				: collection,
		);
	}

	function onDeleted(collectionId: string) {
		collections = collections.filter((collection) => collection._id !== collectionId);
		if (selectedId === collectionId) {
			selectedId = null;
			syncSelectionToUrl(null);
		}
	}

	$effect(() => {
		void load();
	});

	$effect(() => {
		if (typeof window === "undefined") return;
		const fromUrl = readCollectionFromUrl();
		if (fromUrl) selectedId = fromUrl;
		const onPop = () => {
			selectedId = readCollectionFromUrl();
		};
		window.addEventListener("popstate", onPop);
		return () => window.removeEventListener("popstate", onPop);
	});
</script>

<div class="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
	<header class="page-header mb-6">
		<div class="min-w-0 flex-1">
			<h1 class="text-2xl font-bold text-slate-900 dark:text-white">Model Collections</h1>
			<p class="page-lede">
				Named lists of registry models. Filter by owner, team, name, or keywords in the description, then edit the list you need.
			</p>
		</div>
		<a href="/app/registry" class="btn btn--secondary text-sm whitespace-nowrap">Browse registry</a>
	</header>

	<div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
		<div class="lg:sticky lg:top-20">
			<ModelCollectionListPanel
				{collections}
				{teams}
				{loading}
				{error}
				{selectedId}
				onselect={selectCollection}
				onloaded={onCollectionsLoaded}
				onretry={load}
			/>
		</div>

		{#if selected}
			<div>
				{#key selected._id}
					<ModelCollectionDetailPanel
						{orgId}
						collection={selected}
						{canUpdate}
						{canDelete}
						onsaved={onSaved}
						ondeleted={onDeleted}
					/>
				{/key}
			</div>
		{:else if !loading}
			<div class="card flex min-h-64 flex-col items-center justify-center p-8 text-center">
				{#if collections.length === 0}
					<p class="mb-1 text-sm font-medium text-slate-900 dark:text-white">No model collections yet</p>
					<p class="max-w-sm text-sm text-slate-600 dark:text-slate-400">
						Save a selection from the Model Registry to start a collection.
					</p>
				{:else}
					<p class="mb-1 text-sm font-medium text-slate-900 dark:text-white">No collection in these filters</p>
					<p class="max-w-sm text-sm text-slate-600 dark:text-slate-400">
						Choose another owner, team, or keyword to edit a collection.
					</p>
				{/if}
			</div>
		{/if}
	</div>
</div>
