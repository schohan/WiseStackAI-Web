<script lang="ts">
	import DatasetUploader from "./DatasetUploader.svelte";
	import DatasetViewer from "./DatasetViewer.svelte";
	import GoldenDatasetHelp from "./GoldenDatasetHelp.svelte";
	import SampleDatasetGallery from "./SampleDatasetGallery.svelte";
	import FlowReturnBanner from "../shared/FlowReturnBanner.svelte";
	import DatasetGuideButton from "./DatasetGuideButton.svelte";
	import { appendQueryParam } from "../../lib/navigation/return-to";
	import { workspaceTabNarrowPageClass, workspaceTabPageClass } from "../../lib/find/workspace-tab-layout";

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
		scope?: "org" | "team" | "evaluation";
		teamId: string | null;
		presetId?: string;
		evaluationId?: string;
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
		/** When set, user came from evaluation/find flow and can return to continue. */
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

	let view = $state<"list" | "upload" | "samples" | "detail">(
		initialView === "upload" || initialView === "samples" ? initialView : "list",
	);
	let selectedDataset = $state<Dataset | null>(null);
	let evaluationIdFromUrl = $state("");

	function readEvaluationIdFromUrl() {
		if (typeof window === "undefined") return;
		evaluationIdFromUrl =
			new URLSearchParams(window.location.search).get("evaluationId") ?? "";
	}

	function continueToFlow(datasetId?: string) {
		if (!returnTo) return;
		const href = datasetId ? appendQueryParam(returnTo, "datasetId", datasetId) : returnTo;
		window.location.href = href;
	}

	let openedDatasetFromUrl = false;
	let confirmDelete = $state<Dataset | null>(null);
	let actionLoading = $state(false);
	let actionError = $state<string | null>(null);

	async function fetchDatasets() {
		loading = true;
		error = null;
		try {
			const qs = workspaceFilterId
				? `?presetId=${encodeURIComponent(workspaceFilterId)}`
				: "";
			const res = await fetch(`/api/orgs/${orgId}/datasets${qs}`);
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

	function openUploader() {
		view = "upload";
	}

	function openSamples() {
		view = "samples";
	}

	function viewDataset(dataset: Dataset) {
		selectedDataset = dataset;
		view = "detail";
	}

	function handleUploadSave(datasetId?: string) {
		if (returnTo) {
			continueToFlow(datasetId);
			return;
		}
		view = "list";
		fetchDatasets();
	}

	function handleUploadCancel() {
		if (returnTo) {
			continueToFlow();
			return;
		}
		view = "list";
	}

	function handleViewerBack() {
		view = "list";
		selectedDataset = null;
		fetchDatasets();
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

	function formatDate(dateStr: string): string {
		return new Date(dateStr).toLocaleDateString("en-US", {
			month: "short",
			day: "numeric",
			year: "numeric",
		});
	}

	function formatSize(mb: number): string {
		if (mb < 1) return `${Math.round(mb * 1024)} KB`;
		return `${mb.toFixed(1)} MB`;
	}

	function getTeamName(teamIdVal: string | null): string {
		if (!teamIdVal) return "Organization";
		return teams.find((t) => t._id === teamIdVal)?.name ?? "Unknown Team";
	}

	function scopeBadgeLabel(dataset: Dataset): string {
		if (dataset.scope === "org" || !dataset.teamId) return "Org-wide";
		if (dataset.scope === "evaluation") return "Evaluation";
		return getTeamName(dataset.teamId);
	}

	function getLatestVersion(dataset: Dataset): DatasetVersionRef | undefined {
		return dataset.versions.find((v) => v.version === dataset.currentVersion);
	}

	function getTotalSamples(dataset: Dataset): number {
		const latest = getLatestVersion(dataset);
		return latest?.sampleCount ?? 0;
	}

	function getTotalSize(dataset: Dataset): number {
		return dataset.versions.reduce((sum, v) => sum + v.storageSizeMb, 0);
	}

	$effect(() => {
		readEvaluationIdFromUrl();
		fetchDatasets();
	});
</script>

{#if view === "upload"}
	<div class={workspaceTabNarrowPageClass(embedded)}>
		{#if returnTo}
			<FlowReturnBanner returnHref={returnTo} />
		{/if}
		<DatasetUploader
			{orgId}
			{teams}
			defaultTeamId={activeTeamId}
			presetId={workspaceFilterId || undefined}
			evaluationId={evaluationIdFromUrl || undefined}
			defaultScope={workspaceFilterId ? "team" : "team"}
			allowOrgScope={!workspaceFilterId}
			allowEvaluationScope={!!workspaceFilterId && !!evaluationIdFromUrl}
			embedded
			onsave={handleUploadSave}
			oncancel={handleUploadCancel}
		/>
	</div>
{:else if view === "samples"}
	<div class={workspaceTabPageClass(embedded)}>
		{#if returnTo}
			<FlowReturnBanner returnHref={returnTo} />
		{/if}
		<div class="flex items-center justify-between gap-3 mb-6">
			<button
				type="button"
				class="flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
				onclick={() => (returnTo ? continueToFlow() : (view = "list"))}
			>
				<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
				</svg>
				{returnTo ? "Back to evaluation" : "Back"}
			</button>
			<DatasetGuideButton guideId="samples" />
		</div>
		<SampleDatasetGallery
			{orgId}
			{teams}
			{canCreate}
			importTeamId={activeTeamId}
			onimported={(dataset) => {
				if (returnTo) {
					continueToFlow(dataset._id);
					return;
				}
				view = "list";
				fetchDatasets();
			}}
		/>
	</div>
{:else if view === "detail" && selectedDataset}
	<div class={workspaceTabPageClass(embedded)}>
		{#if returnTo}
			<FlowReturnBanner returnHref={returnTo} />
			<div class="mb-4">
				<button type="button" class="btn btn--primary text-sm" onclick={() => continueToFlow(selectedDataset!._id)}>
					Use this dataset in evaluation
				</button>
			</div>
		{/if}
		<DatasetViewer
			{orgId}
			dataset={selectedDataset}
			{canEdit}
			{canDelete}
			onback={handleViewerBack}
			ondelete={(d) => (confirmDelete = d)}
		/>
	</div>
{:else}
	<div class={workspaceTabPageClass(embedded)}>
		{#if returnTo}
			<FlowReturnBanner returnHref={returnTo} />
		{/if}
		<!-- Header -->
		<div class="flex items-center justify-between mb-6">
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
					<button type="button" class="btn btn--secondary" onclick={openSamples}>
						Browse samples
					</button>
					<button type="button" class="btn btn--primary" onclick={openUploader}>
						<svg class="w-4 h-4 mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
						</svg>
						Create Dataset
					</button>
				{/if}
			</div>
		</div>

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
			<div class="card p-12 text-center">
				<svg class="mx-auto w-12 h-12 text-slate-300 dark:text-gray-600 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" />
				</svg>
				<h3 class="text-base font-medium text-slate-900 dark:text-white mb-1">No datasets yet</h3>
				<p class="text-sm text-slate-500 dark:text-slate-400 mb-4">
					Upload a golden dataset to evaluate model performance against your domain-specific test data.
				</p>
				<div class="max-w-md mx-auto mb-6">
					<GoldenDatasetHelp variant="compact" />
				</div>
				{#if canCreate}
					<div class="flex flex-col sm:flex-row gap-2 justify-center">
						<button type="button" class="btn btn--secondary text-sm" onclick={openSamples}>
							Import a sample dataset
						</button>
						<button type="button" class="btn btn--primary text-sm" onclick={openUploader}>
							Upload your first dataset
						</button>
					</div>
				{/if}
			</div>
		{:else}
			<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{#each datasets as dataset (dataset._id)}
					<button
						class="card p-5 text-left hover:shadow-md transition-shadow cursor-pointer"
						onclick={() => (returnTo ? continueToFlow(dataset._id) : viewDataset(dataset))}
					>
						<div class="flex items-start justify-between mb-2 gap-2">
							<h3 class="text-sm font-semibold text-slate-900 dark:text-white line-clamp-1">{dataset.name}</h3>
							<div class="flex items-center gap-1 shrink-0">
								{#if dataset.isSample}
									<span class="badge text-xs bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200">Sample</span>
								{/if}
								<span class="badge badge--info text-xs uppercase">{dataset.format}</span>
							</div>
						</div>
						{#if dataset.description}
							<p class="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mb-3">{dataset.description}</p>
						{/if}
						<div class="flex items-center gap-2 flex-wrap mb-3">
							<span class="badge text-xs bg-slate-100 text-slate-700 dark:bg-gray-700 dark:text-slate-300">
								{scopeBadgeLabel(dataset)}
							</span>
							<span class="badge badge--success text-xs">v{dataset.currentVersion}</span>
							<span class="badge text-xs bg-slate-100 text-slate-700 dark:bg-gray-700 dark:text-slate-300">
								{getTotalSamples(dataset)} samples
							</span>
							<span class="badge text-xs bg-slate-100 text-slate-700 dark:bg-gray-700 dark:text-slate-300">
								{formatSize(getTotalSize(dataset))}
							</span>
						</div>
						<div class="flex items-center justify-between text-xs text-slate-400 dark:text-slate-500">
							<span>{scopeBadgeLabel(dataset)}</span>
							<span>{formatDate(dataset.createdAt)}</span>
						</div>
					</button>
				{/each}
			</div>
		{/if}
	</div>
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
