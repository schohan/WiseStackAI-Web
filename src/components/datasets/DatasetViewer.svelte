<script lang="ts">
	import DatasetIntakeShell from "./intake/DatasetIntakeShell.svelte";
	import DatasetRecords from "./DatasetRecords.svelte";
	import DatasetTaskSettings from "./DatasetTaskSettings.svelte";
	import DatasetImageBatch from "./DatasetImageBatch.svelte";
	import CaseLabeller from "./CaseLabeller.svelte";
	import DatasetPiiPanel from "./DatasetPiiPanel.svelte";
	import type { DatasetField, DatasetTaskType } from "../../lib/dataset-task-types";
	import DatasetUsage from "./DatasetUsage.svelte";
	import ConfirmDialog from "../ui/ConfirmDialog.svelte";
	import { selectReadyDatasetVersion } from "./dataset-display";
	import { formatProjectHomeDate } from "../../lib/find/project-home";
	import type { DatasetUse } from "../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";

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
		testHref?: (version: number) => string;
		/** Loads the dataset again; this page is mounted anew when its version changed. */
		onversionuploaded: () => void | Promise<void>;
		/** Details changed here, such as the name or what the dataset tests. */
		onchanged: (changes: Partial<Dataset>) => void;
		ondeleted: () => void;
	}

	let { orgId, dataset, canEdit, canDelete, onback, testHref, onversionuploaded, onchanged, ondeleted }: Props = $props();

	// svelte-ignore state_referenced_locally
	let selectedVersion = $state(selectReadyDatasetVersion(dataset)?.version ?? dataset.currentVersion);
	let addingVersion = $state(false);
	/** The review screen is open while the address has `review`, so Back, Forward and reload work. */
	let labelling = $state(hasReviewParam());
	/** Cases of the shown version still holding model pre-filled answers. */
	let unreviewedCases = $state(0);

	function hasReviewParam(): boolean {
		return typeof window !== "undefined" && new URLSearchParams(window.location.search).has("review");
	}

	function reviewAddress(caseId: string) {
		const url = new URL(window.location.href);
		url.searchParams.set("review", caseId);
		history.pushState({ review: true }, "", url);
	}

	/** Records were added in a new version: loads it, and opens the review there when asked. */
	async function showAdded(reviewCaseId?: string) {
		// The page mounted for the new version reads the address.
		if (reviewCaseId) reviewAddress(reviewCaseId);
		await onversionuploaded();
		if (reviewCaseId && hasReviewParam()) labelling = true;
	}

	/** Opens the review screen at one record, or at the next one to review. */
	function startReview(caseId = "next") {
		reviewAddress(caseId);
		labelling = true;
		window.scrollTo(0, 0);
	}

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
				throw new Error(data.error ?? "Couldn't save the dataset.");
			}

			const updated = (await res.json()) as Dataset;
			onchanged({ name: updated.name, description: updated.description });
			editing = false;
		} catch (err) {
			editError = err instanceof Error ? err.message : "Couldn't save the dataset.";
		} finally {
			editSaving = false;
		}
	}

	function handleVersionUploaded() {
		addingVersion = false;
		onversionuploaded();
	}

	const currentRecords = $derived(dataset.versions.find((version) => version.version === dataset.currentVersion)?.sampleCount ?? 0);
	const shown = $derived(dataset.versions.find((version) => version.version === selectedVersion));
	/** What the records are searched for; a personal-data finding searches for its record. */
	let query = $state("");
	let recordsElement = $state<HTMLElement | null>(null);

	function openCase(caseId: string) {
		query = caseId;
		recordsElement?.scrollIntoView({ block: "start", behavior: "smooth" });
	}

	let usage = $state<DatasetUse[] | null>(null);
	let usageError = $state(false);
	let askDelete = $state(false);
	/** Set by a delete that benchmarks stop, so the list reads as the reason. */
	let deleteBlocked = $state(false);
	let deleting = $state(false);
	let deleteError = $state<string | null>(null);

	async function loadUsage(): Promise<DatasetUse[] | null> {
		usageError = false;
		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets/${dataset._id}/usage`);
			if (!res.ok) throw new Error();
			usage = ((await res.json()) as { usage: DatasetUse[] }).usage;
			return usage;
		} catch {
			usageError = true;
			return null;
		}
	}

	async function startDelete() {
		deleting = true;
		deleteError = null;
		deleteBlocked = false;
		const uses = await loadUsage();
		deleting = false;
		if (uses === null) deleteError = "Couldn't check what uses this dataset. Try again.";
		else if (uses.length > 0) deleteBlocked = true;
		else askDelete = true;
	}

	async function confirmDelete() {
		deleting = true;
		deleteError = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets/${dataset._id}`, { method: "DELETE" });
			if (res.ok) {
				ondeleted();
				return;
			}
			const data = (await res.json().catch(() => ({}))) as { error?: string; usage?: DatasetUse[] };
			if (data.usage) {
				// A benchmark started using it after the check.
				usage = data.usage;
				deleteBlocked = true;
				askDelete = false;
				return;
			}
			throw new Error(data.error);
		} catch (err) {
			deleteError = (err instanceof Error && err.message) || "Couldn't delete this dataset. Try again.";
		} finally {
			deleting = false;
		}
	}

	$effect(() => {
		void loadUsage();
	});

	function formatSize(mb: number): string {
		if (mb < 1) return `${Math.round(mb * 1024)} KB`;
		return `${mb.toFixed(1)} MB`;
	}

</script>

<svelte:window onpopstate={() => { if (hasReviewParam()) labelling = true; }} />

{#if labelling && extraction && canEdit && dataset.fieldSchema}
	<CaseLabeller
		{orgId}
		datasetId={dataset._id}
		datasetName={dataset.name}
		version={dataset.currentVersion}
		fieldSchema={dataset.fieldSchema}
		onclose={() => {
			labelling = false;
			onversionuploaded();
		}}
	/>
{:else if addingVersion}
	<DatasetIntakeShell
		{orgId}
		projectId={dataset.projectId ?? ""}
		datasetId={dataset._id}
		embedded
		replaces={{ name: dataset.name, version: dataset.currentVersion, records: currentRecords }}
		onsave={handleVersionUploaded}
		oncancel={() => (addingVersion = false)}
	/>
{:else}
	<button type="button" class="link mb-3 text-sm" onclick={onback}>← Back to datasets</button>

	<div class="mb-4 flex flex-wrap items-start justify-between gap-3">
		{#if editing}
			<div class="w-full max-w-lg space-y-3">
				<label class="form-label block">
					Name
					<input type="text" class="form-input mt-1 w-full" maxlength="200" bind:value={editName} />
				</label>
				<label class="form-label block">
					Description <span class="font-normal text-ink-subtle">(optional)</span>
					<textarea class="form-input mt-1 w-full" rows="2" bind:value={editDescription}></textarea>
				</label>
				{#if editError}<p class="text-error" role="alert">{editError}</p>{/if}
				<div class="flex gap-2">
					<button type="button" aria-busy={editSaving} class="btn btn--primary btn--sm" onclick={saveEdit} disabled={editSaving || !editName.trim()}>
						{editSaving ? "Saving…" : "Save"}
					</button>
					<button type="button" class="btn btn--ghost btn--sm" onclick={cancelEdit} disabled={editSaving}>Cancel</button>
				</div>
			</div>
		{:else}
			<div class="min-w-0">
				<h2 class="page-title wrap-anywhere">{dataset.name}</h2>
				<p class="page-meta">
					{#if shown}v{shown.version}{shown.version === dataset.currentVersion ? "" : ` of ${dataset.currentVersion}`} · {shown.sampleCount} {shown.sampleCount === 1 ? "record" : "records"} · Added {formatProjectHomeDate(shown.createdAt)}{:else}No records yet{/if}
					{#if usage}· {#if usage.length > 0}<a class="link" href="#dataset-usage">Used by {usage.length} {usage.length === 1 ? "dataset test" : "dataset tests"}</a>{:else}Not used by a dataset test yet{/if}{/if}
				</p>
				{#if dataset.description}<p class="mt-1 max-w-3xl text-sm text-ink-muted wrap-anywhere">{dataset.description}</p>{/if}
			</div>
			<div class="flex flex-wrap items-center gap-2">
				{#if testHref && selectReadyDatasetVersion(dataset, selectedVersion)}
					<a class="btn btn--primary btn--sm" href={testHref(selectedVersion)}>Test models on v{selectedVersion}</a>
				{/if}
				{#if canEdit}
					<button type="button" class="btn btn--secondary btn--sm" onclick={() => (addingVersion = true)}>New version</button>
					<button type="button" class="btn btn--secondary btn--sm" onclick={startEdit}>Edit name</button>
				{/if}
				{#if canDelete}
					<button type="button" class="btn btn--ghost btn--sm text-danger" aria-busy={deleting} disabled={deleting} onclick={startDelete}>Delete…</button>
				{/if}
			</div>
		{/if}
	</div>

	<div class="space-y-4">
		{#if deleteBlocked && usage}
			<div class="notice notice--warning" role="alert">
				<p class="font-medium">This dataset can't be deleted yet. Delete these dataset tests first:</p>
				<DatasetUsage {usage} projectId={dataset.projectId} currentVersion={dataset.currentVersion} />
			</div>
		{/if}
		{#if deleteError && !askDelete}<p class="notice notice--danger" role="alert">{deleteError}</p>{/if}

		<DatasetTaskSettings {orgId} {dataset} {selectedVersion} {canEdit} onsaved={onchanged} />

		{#if dataset.currentVersion > 0}
			<DatasetPiiPanel
				{orgId}
				datasetId={dataset._id}
				version={selectedVersion}
				currentVersion={dataset.currentVersion}
				onopencase={openCase}
				onchanged={(newVersion) => {
					if (newVersion) selectedVersion = newVersion;
					onversionuploaded();
				}}
			/>
		{/if}

		{#if extraction && canEdit}
			<DatasetImageBatch {orgId} projectId={dataset.projectId ?? ""} datasetId={dataset._id} teamId={dataset.teamId} onadded={showAdded}>
				{#if dataset.currentVersion > 0}
					<button type="button" class="btn {unreviewedCases > 0 ? 'btn--primary' : 'btn--secondary'} btn--sm" onclick={() => startReview()}>Review records</button>
					{#if unreviewedCases > 0 && selectedVersion === dataset.currentVersion}
						<p class="text-sm text-amber-800 dark:text-amber-200">
							{unreviewedCases === 1 ? "1 record has" : `${unreviewedCases} records have`} answers a model filled in. Check them before a dataset test uses them.
						</p>
					{/if}
				{/if}
			</DatasetImageBatch>
		{/if}

		{#if dataset.currentVersion > 0}
			<div bind:this={recordsElement} class="scroll-mt-4">
				<DatasetRecords {orgId} {dataset} {selectedVersion} bind:query onreview={extraction && canEdit && selectedVersion === dataset.currentVersion ? startReview : undefined} onmetadata={(metadata) => (unreviewedCases = metadata.unreviewedCases ?? 0)}>
					{#snippet controls()}
						{#if dataset.versions.length > 1}
							<select class="form-select w-auto text-sm" aria-label="Version" bind:value={selectedVersion}>
								{#each [...dataset.versions].reverse() as version (version.version)}
									<option value={version.version}>v{version.version}{version.version === dataset.currentVersion ? " (latest)" : ""}{version.status !== "ready" ? ` · ${version.status}` : ""}</option>
								{/each}
							</select>
						{/if}
					{/snippet}
				</DatasetRecords>
			</div>
		{/if}

		<section id="dataset-usage" class="panel scroll-mt-4" aria-labelledby="dataset-usage-title">
			<h2 id="dataset-usage-title" class="section-title">Used by</h2>
			{#if usage?.length}
				<DatasetUsage {usage} projectId={dataset.projectId} currentVersion={dataset.currentVersion} />
				<p class="mt-1 text-xs text-ink-subtle">A dataset test keeps the version it was set up with until you change it there.</p>
			{:else if usageError}
				<p class="mt-1 text-sm text-ink-muted">Couldn't load this. <button type="button" class="link" onclick={loadUsage}>Retry</button></p>
			{:else if usage}
				<p class="mt-1 text-sm text-ink-muted">No dataset test uses this dataset yet.</p>
			{:else}
				<p class="mt-1 text-sm text-ink-muted" role="status">Loading…</p>
			{/if}
		</section>

		<details class="text-sm text-ink-muted">
			<summary class="cursor-pointer">Version history</summary>
			<ul class="mt-2 space-y-1">
				{#each [...dataset.versions].reverse() as version (version.version)}
					<li>v{version.version} · {version.sampleCount} {version.sampleCount === 1 ? "record" : "records"} · {formatProjectHomeDate(version.createdAt)}{version.status !== "ready" ? ` · ${version.status}` : ""}</li>
				{/each}
			</ul>
			<p class="mt-2">Created {formatProjectHomeDate(dataset.createdAt)} · {formatSize(dataset.versions.reduce((total, version) => total + version.storageSizeMb, 0))} stored</p>
		</details>
	</div>

	<ConfirmDialog bind:open={askDelete} title={`Delete "${dataset.name}"?`} confirmLabel="Delete" tone="danger" busy={deleting} onconfirm={confirmDelete}>
		{dataset.versions.length > 1 ? `All ${dataset.versions.length} versions are` : "It is"} deleted for good. No dataset test uses it.
		{#if deleteError}<p class="mt-2 text-danger" role="alert">{deleteError}</p>{/if}
	</ConfirmDialog>
{/if}
