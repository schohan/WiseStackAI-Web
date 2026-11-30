<script lang="ts">
	import { untrack } from "svelte";
	import DatasetAddButton from "./DatasetAddButton.svelte";
	import DatasetGenerationDrafts from "./DatasetGenerationDrafts.svelte";
	import DatasetImportSlideOver from "./DatasetImportSlideOver.svelte";
	import DatasetListRow from "./DatasetListRow.svelte";
	import { selectReadyDatasetVersion, type DatasetAddIntent, type DatasetDisplay } from "./dataset-display";
	import DatasetViewer from "./DatasetViewer.svelte";
	import FlowReturnBanner from "../shared/FlowReturnBanner.svelte";
	import DatasetGuideButton from "./DatasetGuideButton.svelte";
	import { appendQueryParam } from "../../lib/navigation/return-to";
	import { workspaceTabPageClass } from "../../lib/find/workspace-tab-layout";

	interface Team {
		_id: string;
		name: string;
	}

	interface DatasetVersionRef {
		version: number;
		versionId: string;
		sampleCount: number;
		storageSizeMb: number;
		status: "processing" | "ready" | "error";
		createdBy: string;
		createdAt: string;
	}

	interface Dataset {
		_id: string;
		organizationId: string;
		scope?: "org" | "team" | "benchmark";
		teamId: string | null;
		presetId?: string;
		benchmarkId?: string;
		projectId?: string;
		isSample?: boolean;
		sampleId?: string;
		name: string;
		description?: string;
		currentVersion: number;
		versions: DatasetVersionRef[];
		format: "json" | "csv";
		status: "active" | "archived";
		createdBy: string;
		createdAt: string;
		updatedAt: string;
	}

	interface Props {
		orgId: string;
		canCreate: boolean;
		canEdit: boolean;
		canDelete: boolean;
		teams: Team[];
		activeTeamId?: string;
		activeTeamName?: string;
		/** When set, user came from benchmark/find flow and can return to continue. */
		returnTo?: string | null;
		initialView?: "upload" | "samples" | null;
		workspaceFilterId?: string;
		embedded?: boolean;
	}

	let {
		orgId,
		canCreate,
		canEdit,
		canDelete,
		teams,
		activeTeamId,
		activeTeamName,
		returnTo = null,
		initialView = null,
		workspaceFilterId = "",
		embedded = false,
	}: Props = $props();

	let datasets = $state<Dataset[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	let view = $state<"list" | "detail">("list");
	// svelte-ignore state_referenced_locally
	let createIntent = $state<DatasetAddIntent | null>(
		initialView === "samples" ? "templates" : initialView,
	);
	let resumeJobId = $state<string>();
	let jobsRefresh = $state(0);
	let searchQuery = $state("");
	const filteredDatasets = $derived(datasets.filter((dataset) =>
		dataset.name.toLowerCase().includes(searchQuery.trim().toLowerCase()),
	));
	let selectedDataset = $state<Dataset | null>(null);
	let benchmarkIdFromUrl = $state("");

	function readBenchmarkIdFromUrl() {
		if (typeof window === "undefined") return;
		const params = new URLSearchParams(window.location.search);
		benchmarkIdFromUrl = params.get("benchmarkId")
			?? (returnTo ? new URL(returnTo, window.location.origin).searchParams.get("benchmarkId") : null)
			?? "";
	}

	function benchmarkDatasetHref(returnHref: string, datasetId: string, version: number) {
		return appendQueryParam(
			appendQueryParam(returnHref, "datasetId", datasetId),
			"datasetVersion",
			String(version),
		);
	}

	let openedDatasetFromUrl = false;
	let confirmDelete = $state<Dataset | null>(null);
	let actionLoading = $state(false);
	let actionError = $state<string | null>(null);

	async function fetchDatasets() {
		loading = true;
		error = null;
		try {
			const params = new URLSearchParams();
			if (workspaceFilterId) params.set("presetId", workspaceFilterId);
			if (benchmarkIdFromUrl) params.set("benchmarkId", benchmarkIdFromUrl);
			if (activeTeamId) params.set("teamId", activeTeamId);
			const res = await fetch(`/api/orgs/${orgId}/datasets?${params}`);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as { datasets: Dataset[] };
			datasets = data.datasets;
			if (!openedDatasetFromUrl && view === "list" && typeof window !== "undefined") {
				const openId = new URLSearchParams(window.location.search).get("datasetId");
				const match = openId ? datasets.find((dataset) => dataset._id === openId) : undefined;
				if (match) {
					openedDatasetFromUrl = true;
					viewDataset(match);
				}
			}
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load datasets";
		} finally {
			loading = false;
		}
	}

	function openCreate(intent: DatasetAddIntent, jobId?: string) {
		resumeJobId = jobId;
		createIntent = intent;
	}

	function closeCreate() {
		if (createIntent === "generate") jobsRefresh++;
		createIntent = null;
		resumeJobId = undefined;
	}

	function viewDataset(dataset: Dataset) {
		selectedDataset = dataset;
		view = "detail";
	}

	async function refreshDetail(datasetId: string) {
		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets/${datasetId}`);
			if (!res.ok) throw new Error("Could not open dataset");
			const { dataset } = await res.json() as { dataset: Dataset };
			viewDataset(dataset);
		} catch {
			actionError = "Dataset saved. Could not open its details.";
			handleViewerBack();
		}
	}

	async function handleImported(dataset: DatasetDisplay) {
		const version = selectReadyDatasetVersion(dataset);
		if (returnTo && version) {
			window.location.href = benchmarkDatasetHref(returnTo, dataset._id, version.version);
			return;
		}
		await refreshDetail(dataset._id);
	}

	function handleViewerBack() {
		view = "list";
		selectedDataset = null;
		void fetchDatasets();
	}

	async function handleDeleteDataset() {
		if (!confirmDelete) return;
		actionLoading = true;
		actionError = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets/${confirmDelete._id}`, {
				method: "DELETE",
			});
			if (!res.ok && res.status !== 204) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to delete dataset");
			}
			const deletedId = confirmDelete._id;
			confirmDelete = null;
			if (selectedDataset?._id === deletedId) {
				view = "list";
				selectedDataset = null;
			}
			await fetchDatasets();
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Failed to delete dataset";
		} finally {
			actionLoading = false;
		}
	}

	function dismissError() {
		actionError = null;
	}

	$effect(() => {
		readBenchmarkIdFromUrl();
		fetchDatasets();
	});

	// `?dataset=<id>` opens that dataset, e.g. after saving a Quick Compare as a test case.
	$effect(() => {
		const linked = new URL(window.location.href).searchParams.get("dataset");
		if (linked && /^[a-f0-9]{24}$/i.test(linked)) void untrack(() => refreshDetail(linked));
	});
</script>

{#if view === "detail" && selectedDataset}
	{@const datasetId = selectedDataset._id}
	{@const returnHref = returnTo}
	<div class={workspaceTabPageClass(embedded)}>
		{#if returnTo}
			<FlowReturnBanner returnHref={returnTo} />
		{/if}
		{#key `${selectedDataset._id}:${selectedDataset.currentVersion}`}
			<DatasetViewer
				{orgId}
				dataset={selectedDataset}
				{canEdit}
				{canDelete}
				onback={handleViewerBack}
				useHref={returnHref ? (version) => benchmarkDatasetHref(returnHref, datasetId, version) : undefined}
				onversionuploaded={() => refreshDetail(datasetId)}
				ondelete={(d) => (confirmDelete = d)}
			/>
		{/key}
	</div>
{:else}
	<div class={workspaceTabPageClass(embedded)}>
		{#if returnTo}
			<FlowReturnBanner returnHref={returnTo} />
		{/if}
		<!-- Header -->
		<div class="mb-6 flex flex-wrap items-start justify-between gap-3">
			{#if !embedded}
				<div>
					<h1 class="text-2xl font-bold text-slate-900 dark:text-white">Datasets</h1>
					<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
						Labeled examples used to evaluate models
						{#if activeTeamName}
							· {datasets.length} for {activeTeamName}
						{:else}
							· {datasets.length} dataset{datasets.length !== 1 ? "s" : ""}
						{/if}
					</p>
				</div>
			{:else}
				<p class="text-sm text-slate-600 dark:text-slate-400">
					{datasets.length} dataset{datasets.length !== 1 ? "s" : ""}
				</p>
			{/if}
			<div class="flex flex-wrap items-center gap-2 justify-end">
				<DatasetGuideButton guideId="list" />
				{#if canCreate}
					<DatasetAddButton onadd={openCreate} />
				{/if}
			</div>
		</div>

		{#if canCreate}
			<div class="mb-4">
				<DatasetGenerationDrafts {orgId} {activeTeamId}
					benchmarkId={benchmarkIdFromUrl || undefined} refresh={jobsRefresh}
					onresume={(jobId) => openCreate("generate", jobId)} />
			</div>
		{/if}

		<!-- Action error banner -->
		{#if actionError}
			<div class="mb-4 rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-3 flex items-center justify-between">
				<p class="text-sm text-red-800 dark:text-red-200">{actionError}</p>
				<button class="text-red-500 hover:text-red-700 p-1" onclick={dismissError} aria-label="Dismiss error">
					<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
					</svg>
				</button>
			</div>
		{/if}

		<!-- Content -->
		{#if error}
			<div class="card p-6 text-center">
				<p class="text-sm text-danger mb-3">{error}</p>
				<button class="btn btn--secondary text-sm" onclick={fetchDatasets}>Retry</button>
			</div>
		{:else if loading && datasets.length === 0}
			<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{#each Array(6) as _}
					<div class="card p-5 animate-pulse">
						<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded w-3/4 mb-3"></div>
						<div class="h-3 bg-slate-100 dark:bg-gray-800 rounded w-full mb-2"></div>
						<div class="h-3 bg-slate-100 dark:bg-gray-800 rounded w-1/2 mb-4"></div>
						<div class="flex gap-2">
							<div class="h-5 bg-slate-100 dark:bg-gray-800 rounded w-16"></div>
							<div class="h-5 bg-slate-100 dark:bg-gray-800 rounded w-12"></div>
						</div>
					</div>
				{/each}
			</div>
		{:else if datasets.length === 0}
			<div class="card p-8 text-center">
				<p class="text-sm font-medium text-slate-900 dark:text-white">No datasets yet.</p>
				{#if canCreate}
					<p class="mt-1 text-sm text-slate-500 dark:text-slate-400">Use Add dataset to get started.</p>
				{/if}
			</div>
		{:else}
			<div class="card overflow-hidden">
				<div class="border-b border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-gray-700 dark:bg-gray-900/40">
					<label for="library-dataset-search" class="form-label text-xs">Search</label>
					<input id="library-dataset-search" type="search" class="form-input max-w-sm text-sm"
						placeholder="Filter by name…" bind:value={searchQuery} />
				</div>
				<div class="divide-y divide-slate-100 dark:divide-gray-800">
					{#each filteredDatasets as dataset (dataset._id)}
						<DatasetListRow {dataset} {teams}
							version={selectReadyDatasetVersion(dataset)?.version ?? dataset.currentVersion}
							onclick={() => viewDataset(dataset)} />
					{:else}
						<p class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">No datasets match your search.</p>
					{/each}
				</div>
			</div>
		{/if}
	</div>
{/if}

{#if createIntent && canCreate}
	<DatasetImportSlideOver
		{orgId}
		{teams}
		importTeamId={activeTeamId}
		presetId={workspaceFilterId || undefined}
		benchmarkId={benchmarkIdFromUrl || undefined}
		allowOrgScope={!workspaceFilterId}
		allowBenchmarkScope={!!benchmarkIdFromUrl}
		intent={createIntent}
		resumeSynthesisJobId={resumeJobId}
		onimported={handleImported}
		onclose={closeCreate}
	/>
{/if}

<!-- Delete Confirmation Modal -->
{#if confirmDelete}
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div class="modal" onclick={() => (confirmDelete = null)} role="presentation">
		<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
		<div class="modal-panel max-w-sm" onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Confirm delete dataset" tabindex="-1">
			<div class="modal-body text-center py-6">
				<div class="mx-auto w-12 h-12 rounded-full bg-red-100 dark:bg-red-900/40 flex items-center justify-center mb-4">
					<svg class="w-6 h-6 text-danger" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
					</svg>
				</div>
				<h3 class="text-lg font-semibold text-slate-900 dark:text-white mb-1">Delete dataset?</h3>
				<p class="text-sm text-slate-600 dark:text-slate-400">
					<strong>{confirmDelete.name}</strong> and all its versions will be permanently deleted. This action cannot be undone.
				</p>
			</div>
			<div class="modal-footer justify-center">
				<button class="btn btn--secondary" onclick={() => (confirmDelete = null)} disabled={actionLoading}>
					Cancel
				</button>
				<button class="btn btn--danger" onclick={handleDeleteDataset} disabled={actionLoading}>
					{#if actionLoading}
						Deleting...
					{:else}
						Delete
					{/if}
				</button>
			</div>
		</div>
	</div>
{/if}
