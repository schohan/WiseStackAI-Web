<script lang="ts">
	import DatasetUploader from "./DatasetUploader.svelte";
	import DatasetRecordSlideOver from "./DatasetRecordSlideOver.svelte";
	import { formatRunModel } from "../../lib/modules/platform-models/run-model";
	import DatasetGuideButton from "./DatasetGuideButton.svelte";
	import type {
		ExpectedAssertion,
		JsonValue,
	} from "../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";
	import {
		expectedPreviewText,
		jsonPreviewText,
	} from "../../lib/features/golden-datasets/workflows/datasets/sample-catalog/preview-text";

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
		teamId: string;
		projectId?: string;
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

	interface Sample {
		input: JsonValue | string;
		expected?: ExpectedAssertion;
		expectedOutput?: string;
		evaluationCriteria?: string[];
		tags?: string[];
		synthesisMetadata?: {
			inferenceId?: string;
			displayName?: string;
			runner?: "mock" | "live";
		};
	}

	interface Props {
		orgId: string;
		dataset: Dataset;
		canEdit: boolean;
		canDelete: boolean;
		onback: () => void;
		ondelete: (dataset: Dataset) => void;
	}

	let { orgId, dataset, canEdit, canDelete, onback, ondelete }: Props = $props();

	// svelte-ignore state_referenced_locally
	let selectedVersion = $state(dataset.currentVersion);
	let samples = $state<Sample[]>([]);
	let totalSamples = $state(0);
	let samplesLoading = $state(false);
	let samplesError = $state<string | null>(null);

	let page = $state(0);
	const PAGE_SIZE = 50;
	let totalPages = $derived(Math.max(1, Math.ceil(totalSamples / PAGE_SIZE)));

	let addingVersion = $state(false);
	let recordOpen = $state(false);
	let recordTitle = $state("Sample");
	let record = $state<Record<string, unknown> | null>(null);

	function openRecord(sample: Sample, index: number) {
		record = sample as unknown as Record<string, unknown>;
		recordTitle = `Sample ${page * PAGE_SIZE + index + 1}`;
		recordOpen = true;
	}

	function closeRecord() {
		recordOpen = false;
	}

	function onRecordKey(event: KeyboardEvent, sample: Sample, index: number) {
		if (event.key !== "Enter" && event.key !== " ") return;
		event.preventDefault();
		openRecord(sample, index);
	}

	// Editing metadata
	let editing = $state(false);
	// svelte-ignore state_referenced_locally
	let editName = $state(dataset.name);
	// svelte-ignore state_referenced_locally
	let editDescription = $state(dataset.description ?? "");
	let editSaving = $state(false);
	let editError = $state<string | null>(null);

	let currentVersionRef = $derived(
		dataset.versions.find((v) => v.version === selectedVersion),
	);

	async function fetchSamples() {
		samplesLoading = true;
		samplesError = null;
		try {
			const skip = page * PAGE_SIZE;
			const res = await fetch(
				`/api/orgs/${orgId}/datasets/${dataset._id}/versions?version=${selectedVersion}&skip=${skip}&limit=${PAGE_SIZE}`,
			);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as { samples: Sample[]; total: number };
			samples = data.samples;
			totalSamples = data.total;
		} catch (err) {
			samplesError = err instanceof Error ? err.message : "Failed to load samples";
		} finally {
			samplesLoading = false;
		}
	}

	function handleVersionChange(e: Event) {
		const select = e.target as HTMLSelectElement;
		selectedVersion = parseInt(select.value, 10);
		page = 0;
	}

	function prevPage() {
		if (page > 0) page--;
	}

	function nextPage() {
		if (page < totalPages - 1) page++;
	}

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
		onback();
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

	function sampleInputText(sample: Sample): string {
		return jsonPreviewText(sample.input);
	}

	function sampleExpectedText(sample: Sample): string {
		if (typeof sample.expectedOutput === "string" && sample.expectedOutput.length > 0) {
			return sample.expectedOutput;
		}
		return expectedPreviewText(sample.expected);
	}

	function sampleCriteriaText(sample: Sample): string {
		if (sample.evaluationCriteria && sample.evaluationCriteria.length > 0) {
			return sample.evaluationCriteria.join(", ");
		}
		if (sample.tags && sample.tags.length > 0) {
			return sample.tags.join(", ");
		}
		return "—";
	}

	function truncate(value: unknown, maxLen: number): string {
		const str = typeof value === "string" ? value : jsonPreviewText(value);
		if (str.length <= maxLen) return str;
		return str.slice(0, maxLen) + "...";
	}

	$effect(() => {
		// Re-fetch when version or page changes
		selectedVersion;
		page;
		fetchSamples();
	});
</script>

{#if addingVersion}
	<DatasetUploader
		{orgId}
		teams={[]}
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
		<div class="flex items-start justify-between mb-6">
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
							<button class="btn btn--primary text-sm" onclick={saveEdit} disabled={editSaving || !editName.trim()}>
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
					<div class="flex items-center gap-3 mt-2">
						<span class="badge badge--info text-xs uppercase">{dataset.format}</span>
						<span class="badge badge--success text-xs">v{dataset.currentVersion}</span>
						<span class="text-xs text-slate-500 dark:text-slate-400">
							{dataset.versions.length} version{dataset.versions.length !== 1 ? "s" : ""}
						</span>
					</div>
				{/if}
			</div>
			{#if !editing}
				<div class="flex items-center gap-2">
					<DatasetGuideButton guideId="detail" />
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

		<!-- Metadata cards -->
		<div class="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
			<div class="card p-4">
				<p class="text-xs text-slate-500 dark:text-slate-400 mb-1">Current Version</p>
				<p class="text-lg font-semibold text-slate-900 dark:text-white">v{dataset.currentVersion}</p>
			</div>
			<div class="card p-4">
				<p class="text-xs text-slate-500 dark:text-slate-400 mb-1">Samples</p>
				<p class="text-lg font-semibold text-slate-900 dark:text-white">
					{currentVersionRef?.sampleCount ?? 0}
				</p>
			</div>
			<div class="card p-4">
				<p class="text-xs text-slate-500 dark:text-slate-400 mb-1">Total Storage</p>
				<p class="text-lg font-semibold text-slate-900 dark:text-white">
					{formatSize(dataset.versions.reduce((s, v) => s + v.storageSizeMb, 0))}
				</p>
			</div>
			<div class="card p-4">
				<p class="text-xs text-slate-500 dark:text-slate-400 mb-1">Created</p>
				<p class="text-sm font-medium text-slate-900 dark:text-white">{formatDate(dataset.createdAt)}</p>
			</div>
		</div>

		<!-- Version History -->
		{#if dataset.versions.length > 1}
			<div class="card p-5 mb-6">
				<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-3">Version History</h2>
				<div class="space-y-2">
					{#each [...dataset.versions].reverse() as ver}
						<div class="flex items-center justify-between py-2 px-3 rounded-md text-sm {ver.version === selectedVersion ? 'bg-blue-50 dark:bg-blue-900/20' : 'hover:bg-slate-50 dark:hover:bg-gray-800'}">
							<div class="flex items-center gap-3">
								<span class="font-medium text-slate-900 dark:text-white">v{ver.version}</span>
								<span class="text-xs text-slate-500 dark:text-slate-400">{ver.sampleCount} samples</span>
								<span class="text-xs text-slate-500 dark:text-slate-400">{formatSize(ver.storageSizeMb)}</span>
								<span class="badge text-xs {ver.status === 'ready' ? 'badge--success' : ver.status === 'error' ? 'badge--danger' : 'badge--warning'}">
									{ver.status}
								</span>
							</div>
							<div class="flex items-center gap-3">
								<span class="text-xs text-slate-400 dark:text-slate-500">{formatDate(ver.createdAt)}</span>
								{#if ver.version !== selectedVersion}
									<button
										class="text-xs text-blue-600 dark:text-blue-400 hover:underline"
										onclick={() => { selectedVersion = ver.version; page = 0; }}
									>
										View
									</button>
								{/if}
							</div>
						</div>
					{/each}
				</div>
			</div>
		{/if}

		<!-- Version Selector + Samples -->
		<div class="card p-5">
			<div class="flex items-center justify-between mb-4">
				<h2 class="text-sm font-semibold text-slate-900 dark:text-white">
					Samples
					{#if totalSamples > 0}
						<span class="font-normal text-slate-500 dark:text-slate-400">
							({page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, totalSamples)} of {totalSamples})
						</span>
					{/if}
				</h2>

				{#if dataset.versions.length > 1}
					<div class="flex items-center gap-2">
						<label for="version-select" class="text-xs text-slate-500 dark:text-slate-400">Version:</label>
						<select
							id="version-select"
							class="form-input text-sm py-1 px-2"
							value={selectedVersion}
							onchange={handleVersionChange}
						>
							{#each [...dataset.versions].reverse() as ver}
								<option value={ver.version}>v{ver.version} ({ver.sampleCount} samples)</option>
							{/each}
						</select>
					</div>
				{/if}
			</div>

			{#if samplesError}
				<div class="text-center py-6">
					<p class="text-sm text-danger mb-3">{samplesError}</p>
					<button class="btn btn--secondary text-sm" onclick={fetchSamples}>Retry</button>
				</div>
			{:else if samplesLoading}
				<div class="space-y-3">
					{#each Array(5) as _}
						<div class="animate-pulse flex gap-4">
							<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded w-8"></div>
							<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded flex-1"></div>
							<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded flex-1"></div>
						</div>
					{/each}
				</div>
			{:else if samples.length === 0}
				<p class="text-sm text-slate-500 dark:text-slate-400 text-center py-6">No samples in this version.</p>
			{:else}
				{@const synthesized = samples.find((sample) => sample.synthesisMetadata)}
				{#if synthesized?.synthesisMetadata}
					<p class="mb-3 text-sm text-slate-600 dark:text-slate-300">
						{synthesized.synthesisMetadata.inferenceId || synthesized.synthesisMetadata.displayName || synthesized.synthesisMetadata.runner
							? formatRunModel({
									requestedInferenceId: synthesized.synthesisMetadata.inferenceId ?? null,
									displayName: synthesized.synthesisMetadata.displayName ?? null,
									providerSlug: null,
									runner: synthesized.synthesisMetadata.runner ?? "live",
								})
							: "Model was not recorded"}
					</p>
				{/if}
				<div class="overflow-x-auto">
					<table class="w-full text-sm">
						<thead>
							<tr class="border-b border-slate-200 dark:border-gray-700">
								<th class="text-left py-2 px-3 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase w-12">#</th>
								<th class="text-left py-2 px-3 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Input</th>
								<th class="text-left py-2 px-3 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Expected Output</th>
								<th class="text-left py-2 px-3 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Criteria</th>
							</tr>
						</thead>
						<tbody>
							{#each samples as sample, i}
								{@const inputText = sampleInputText(sample)}
								{@const expectedText = sampleExpectedText(sample)}
								<tr
									class="cursor-pointer border-b border-slate-100 hover:bg-slate-50 dark:border-gray-800 dark:hover:bg-gray-800/60"
									tabindex="0"
									role="button"
									aria-label="View full sample {page * PAGE_SIZE + i + 1}"
									onclick={() => openRecord(sample, i)}
									onkeydown={(event) => onRecordKey(event, sample, i)}
								>
									<td class="py-2 px-3 text-slate-400 text-xs">{page * PAGE_SIZE + i + 1}</td>
									<td class="py-2 px-3 text-slate-700 dark:text-slate-300 max-w-xs">
										<span class="block">{truncate(inputText, 120)}</span>
									</td>
									<td class="py-2 px-3 text-slate-700 dark:text-slate-300 max-w-xs">
										<span class="block">{truncate(expectedText, 120)}</span>
									</td>
									<td class="py-2 px-3 text-slate-500 dark:text-slate-400 text-xs">
										{sampleCriteriaText(sample)}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>

				<!-- Pagination -->
				{#if totalPages > 1}
					<div class="flex items-center justify-between mt-4 pt-3 border-t border-slate-200 dark:border-gray-700">
						<button
							class="btn btn--secondary text-sm"
							onclick={prevPage}
							disabled={page === 0}
						>
							Previous
						</button>
						<span class="text-xs text-slate-500 dark:text-slate-400">
							Page {page + 1} of {totalPages}
						</span>
						<button
							class="btn btn--secondary text-sm"
							onclick={nextPage}
							disabled={page >= totalPages - 1}
						>
							Next
						</button>
					</div>
				{/if}
			{/if}
		</div>

	<DatasetRecordSlideOver
		open={recordOpen}
		title={recordTitle}
		subtitle="{dataset.name} · v{selectedVersion}"
		{record}
		onclose={closeRecord}
	/>
{/if}
