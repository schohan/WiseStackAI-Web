<script lang="ts">
	import { onMount, type ComponentProps } from "svelte";
	import DatasetAddButton from "./DatasetAddButton.svelte";
	import DatasetGenerationDrafts from "./DatasetGenerationDrafts.svelte";
	import DatasetImportSlideOver from "./DatasetImportSlideOver.svelte";
	import DatasetListRow from "./DatasetListRow.svelte";
	import { DATASET_ADD_OPTIONS, selectReadyDatasetVersion, type DatasetAddIntent, type DatasetDisplay } from "./dataset-display";
	import DatasetViewer from "./DatasetViewer.svelte";
	import FlowReturnBanner from "../shared/FlowReturnBanner.svelte";
	import DatasetGuideButton from "./DatasetGuideButton.svelte";
	import { FIND_ROUTES } from "../../lib/find/routes";
	import { matchesSearch, SEARCH_THRESHOLD } from "../../lib/find/project-tab-views";
	import { appendQueryParam } from "../../lib/navigation/return-to";

	/** The dataset as the API returns it: what the viewer and the list rows read. */
	type Dataset = ComponentProps<typeof DatasetViewer>["dataset"] & DatasetDisplay;

	interface Props {
		orgId: string;
		canCreate: boolean;
		canEdit: boolean;
		canDelete: boolean;
		/** Datasets shown and created here belong to this project. */
		projectId: string;
		/** When set, user came from benchmark/find flow and can return to continue. */
		returnTo?: string | null;
		initialView?: "upload" | "samples" | null;
	}

	let {
		orgId,
		canCreate,
		canEdit,
		canDelete,
		projectId,
		returnTo = null,
		initialView = null,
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
		matchesSearch(searchQuery, [dataset.name, dataset.description]),
	));
	let selectedDataset = $state<Dataset | null>(null);
	function benchmarkDatasetHref(returnHref: string, datasetId: string, version: number) {
		return appendQueryParam(
			appendQueryParam(returnHref, "datasetId", datasetId),
			"datasetVersion",
			String(version),
		);
	}

	let actionError = $state<string | null>(null);
	/** True while the dataset in the address loads. */
	let opening = $state(false);
	let openRequest = 0;

	async function fetchDatasets() {
		loading = true;
		error = null;
		try {
			const params = new URLSearchParams({ projectId });
			const res = await fetch(`/api/orgs/${orgId}/datasets?${params}`);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as { datasets: Dataset[] };
			datasets = data.datasets;
		} catch (err) {
			error = err instanceof Error ? err.message : "Couldn't load the datasets.";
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

	/** This page's address with a dataset opened, or the list. Keeps `returnTo`. */
	function pageHref(datasetId?: string): string {
		return FIND_ROUTES.projectDatasets(projectId, {
			...(datasetId ? { dataset: datasetId } : {}),
			...(returnTo ? { returnTo } : {}),
		});
	}

	function showList() {
		openRequest++;
		opening = false;
		view = "list";
		selectedDataset = null;
		void fetchDatasets();
	}

	function showDataset(dataset: Dataset) {
		openRequest++;
		opening = false;
		actionError = null;
		selectedDataset = dataset;
		view = "detail";
	}

	/** Loads a dataset and opens it. Returns why it couldn't, or null. */
	async function loadDataset(datasetId: string): Promise<"missing" | "failed" | null> {
		const request = ++openRequest;
		const outcome = await fetch(`/api/orgs/${orgId}/datasets/${datasetId}`)
			.then(async (res) => {
				if (res.status === 400 || res.status === 404) return "missing" as const;
				if (!res.ok) return "failed" as const;
				const { dataset } = (await res.json()) as { dataset: Dataset };
				return dataset.projectId === projectId ? dataset : ("missing" as const);
			})
			.catch(() => "failed" as const);
		if (request !== openRequest) return null;
		if (typeof outcome === "string") return outcome;
		showDataset(outcome);
		return null;
	}

	/** Opens what the address names: after a link, a reload, Back or Forward. */
	async function openFromAddress() {
		const params = new URLSearchParams(window.location.search);
		// `datasetId` is the older name for the same link.
		const linked = params.get("dataset") ?? params.get("datasetId");
		if (!linked) {
			showList();
			return;
		}
		if (selectedDataset?._id === linked) return;
		opening = true;
		const problem = await loadDataset(linked);
		if (!problem) return;
		showList();
		history.replaceState(null, "", pageHref());
		actionError = problem === "missing" ? "This dataset isn't in this project. It may have been deleted." : "Couldn't open that dataset. Try again.";
	}

	function viewDataset(dataset: Dataset) {
		history.pushState(null, "", pageHref(dataset._id));
		showDataset(dataset);
		window.scrollTo(0, 0);
	}

	/** After a save: the dataset is stored even when it can't be read back. */
	async function openSaved(datasetId: string) {
		if (!(await loadDataset(datasetId))) {
			if (selectedDataset?._id === datasetId) history.pushState(null, "", pageHref(datasetId));
			return;
		}
		showList();
		actionError = "Dataset saved, but it couldn't be opened. Choose it from the list.";
	}

	async function refreshDetail(datasetId: string) {
		if (await loadDataset(datasetId)) actionError = "Saved, but the page couldn't be updated. Reload to see the change.";
	}

	async function handleImported(dataset: DatasetDisplay) {
		const version = selectReadyDatasetVersion(dataset);
		if (returnTo && version) {
			window.location.href = benchmarkDatasetHref(returnTo, dataset._id, version.version);
			return;
		}
		await openSaved(dataset._id);
	}

	function backToList() {
		history.pushState(null, "", pageHref());
		actionError = null;
		showList();
	}

	function handleDeleted() {
		// Replaced, so Back doesn't return to a dataset that is gone.
		history.replaceState(null, "", pageHref());
		showList();
	}

	onMount(() => void openFromAddress());
</script>

<svelte:window onpopstate={() => void openFromAddress()} />

{#snippet problem()}
	{#if actionError}
		<div class="notice notice--danger mb-4 flex items-center justify-between gap-3">
			<p role="alert">{actionError}</p>
			<button type="button" class="btn btn--ghost btn--sm" onclick={() => (actionError = null)}>Dismiss</button>
		</div>
	{/if}
{/snippet}

<div class="w-full min-w-0">
	{#if returnTo}
		<FlowReturnBanner returnHref={returnTo} />
	{/if}
	{@render problem()}
	{#if view === "detail" && selectedDataset}
		{@const datasetId = selectedDataset._id}
		{@const returnHref = returnTo}
		{#key `${selectedDataset._id}:${selectedDataset.currentVersion}`}
			<DatasetViewer
				{orgId}
				dataset={selectedDataset}
				{canEdit}
				{canDelete}
				onback={backToList}
				useHref={returnHref ? (version) => benchmarkDatasetHref(returnHref, datasetId, version) : undefined}
				onversionuploaded={() => refreshDetail(datasetId)}
				onchanged={(changes) => {
					if (selectedDataset?._id === datasetId) selectedDataset = { ...selectedDataset, ...changes };
				}}
				ondeleted={handleDeleted}
			/>
		{/key}
	{:else}
		<div class="mb-4 flex flex-wrap items-start justify-between gap-3">
			<div>
				<h2 class="section-title">Datasets</h2>
				<p class="text-sm text-ink-muted">Questions with expected answers that this project's benchmarks test models on.</p>
			</div>
			<div class="flex items-center gap-2">
				<DatasetGuideButton guideId="list" />
				{#if canCreate && (datasets.length > 0 || loading)}<DatasetAddButton onadd={openCreate} />{/if}
			</div>
		</div>

		{#if canCreate && !opening}
			<div class="mb-4 empty:hidden">
				<DatasetGenerationDrafts {orgId} {projectId} refresh={jobsRefresh}
					onresume={(jobId) => openCreate("generate", jobId)} />
			</div>
		{/if}

		{#if error}
			<div class="notice notice--danger flex flex-wrap items-center justify-between gap-3">
				<p role="alert">{error}</p>
				<button type="button" class="btn btn--secondary btn--sm" onclick={fetchDatasets}>Retry</button>
			</div>
		{:else if opening || (loading && datasets.length === 0)}
			<div class="card divide-y divide-line" role="status" aria-label={opening ? "Opening dataset" : "Loading datasets"}>
				{#each Array(3) as _}
					<div class="animate-pulse space-y-2 px-4 py-3">
						<div class="h-4 w-1/3 rounded bg-surface-muted"></div>
						<div class="h-3 w-1/2 rounded bg-surface-muted"></div>
					</div>
				{/each}
			</div>
		{:else if datasets.length === 0}
			<div class="panel text-center">
				<h3 class="section-title">No datasets yet</h3>
				{#if canCreate}
					<p class="mt-1 text-sm text-ink-muted">A benchmark needs one. Choose how to start:</p>
					<div class="mt-4 grid gap-3 text-left sm:grid-cols-3">
						{#each DATASET_ADD_OPTIONS as option (option.intent)}
							<button type="button" class="panel text-left hover:border-line-accent hover:bg-surface-accent" onclick={() => openCreate(option.intent)}>
								<span class="block text-sm font-medium text-ink">{option.label}</span>
								<span class="mt-1 block text-sm text-ink-muted">{option.description}</span>
							</button>
						{/each}
					</div>
				{:else}
					<p class="mt-1 text-sm text-ink-muted">You can view datasets here once someone with access adds one.</p>
				{/if}
			</div>
		{:else}
			{#if datasets.length > SEARCH_THRESHOLD}
				<div class="mb-3 sm:w-64">
					<input type="search" class="form-input text-sm" placeholder="Search datasets" aria-label="Search datasets" bind:value={searchQuery} />
				</div>
			{/if}
			<div class="card divide-y divide-line overflow-hidden">
				{#each filteredDatasets as dataset (dataset._id)}
					<DatasetListRow {dataset}
						version={selectReadyDatasetVersion(dataset)?.version ?? dataset.currentVersion}
						href={pageHref(dataset._id)}
						onclick={() => viewDataset(dataset)} />
				{:else}
					<p class="p-6 text-center text-sm text-ink-muted">
						No datasets match. <button type="button" class="link" onclick={() => (searchQuery = "")}>Show all</button>
					</p>
				{/each}
			</div>
		{/if}
	{/if}
</div>

{#if createIntent && canCreate}
	<DatasetImportSlideOver
		{orgId}
		{projectId}
		intent={createIntent}
		resumeSynthesisJobId={resumeJobId}
		onimported={handleImported}
		onclose={closeCreate}
	/>
{/if}
