<script lang="ts">
	import { tick, untrack } from "svelte";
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
		activeTeamId?: string;
		/** Has `benchmark.run` and benchmarks are on for the org. */
		canBenchmark?: boolean;
		/** Open the "Benchmark" workspace dialog for the initial collection. */
		openBenchmark?: boolean;
	}

	let {
		orgId,
		initialCollectionId = null,
		canUpdate = false,
		canDelete = false,
		activeTeamId,
		canBenchmark = false,
		openBenchmark = false,
	}: Props = $props();

	let collections = $state<ModelCollectionSummary[]>([]);
	let teams = $state<CollectionTeamOption[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let selectedId = $state<string | null>(untrack(() => initialCollectionId));

	let showingDetails = $state(untrack(() => Boolean(initialCollectionId)));
	let listPane = $state<HTMLDivElement>();
	let detailPane = $state<HTMLDivElement>();
	let listScrollTop = 0;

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
		window.history.replaceState(window.history.state, "", url);
	}

	async function selectCollection(id: string) {
		const singlePane = !window.matchMedia("(min-width: 64rem)").matches;
		if (singlePane) listScrollTop = window.scrollY;
		selectedId = id;
		showingDetails = true;
		syncSelectionToUrl(id);
		if (singlePane) {
			await tick();
			window.scrollTo(0, 0);
			detailPane?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
		}
	}

	async function backToCollections() {
		showingDetails = false;
		syncSelectionToUrl(null);
		await tick();
		const selectedRow = listPane?.querySelector<HTMLElement>('[aria-current="true"]');
		(selectedRow ?? listPane?.querySelector<HTMLElement>("#collection-query"))?.focus({ preventScroll: true });
		if (!window.matchMedia("(min-width: 64rem)").matches) {
			window.scrollTo(0, listScrollTop);
		}
	}

	function onCollectionsLoaded(rows: ModelCollectionSummary[]) {
		const stillExists = Boolean(
			selectedId && rows.some((collection) => collection._id === selectedId),
		);
		if (stillExists) return;
		const next = rows[0]?._id ?? null;
		if (next === selectedId) return;
		selectedId = next;
		if (showingDetails) {
			syncSelectionToUrl(next);
			if (!next) showingDetails = false;
		}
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
			void backToCollections();
		}
	}

	$effect(() => {
		void load();
	});

	$effect(() => {
		if (typeof window === "undefined") return;
		const fromUrl = readCollectionFromUrl();
		if (fromUrl) {
			selectedId = fromUrl;
			showingDetails = true;
		}
		const onPop = () => {
			selectedId = readCollectionFromUrl();
			showingDetails = Boolean(selectedId);
		};
		window.addEventListener("popstate", onPop);
		return () => window.removeEventListener("popstate", onPop);
	});
</script>

<div class="min-w-0">
	<header class="page-header mb-6">
		<div class="min-w-0 flex-1">
			<h1 class="text-2xl font-bold text-slate-900 dark:text-white">Model Collections</h1>
		</div>
		<a href="/app/registry" class="btn btn--secondary text-sm whitespace-nowrap">Browse registry</a>
	</header>

	<div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[19rem_minmax(0,1fr)]">
		<div bind:this={listPane} class="{showingDetails && selected ? 'hidden lg:block' : ''} lg:sticky lg:top-20">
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
			<div bind:this={detailPane} class="min-w-0 {showingDetails ? '' : 'hidden lg:block'}">
				<div class="mb-3 lg:hidden">
					<button type="button" class="btn btn--ghost gap-2 text-sm" onclick={backToCollections}>
						<span aria-hidden="true">←</span> Back to collections
					</button>
				</div>
				{#key selected._id}
					<ModelCollectionDetailPanel
						{orgId}
						collection={selected}
						{canUpdate}
						{canDelete}
						onsaved={onSaved}
						ondeleted={onDeleted}
						{activeTeamId}
						{canBenchmark}
						openBenchmark={openBenchmark && selected._id === initialCollectionId}
					/>
				{/key}
			</div>
		{:else if !loading && collections.length > 0}
			<div class="card hidden p-6 text-sm text-slate-600 lg:block dark:text-slate-400">
				No collection matches the current filters.
			</div>
		{/if}
	</div>
</div>
