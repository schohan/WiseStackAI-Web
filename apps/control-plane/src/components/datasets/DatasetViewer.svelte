<script lang="ts">
	import DatasetUploader from "./DatasetUploader.svelte";
	import DatasetRecords from "./DatasetRecords.svelte";
	import DatasetTaskSettings from "./DatasetTaskSettings.svelte";
	import DatasetImageBatch from "./DatasetImageBatch.svelte";
	import CaseLabeller from "./CaseLabeller.svelte";
	import DatasetPiiPanel from "./DatasetPiiPanel.svelte";
	import type { DatasetField, DatasetTaskType } from "../../lib/dataset-task-types";
	import { selectReadyDatasetVersion } from "./dataset-display";

	interface DatasetVersionRef {
		version: number;
		versionId: string;
		sampleCount: number;
		storageSizeMb: number;
		status: "processing" | "ready" | "error";
		piiStatus?: "clean" | "findings" | "masked" | "acknowledged";
		createdBy: string;
		createdAt: string;
	}

	interface Dataset {
		_id: string;
		organizationId: string;
		teamId: string | null;
		name: string;
		description?: string;
		currentVersion: number;
		versions: DatasetVersionRef[];
		format: "json" | "csv";
		status: "active" | "archived";
		projectId?: string;
		taskType?: DatasetTaskType;
		fieldSchema?: DatasetField[];
		criteria?: string[];
		hasImages?: boolean;
		createdBy: string;
		createdAt: string;
		updatedAt: string;
	}

	interface Props {
		orgId: string;
		dataset: Dataset;
		canEdit: boolean;
		canDelete: boolean;
		onback: () => void;
		useHref?: (version: number) => string;
		onversionuploaded: () => void;
		ondelete: (dataset: Dataset) => void;
	}

	let { orgId, dataset, canEdit, canDelete, onback, useHref, onversionuploaded, ondelete }: Props = $props();

	// svelte-ignore state_referenced_locally
	let selectedVersion = $state(selectReadyDatasetVersion(dataset)?.version ?? dataset.currentVersion);
	let addingVersion = $state(false);
	let labelling = $state(false);
	/** Cases of the shown version still holding model pre-filled answers. */
	let unreviewedCases = $state(0);
	const extraction = $derived(dataset.taskType === "field_extraction" && (dataset.fieldSchema?.length ?? 0) > 0);
	// Editing metadata
	let editing = $state(false);
	// svelte-ignore state_referenced_locally
	let editName = $state(dataset.name);
	// svelte-ignore state_referenced_locally
	let editDescription = $state(dataset.description ?? "");
	let editSaving = $state(false);
	let editError = $state<string | null>(null);

	function startEdit() {
		editName = dataset.name;
		editDescription = dataset.description ?? "";
		editing = true;
		editError = null;
	}

	function cancelEdit() {
		editing = false;
		editError = null;
	}

	async function saveEdit() {
		editSaving = true;
		editError = null;
		try {
			const payload: Record<string, string> = {};
			if (editName.trim() !== dataset.name) payload.name = editName.trim();
			if (editDescription.trim() !== (dataset.description ?? "")) {
				payload.description = editDescription.trim();
			}

			if (Object.keys(payload).length === 0) {
				editing = false;
				return;
			}

			const res = await fetch(`/api/orgs/${orgId}/datasets/${dataset._id}`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload),
			});

			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to update dataset");
			}

			const updated = (await res.json()) as Dataset;
			dataset.name = updated.name;
			dataset.description = updated.description;
			editing = false;
		} catch (err) {
			editError = err instanceof Error ? err.message : "Failed to save";
		} finally {
			editSaving = false;
		}
	}

	function handleVersionUploaded() {
		addingVersion = false;
		onversionuploaded();
	}

	function formatDate(dateStr: string): string {
		return new Date(dateStr).toLocaleDateString("en-US", {
			month: "short",
			day: "numeric",
			year: "numeric",
			hour: "2-digit",
			minute: "2-digit",
		});
	}

	function formatSize(mb: number): string {
		if (mb < 1) return `${Math.round(mb * 1024)} KB`;
		return `${mb.toFixed(1)} MB`;
	}

</script>

{#if labelling && dataset.fieldSchema}
	<CaseLabeller
		{orgId}
		datasetId={dataset._id}
		version={dataset.currentVersion}
		fieldSchema={dataset.fieldSchema}
		onclose={() => {
			labelling = false;
			onversionuploaded();
		}}
	/>
{:else if addingVersion}
	<DatasetUploader
		{orgId}
		projectId={dataset.projectId}
		datasetId={dataset._id}
		onsave={handleVersionUploaded}
		oncancel={() => (addingVersion = false)}
	/>
{:else}
	<!-- Back button -->
	<button
			class="flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 mb-4"
			onclick={onback}
		>
			<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
			</svg>
			Back to datasets
		</button>

	<!-- Dataset header -->
	<div class="mb-6 flex flex-wrap items-start justify-between gap-3">
		<div>
			{#if editing}
				<div class="space-y-3 max-w-md">
					<input
						type="text"
						class="form-input w-full text-lg font-bold"
						bind:value={editName}
					/>
					<textarea
						class="form-input w-full"
						rows="2"
						bind:value={editDescription}
						placeholder="Description (optional)"
					></textarea>
					{#if editError}
						<p class="text-sm text-danger">{editError}</p>
					{/if}
					<div class="flex gap-2">
						<button aria-busy={editSaving} class="btn btn--primary text-sm" onclick={saveEdit} disabled={editSaving || !editName.trim()}>
							{editSaving ? "Saving..." : "Save"}
						</button>
						<button class="btn btn--secondary text-sm" onclick={cancelEdit} disabled={editSaving}>
							Cancel
						</button>
					</div>
				</div>
			{:else}
				<h1 class="text-2xl font-bold text-slate-900 dark:text-white">{dataset.name}</h1>
				{#if dataset.description}
					<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">{dataset.description}</p>
				{/if}
			{/if}
		</div>
		{#if !editing}
			<div class="flex flex-wrap items-center gap-2">
				{#if useHref && selectReadyDatasetVersion(dataset, selectedVersion)}
					<a class="btn btn--primary text-sm" href={useHref(selectedVersion)}>
						Use v{selectedVersion} in benchmark
					</a>
				{/if}
				{#if canEdit}
					<button class="btn btn--secondary text-sm" onclick={startEdit}>Edit</button>
					<button class="btn btn--secondary text-sm" onclick={() => (addingVersion = true)}>
						Add Version
					</button>
				{/if}
				{#if canDelete}
					<button
						class="btn btn--ghost text-sm text-danger"
						onclick={() => ondelete(dataset)}
					>
						Delete
					</button>
				{/if}
			</div>
		{/if}
	</div>

	<DatasetTaskSettings {orgId} {dataset} {selectedVersion} {canEdit} />

	{#if dataset.currentVersion > 0}
		<DatasetPiiPanel
			{orgId}
			datasetId={dataset._id}
			version={selectedVersion}
			currentVersion={dataset.currentVersion}
			onchanged={(newVersion) => {
				if (newVersion) selectedVersion = newVersion;
				onversionuploaded();
			}}
		/>
	{/if}

	{#if extraction && canEdit}
		<div class="mb-4 flex flex-wrap items-center gap-3">
			<DatasetImageBatch {orgId} datasetId={dataset._id} teamId={dataset.teamId} onadded={() => onversionuploaded()} />
			{#if dataset.currentVersion > 0}
				<button type="button" class="btn {unreviewedCases > 0 ? 'btn--primary' : 'btn--secondary'} text-sm" onclick={() => (labelling = true)}>
					Label cases
				</button>
				{#if unreviewedCases > 0 && selectedVersion === dataset.currentVersion}
					<p class="text-sm text-amber-800 dark:text-amber-200">
						{unreviewedCases === 1 ? "1 case has" : `${unreviewedCases} cases have`} model pre-filled fields to review.
					</p>
				{/if}
			{/if}
		</div>
	{/if}

	<DatasetRecords {orgId} {dataset} {selectedVersion} onmetadata={(metadata) => (unreviewedCases = metadata.unreviewedCases ?? 0)}>
		{#snippet controls()}
			<label class="flex items-center gap-2 text-sm">
				Version
				<select class="form-input text-sm" bind:value={selectedVersion}>
					{#each [...dataset.versions].reverse() as version (version.version)}
						<option value={version.version}>v{version.version}{version.status !== "ready" ? ` · ${version.status}` : ""}</option>
					{/each}
				</select>
			</label>
		{/snippet}
	</DatasetRecords>

	<details class="mt-4 text-sm text-slate-600 dark:text-slate-300">
		<summary class="cursor-pointer">Dataset details and version history</summary>
		<p class="my-3">{dataset.format.toUpperCase()} · Created {formatDate(dataset.createdAt)} · {formatSize(dataset.versions.reduce((total, version) => total + version.storageSizeMb, 0))} total storage</p>
		<ul class="space-y-1">
			{#each [...dataset.versions].reverse() as version (version.version)}
				<li>v{version.version} · {version.sampleCount} records · {version.status} · {formatDate(version.createdAt)}</li>
			{/each}
		</ul>
	</details>
{/if}
