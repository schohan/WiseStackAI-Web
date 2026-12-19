<script lang="ts">
	import { onDestroy } from "svelte";
	import GoldenDatasetHelp from "../GoldenDatasetHelp.svelte";
	import { projectTabNarrowPageClass } from "../../../lib/find/project-tab-layout";
	import DatasetMetadataForm from "./DatasetMetadataForm.svelte";
	import TaskTypePicker from "../TaskTypePicker.svelte";
	import FieldSchemaEditor from "../FieldSchemaEditor.svelte";
	import CriteriaEditor from "../CriteriaEditor.svelte";
	import {
		normalizeCriteria,
		normalizeFieldSchema,
		taskTypeUsesCriteria,
		suggestFieldSchema,
		type DatasetField,
		type DatasetTaskType,
	} from "../../../lib/dataset-task-types";
	import GoldenImportPanel, { type ProductionLogFile } from "./GoldenImportPanel.svelte";
	import DocumentUploadPanel from "./DocumentUploadPanel.svelte";
	import ContextBuilderPanel from "./ContextBuilderPanel.svelte";
	import SynthesisOptionsForm from "./SynthesisOptionsForm.svelte";
	import SynthesisJobProgress from "./SynthesisJobProgress.svelte";
	import SynthesisReviewTable from "./SynthesisReviewTable.svelte";
	import DatasetGuideButton from "../DatasetGuideButton.svelte";
	import type { DatasetGuideId } from "../../../lib/datasets/dataset-guides";
	import type { IntakeMode, Sample } from "./types";
	import { authoredDatasetBlocker, expectedAnswerRequired } from "../../../lib/datasets/case-authoring";

	interface Props {
		orgId: string;
		datasetId?: string;
		/** With `datasetId`: the version this upload takes over from. */
		replaces?: { name: string; version: number; records: number };
		/** The project the new dataset (or generation job) belongs to. */
		projectId: string;
		resumeSynthesisJobId?: string;
		embedded?: boolean;
		initialMode?: IntakeMode;
		enabledModes?: IntakeMode[];
		showPageHeader?: boolean;
		onsave: (datasetId?: string) => void;
		oncancel: () => void;
	}

	let {
		orgId,
		datasetId,
		replaces,
		projectId,
		resumeSynthesisJobId,
		embedded = false,
		initialMode = "import",
		enabledModes,
		showPageHeader = true,
		onsave,
		oncancel,
	}: Props = $props();

	const isNewVersion = $derived(!!datasetId);
	const synthesisEnabled = $derived(!isNewVersion);

	// Remounted by the caller when the starting mode changes.
	// svelte-ignore state_referenced_locally
	let mode = $state<IntakeMode>(initialMode);

	const modeLabels: Record<IntakeMode, string> = {
		import: "Import",
		documents: "From documents",
		contexts: "From contexts",
	};

	const visibleModes = $derived.by((): IntakeMode[] => {
		const offered: IntakeMode[] = synthesisEnabled
			? ["import", "documents", "contexts"]
			: ["import"];
		const allowed = enabledModes?.length
			? offered.filter((item) => enabledModes.includes(item))
			: offered;
		return allowed.length > 0 ? allowed : offered;
	});

	// What the dataset tests. Generated datasets are document Q&A; uploads ask.
	// svelte-ignore state_referenced_locally
	let taskType = $state<DatasetTaskType | null>(initialMode === "import" ? null : "document_qa");
	let fieldSchema = $state<DatasetField[]>([]);
	let criteria = $state<string[]>([]);
	let hasImages = $state(false);
	const suggestedFields = $derived(
		taskType === "field_extraction" ? suggestFieldSchema(importSamples) : [],
	);
	// Metadata
	let name = $state("");
	let description = $state("");

	// Import mode
	let importSamples = $state<Sample[]>([]);
	let importFormat = $state<"json" | "csv" | "jsonl" | null>(null);
	let productionLogs = $state<ProductionLogFile | null>(null);
	/** Cases typed in the panel, not read from a file. Only these are checked case by case here. */
	let authoredByHand = $state(false);

	// Synthesis mode
	let documents = $state<Array<{ documentId: string; originalName: string; sizeBytes: number }>>([]);
	let contexts = $state<string[][]>([]);
	let maxGoldensPerContext = $state(2);
	let includeExpectedOutput = $state(true);
	let documentQa = $state({ contextChunks: 6, unanswerableShare: 0.15, multiHopShare: 0.2 });
	let synthesisJobId = $state<string | null>(null);
	let jobStatus = $state("idle");
	let jobProgress = $state(0);
	let jobError = $state<string | undefined>();
	let draftSamples = $state<Sample[]>([]);
	let synthesisModelLabel = $state<string | null>(null);
	let pollTimer: ReturnType<typeof setTimeout> | null = null;
	let pollRequest: AbortController | undefined;
	let pollError = $state(false);
	let destroyed = false;
	const showingResumedJob = $derived(!!resumeSynthesisJobId);

	let uploading = $state(false);
	let uploadError = $state<string | null>(null);
	/** Set when pasted contexts hold personal data and the org only warns about it. */
	let contextPiiWarning = $state<string | null>(null);

	const creditsEstimated = $derived.by(() => {
		const contextCount =
			mode === "contexts"
				? contexts.filter((g) => g.some((c) => c.trim())).length
				: documents.length;
		const docCount = mode === "documents" ? documents.length : 0;
		return contextCount * maxGoldensPerContext * 2 + docCount * 1;
	});

	/** Why Save Dataset is off, in words for the person, or null when it can save. */
	const importBlocker = $derived.by((): string | null => {
		if (!isNewVersion && !name.trim()) return "Name the dataset.";
		if (!isNewVersion && !taskType) return "Choose what you are testing.";
		if (productionLogs) return null;
		if (importSamples.length === 0 || importFormat === null) return "Upload a file or add a case.";
		return authoredByHand
			? authoredDatasetBlocker({ name, taskType, samples: importSamples, isNewVersion })
			: null;
	});
	const canSubmitImport = $derived(!importBlocker && !uploading);

	const canStartSynthesis = $derived(
		!uploading &&
			name.trim().length > 0 &&
			((mode === "contexts" && contexts.some((g) => g.some((c) => c.trim()))) ||
				(mode === "documents" && documents.length > 0)) &&
			!synthesisJobId,
	);

	const canCommitSynthesis = $derived(
		jobStatus === "ready_for_review" &&
			draftSamples.length > 0 &&
			draftSamples.every(
				(s) =>
					(typeof s.input !== "string" || s.input.trim().length > 0) &&
					(!("value" in s.expected) || s.expected.value !== null),
			) &&
			!uploading,
	);

	const guideId = $derived.by((): DatasetGuideId => {
		if (isNewVersion) return "new-version";
		if (jobStatus === "ready_for_review") return "synthesis-review";
		if (mode === "documents") return "documents";
		if (mode === "contexts") return "contexts";
		return "import";
	});

	function stopPolling() {
		pollRequest?.abort();
		pollRequest = undefined;
		if (pollTimer) {
			clearTimeout(pollTimer);
			pollTimer = null;
		}
	}

	async function pollJob(jobId: string, request: AbortController) {
		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets/synthesis-jobs/${jobId}`, {
				signal: request.signal,
			});
			if (!res.ok) throw new Error("Could not load generation progress");
			const data = (await res.json()) as {
				status: string;
				progress: number;
				datasetName?: string;
				errorMessage?: string;
				draftSamples?: Sample[];
				modelLabel?: string;
			};
			if (request.signal.aborted) return;
			pollError = false;
			if (showingResumedJob) name = data.datasetName ?? "";
			jobStatus = data.status;
			jobProgress = data.progress ?? 0;
			jobError = data.errorMessage;
			synthesisModelLabel = data.modelLabel ?? synthesisModelLabel;
			if (data.draftSamples) draftSamples = data.draftSamples;
			if (["ready_for_review", "failed", "cancelled", "committed"].includes(data.status)) return;
			pollTimer = setTimeout(() => void pollJob(jobId, request), 2000);
		} catch {
			if (!request.signal.aborted) pollError = true;
		}
	}

	function startPolling(jobId: string) {
		stopPolling();
		if (destroyed) return;
		pollError = false;
		const request = new AbortController();
		pollRequest = request;
		void pollJob(jobId, request);
	}

	$effect(() => {
		if (!resumeSynthesisJobId) return;
		synthesisJobId = resumeSynthesisJobId;
		startPolling(resumeSynthesisJobId);
		return stopPolling;
	});

	onDestroy(() => {
		destroyed = true;
		stopPolling();
	});

	async function handleImportSubmit() {
		if (!canSubmitImport) return;
		uploading = true;
		uploadError = null;
		try {
			const url = isNewVersion
				? `/api/orgs/${orgId}/datasets/${datasetId}/versions`
				: `/api/orgs/${orgId}/datasets`;
			// The panel already turned CSV and JSONL files of cases into typed rows, so they go as JSON.
			const payload: Record<string, unknown> = productionLogs
				? { format: productionLogs.format, samples: productionLogs.data, source: "production_logs" }
				: { format: "json", samples: importSamples };
			if (replaces) payload.baseVersion = replaces.version;
			if (!isNewVersion) {
				payload.name = name.trim();
				payload.projectId = projectId;
				if (description.trim()) payload.description = description.trim();
				if (taskType) payload.taskType = taskType;
				if (hasImages) payload.hasImages = true;
				if (taskTypeUsesCriteria(taskType)) {
					const parsed = normalizeCriteria(criteria);
					if ("error" in parsed) throw new Error(parsed.error);
					if (parsed.criteria.length > 0) payload.criteria = parsed.criteria;
				}
				if (taskType === "field_extraction") {
					const fields = fieldSchema.length > 0 ? fieldSchema : suggestedFields;
					const parsed = normalizeFieldSchema(fields.filter((field) => field.name.trim()));
					if ("error" in parsed) throw new Error(parsed.error);
					if (parsed.fields.length === 0) throw new Error("Add the fields each case expects before uploading.");
					payload.fieldSchema = parsed.fields;
				}
			}
			const res = await fetch(url, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload),
			});
			const created = (await res.json()) as { _id?: string; error?: string };
			if (!res.ok) throw new Error(created.error ?? "Upload failed");
			onsave(created._id);
		} catch (err) {
			uploadError = err instanceof Error ? err.message : "Upload failed";
		} finally {
			uploading = false;
		}
	}

	async function handleStartSynthesis() {
		if (!canStartSynthesis) return;
		uploading = true;
		uploadError = null;
		try {
			const body: Record<string, unknown> = {
				name: name.trim(),
				projectId,
				mode: mode === "documents" ? "from_documents" : "from_contexts",
				options: {
					maxGoldensPerContext,
					includeExpectedOutput,
					...(mode === "documents" ? documentQa : {}),
				},
			};
			if (description.trim()) body.description = description.trim();
			if (mode === "contexts") {
				body.contexts = contexts.filter((g) => g.some((c) => c.trim()));
			} else {
				body.documentIds = documents.map((d) => d.documentId);
			}
			const res = await fetch(`/api/orgs/${orgId}/datasets/synthesis-jobs`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});
			const data = (await res.json()) as { jobId?: string; error?: string; piiWarning?: string };
			if (!res.ok) throw new Error(data.error ?? "Failed to start synthesis");
			contextPiiWarning = data.piiWarning ?? null;
			if (!data.jobId) throw new Error("The server did not return a generation job ID");
			synthesisJobId = data.jobId;
			jobStatus = "queued";
			jobProgress = 0;
			startPolling(data.jobId);
		} catch (err) {
			uploadError = err instanceof Error ? err.message : "Synthesis failed";
		} finally {
			uploading = false;
		}
	}

	async function handleCommitSynthesis() {
		if (!canCommitSynthesis || !synthesisJobId) return;
		uploading = true;
		uploadError = null;
		try {
			const res = await fetch(
				`/api/orgs/${orgId}/datasets/synthesis-jobs/${synthesisJobId}/commit`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ samples: draftSamples }),
				},
			);
			const data = (await res.json()) as { datasetId?: string; error?: string };
			if (!res.ok) throw new Error(data.error ?? "Commit failed");
			stopPolling();
			if (data.datasetId && taskType) {
				// Generated datasets record what they test; a failure here leaves the dataset usable.
				await fetch(`/api/orgs/${orgId}/datasets/${data.datasetId}`, {
					method: "PUT",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ taskType }),
				}).catch(() => undefined);
			}
			onsave(data.datasetId);
		} catch (err) {
			uploadError = err instanceof Error ? err.message : "Commit failed";
		} finally {
			uploading = false;
		}
	}

	$effect(() => {
		if (visibleModes.includes(mode)) return;
		const fallback = visibleModes.includes(initialMode) ? initialMode : visibleModes[0];
		if (fallback) mode = fallback;
	});

	async function handleCancelJob() {
		if (!synthesisJobId || uploading) return;
		uploading = true;
		uploadError = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets/synthesis-jobs/${synthesisJobId}`, {
				method: "DELETE",
			});
			if (!res.ok) throw new Error("Could not cancel generation");
			stopPolling();
			jobStatus = "cancelled";
		} catch (err) {
			uploadError = err instanceof Error ? err.message : "Could not cancel generation";
		} finally {
			uploading = false;
		}
	}
</script>

<div class={projectTabNarrowPageClass(embedded)}>
	<div class="mb-4 flex items-start gap-3">
		{#if replaces}
			<div class="min-w-0">
				<button type="button" class="link mb-3 text-sm" onclick={oncancel}>← Back to {replaces.name}</button>
				<h1 class="page-title">New version</h1>
				<p class="page-meta">
					{#if replaces.version > 0 && replaces.records > 0}
						Replaces {replaces.records === 1 ? "the record" : `all ${replaces.records} records`} in v{replaces.version}. Benchmarks keep the version they were set up with.
					{:else}
						Adds the first records to this dataset.
					{/if}
				</p>
			</div>
		{:else if showPageHeader}
			<button
				class="link text-sm"
				onclick={oncancel}
			>
				← Back
			</button>
			<h1 class="page-title">Create dataset</h1>
		{/if}
		<div class="ml-auto">
			<DatasetGuideButton guideId={guideId} />
		</div>
	</div>

	{#if visibleModes.length > 1 && !synthesisJobId}
		<div class="tab-list mb-4" role="tablist" aria-label="How to add cases">
			{#each visibleModes as tab (tab)}
				<button
					type="button"
					role="tab"
					aria-selected={mode === tab}
					class="tab"
					disabled={uploading}
					onclick={() => (mode = tab)}
				>
					{modeLabels[tab]}
				</button>
			{/each}
		</div>
	{/if}

	<div class="space-y-6">
		{#if synthesisJobId}
			{#if name}<h2 class="section-title">{name}</h2>{/if}
			{#if showingResumedJob && jobStatus === "idle" && !pollError}
				<p role="status" class="text-sm text-ink-subtle">Loading generation progress…</p>
			{/if}
		{:else}
			{#if !replaces}
				<GoldenDatasetHelp variant={mode === "import" && showPageHeader ? "full" : "compact"} />
			{/if}

			{#if !isNewVersion && mode === "import"}
				<div class="card p-5">
					<TaskTypePicker
						value={taskType}
						onchange={(value) => (taskType = value)}
						{hasImages}
						onimageschange={(value) => (hasImages = value)}
						hint="Sets the default metrics for benchmarks that use this dataset."
					/>
				</div>
			{/if}

			{#if !isNewVersion}
				<DatasetMetadataForm
					{name}
					{description}
					onNameChange={(v) => (name = v)}
					onDescriptionChange={(v) => (description = v)}
				/>
			{/if}

			{#if mode === "import"}
				<GoldenImportPanel
					samples={importSamples}
					onsampleschange={(s) => (importSamples = s)}
					onformatchange={(f) => (importFormat = f)}
					onauthoredchange={(value) => (authoredByHand = value)}
					expectedRequired={isNewVersion || expectedAnswerRequired(taskType)}
					allowProductionLogs={isNewVersion || taskType === "document_qa"}
					onproductionlogschange={(file) => (productionLogs = file)}
				/>
				{#if replaces}
					<details>
						<summary class="cursor-pointer text-sm text-ink-muted">File format, templates and samples</summary>
						<div class="mt-3"><GoldenDatasetHelp variant="full" /></div>
					</details>
				{/if}
				{#if !isNewVersion && taskTypeUsesCriteria(taskType)}
					<div class="card p-5">
						<CriteriaEditor
							{orgId}
							{projectId}
							{taskType}
							{criteria}
							onchange={(next) => (criteria = next)}
						/>
					</div>
				{/if}
				{#if !isNewVersion && taskType === "field_extraction"}
					<div class="card p-5">
						<FieldSchemaEditor
							fields={fieldSchema.length > 0 ? fieldSchema : suggestedFields}
							suggested={suggestedFields}
							onchange={(next) => (fieldSchema = next)}
						/>
					</div>
				{/if}
			{:else if mode === "documents"}
				<DocumentUploadPanel
					{orgId}
					{documents}
					ondocumentschange={(d) => (documents = d)}
				/>
				<SynthesisOptionsForm
					{maxGoldensPerContext}
					{includeExpectedOutput}
					{creditsEstimated}
					onmaxchange={(v) => (maxGoldensPerContext = v)}
					onincludechange={(v) => (includeExpectedOutput = v)}
					{documentQa}
					ondocumentqachange={(v) => (documentQa = v)}
				/>
			{:else}
				<ContextBuilderPanel {contexts} oncontextschange={(c) => (contexts = c)} />
				<SynthesisOptionsForm
					{maxGoldensPerContext}
					{includeExpectedOutput}
					{creditsEstimated}
					onmaxchange={(v) => (maxGoldensPerContext = v)}
					onincludechange={(v) => (includeExpectedOutput = v)}
				/>
			{/if}
		{/if}

		{#if pollError}
			<p role="alert" class="text-sm text-danger">Could not load generation progress.
				<button type="button" class="link" onclick={() => {
					if (synthesisJobId) startPolling(synthesisJobId);
				}}>Retry</button>
			</p>
		{/if}

		{#if synthesisModelLabel}
			<p class="text-sm text-ink-muted">{synthesisModelLabel}</p>
		{/if}

		{#if synthesisJobId && jobStatus !== "idle"}
			<SynthesisJobProgress
				status={jobStatus}
				progress={jobProgress}
				errorMessage={jobError}
				oncancel={jobStatus === "committed" ? undefined : handleCancelJob}
			/>
		{/if}

		{#if jobStatus === "queued" || jobStatus === "parsing" || jobStatus === "generating"}
			<p class="text-sm text-ink-muted">You can close this panel and resume from Dataset generation.</p>
		{/if}

		{#if jobStatus === "ready_for_review"}
			<SynthesisReviewTable samples={draftSamples} onsampleschange={(s) => (draftSamples = s)} />
		{/if}

		{#if contextPiiWarning}
			<div class="notice notice--warning p-3" role="status">
				<p>
					The pasted text holds personal data: {contextPiiWarning}. It was sent to the generation model. The generated cases are scanned again when you save them.
				</p>
			</div>
		{/if}

		{#if uploadError}
			<div class="notice notice--danger p-3">
				<p role="alert">{uploadError}</p>
			</div>
		{/if}

		<div class="flex flex-wrap items-center justify-end gap-3">
			{#if mode === "import" && !synthesisJobId && importBlocker}
				<p class="mr-auto text-sm text-ink-muted" role="status">{importBlocker}</p>
			{/if}
			<button class="btn btn--secondary" onclick={oncancel} disabled={uploading}>
				{synthesisJobId ? "Close" : "Cancel"}
			</button>
			{#if mode === "import" && !synthesisJobId}
				<button aria-busy={uploading} class="btn btn--primary" disabled={!canSubmitImport || uploading} onclick={handleImportSubmit}>
					{uploading ? "Saving…" : isNewVersion ? `Save as v${(replaces?.version ?? 0) + 1}` : "Save Dataset"}
				</button>
			{:else if jobStatus === "ready_for_review"}
				<button aria-busy={uploading} class="btn btn--primary" disabled={!canCommitSynthesis || uploading} onclick={handleCommitSynthesis}>
					{uploading ? "Saving…" : "Save Dataset"}
				</button>
			{:else if !showingResumedJob && (jobStatus === "failed" || jobStatus === "cancelled")}
				<button type="button" class="btn btn--primary" onclick={() => {
					synthesisJobId = null;
					jobStatus = "idle";
					synthesisModelLabel = null;
					if (mode === "documents") documents = [];
				}}>New generation</button>
			{:else if !synthesisJobId}
				<button aria-busy={uploading}
					class="btn btn--primary"
					disabled={!canStartSynthesis || uploading}
					onclick={handleStartSynthesis}
				>
					{uploading ? "Starting…" : "Generate Goldens"}
				</button>
			{/if}
		</div>
	</div>
</div>
