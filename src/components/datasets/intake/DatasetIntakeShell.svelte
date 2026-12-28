<script lang="ts">
	import { onDestroy } from "svelte";
	import CreditAction from "../../shared/CreditAction.svelte";
	import { refreshCreditBalance, watchCreditBalance } from "../../../lib/features/billing/workflows/accounts/credit-balance-events";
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
	import { estimateSynthesisCredits } from "../../../lib/features/billing/workflows/accounts/credit-costs";
	import { nameFromFile, passagesOf } from "./intake-text";
	import ContextBuilderPanel from "./ContextBuilderPanel.svelte";
	import SynthesisOptionsForm from "./SynthesisOptionsForm.svelte";
	import SynthesisJobProgress from "./SynthesisJobProgress.svelte";
	import SynthesisReview from "./SynthesisReview.svelte";
	import type { ReviewState } from "./synthesis-review";
	import ConfirmDialog from "../../ui/ConfirmDialog.svelte";
	import HelpButton from "../../shared/HelpButton.svelte";
	import type { HelpTopicId } from "../../../lib/help/topics";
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
		onsave: (datasetId?: string) => void;
		oncancel: () => void;
		/** Closes the form at once, when there is nothing left to lose. Defaults to `oncancel`. */
		ondone?: () => void;
		/** True while closing would lose work: typed records, uploaded documents, edits that couldn't be kept. */
		unsaved?: boolean;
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
		onsave,
		oncancel,
		ondone,
		unsaved = $bindable(false),
	}: Props = $props();

	const isNewVersion = $derived(!!datasetId);
	const synthesisEnabled = $derived(!isNewVersion);

	// Remounted by the caller when the starting mode changes.
	// svelte-ignore state_referenced_locally
	let mode = $state<IntakeMode>(initialMode);

	const modeLabels: Record<IntakeMode, string> = {
		import: "From a file",
		documents: "From documents",
		contexts: "From pasted text",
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
	// Metadata
	let name = $state("");
	/** The name taken from a file, replaced by the next file until the person types their own. */
	let suggestedName = $state("");
	let description = $state("");

	// Import mode
	let importSamples = $state<Sample[]>([]);
	const suggestedFields = $derived(
		taskType === "field_extraction" ? suggestFieldSchema(importSamples) : [],
	);
	let productionLogs = $state<ProductionLogFile | null>(null);
	/** Cases typed in the panel, not read from a file. Only these are checked case by case here. */
	let authoredByHand = $state(false);

	// Synthesis mode
	let documents = $state<Array<{ documentId: string; originalName: string; sizeBytes: number }>>([]);
	let uploadingDocuments = $state(false);
	let texts = $state<string[]>([""]);
	let maxGoldensPerContext = $state(2);
	let includeExpectedOutput = $state(true);
	let documentQa = $state({ contextChunks: 6, unanswerableShare: 0.15, multiHopShare: 0.2 });
	let synthesisJobId = $state<string | null>(null);
	let jobStatus = $state("idle");
	let jobProgress = $state(0);
	let jobError = $state<string | undefined>();
	let draftSamples = $state.raw<Sample[]>([]);
	let review = $state.raw<ReviewState | null>(null);
	let reviewUnsaved = $state(false);
	let askDiscard = $state(false);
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

	const contexts = $derived(texts.map(passagesOf).filter((passages) => passages.length > 0));
	const creditsEstimated = $derived(
		estimateSynthesisCredits({
			contextCount: mode === "contexts" ? contexts.length : documents.length,
			documentCount: mode === "documents" ? documents.length : 0,
			maxGoldensPerContext,
		}),
	);
	/** What generating may spend now; null until loaded or when it can't be read. */
	let allowance = $state<{ balance: number; left: number; available: number } | null>(null);
	const cannotAfford = $derived(allowance !== null && creditsEstimated > allowance.available);

	async function loadAllowance() {
		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets/generation-credits?projectId=${projectId}`);
			if (res.ok) allowance = (await res.json()) as { balance: number; left: number; available: number };
		} catch {
			// Starting a generation still refuses with a clear message.
		}
	}

	// Generating is offered only in forms that open on it. The organization's limits apply on top of
	// the balance, so the allowance is read again whenever the balance changes.
	$effect(() => {
		if (initialMode === "import") return;
		void loadAllowance();
		return watchCreditBalance(orgId, ({ available }) => {
			if (available !== allowance?.left) void loadAllowance();
		}, projectId);
	});

	function suggestName(fileName: string) {
		if (name.trim() && name !== suggestedName) return;
		suggestedName = nameFromFile(fileName);
		name = suggestedName;
	}

	const hasRecords = $derived(importSamples.length > 0);

	/** Why Save is off, in words for the person, or null when it can save. */
	const importBlocker = $derived.by((): string | null => {
		if (!hasRecords) return "Choose a file or write a record.";
		if (!isNewVersion && !taskType) return "Choose what you are testing.";
		if (!isNewVersion && !name.trim()) return "Name the dataset.";
		return authoredByHand ? authoredDatasetBlocker({ name, taskType, samples: importSamples, isNewVersion }) : null;
	});
	const canSubmitImport = $derived(!importBlocker && !uploading);

	/** Why Generate is off. Credits have their own line beside the cost. */
	const generateBlocker = $derived.by((): string | null => {
		if (mode === "documents" && uploadingDocuments) return "Wait for the upload to finish.";
		if (mode === "documents" && documents.length === 0) return "Choose a document.";
		if (mode === "contexts" && contexts.length === 0) return "Paste some text.";
		if (!name.trim()) return "Name the dataset.";
		return null;
	});
	const canStartSynthesis = $derived(!uploading && !generateBlocker && !cannotAfford && !synthesisJobId);

	const typedName = $derived(name.trim() !== "" && name !== suggestedName);
	$effect(() => {
		if (synthesisJobId) {
			// A running or finished generation is kept and can be opened again; edits are kept as they are made.
			unsaved = reviewUnsaved;
			return;
		}
		unsaved =
			typedName ||
			description.trim() !== "" ||
			authoredByHand ||
			criteria.length > 0 ||
			fieldSchema.length > 0 ||
			documents.length > 0 ||
			uploadingDocuments ||
			contexts.length > 0;
	});

	const helpTopic = $derived.by((): HelpTopicId => {
		if (isNewVersion) return "dataset-new-version";
		if (jobStatus === "ready_for_review") return "dataset-check-questions";
		if (mode === "documents") return "dataset-documents";
		if (mode === "contexts") return "dataset-contexts";
		return "dataset-import";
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
				review?: ReviewState | null;
				modelLabel?: string;
			};
			if (request.signal.aborted) return;
			pollError = false;
			name = data.datasetName ?? name;
			draftSamples = data.draftSamples ?? [];
			review = data.review ?? null;
			jobStatus = data.status;
			jobProgress = data.progress ?? 0;
			jobError = data.errorMessage;
			synthesisModelLabel = data.modelLabel ?? synthesisModelLabel;
			if (["ready_for_review", "failed", "cancelled", "committed"].includes(data.status)) {
				void refreshCreditBalance();
				return;
			}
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
			// The panel read the file with the server's own parser, so cases go as typed rows.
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
			if (!res.ok) throw new Error(created.error ?? "Could not save the dataset");
			onsave(created._id);
		} catch (err) {
			uploadError = err instanceof Error ? err.message : "Could not save the dataset";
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
				body.contexts = contexts;
			} else {
				body.documentIds = documents.map((d) => d.documentId);
			}
			const res = await fetch(`/api/orgs/${orgId}/datasets/synthesis-jobs`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});
			const data = (await res.json()) as { jobId?: string; error?: string; piiWarning?: string };
			if (!res.ok) throw new Error(data.error ?? "Could not start generating");
			contextPiiWarning = data.piiWarning ?? null;
			if (!data.jobId) throw new Error("The server did not return a generation job ID");
			synthesisJobId = data.jobId;
			jobStatus = "queued";
			jobProgress = 0;
			startPolling(data.jobId);
		} catch (err) {
			uploadError = err instanceof Error ? err.message : "Could not start generating";
		} finally {
			uploading = false;
		}
	}

	/** Back to the form after a generation that failed or was cancelled, with everything still there. */
	function editGeneration() {
		synthesisJobId = null;
		jobStatus = "idle";
		jobError = undefined;
		synthesisModelLabel = null;
		draftSamples = [];
		review = null;
		void loadAllowance();
	}

	/** The questions changed somewhere else: shows them as they are now. */
	function reloadReview() {
		if (!synthesisJobId) return;
		reviewUnsaved = false;
		jobStatus = "idle";
		startPolling(synthesisJobId);
	}

	/** A failed generation again, from the same documents or text. */
	async function handleRetry() {
		if (!synthesisJobId || uploading) return;
		uploading = true;
		uploadError = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets/synthesis-jobs/${synthesisJobId}/retry`, { method: "POST" });
			const data = (await res.json()) as { jobId?: string; error?: string };
			if (!res.ok || !data.jobId) throw new Error(data.error ?? "Could not start again");
			synthesisJobId = data.jobId;
			jobStatus = "queued";
			jobProgress = 0;
			jobError = undefined;
			startPolling(data.jobId);
		} catch (err) {
			uploadError = err instanceof Error ? err.message : "Could not start again";
		} finally {
			uploading = false;
		}
	}

	$effect(() => {
		if (visibleModes.includes(mode)) return;
		const fallback = visibleModes.includes(initialMode) ? initialMode : visibleModes[0];
		if (fallback) mode = fallback;
	});

	const done = () => (ondone ?? oncancel)();

	async function handleCancelJob() {
		if (!synthesisJobId || uploading) return;
		const discarding = jobStatus === "failed";
		uploading = true;
		uploadError = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets/synthesis-jobs/${synthesisJobId}`, {
				method: "DELETE",
			});
			if (!res.ok) throw new Error(discarding ? "Could not discard this generation" : "Could not cancel generation");
			stopPolling();
			if (discarding) done();
			else jobStatus = "cancelled";
		} catch (err) {
			uploadError = err instanceof Error ? err.message : "Could not cancel generation";
		} finally {
			uploading = false;
			askDiscard = false;
		}
	}
</script>

{#snippet formatRule()}
	<p class="text-sm text-ink-muted">
		Each row needs <code>input</code> and <code>expectedOutput</code>. Start from a
		<a class="link" href="/samples/golden-datasets/golden-dataset-template.csv" download="golden-dataset-template.csv">CSV</a> or
		<a class="link" href="/samples/golden-datasets/golden-dataset-template.json" download="golden-dataset-template.json">JSON</a> template.
	</p>
{/snippet}

<div class="{projectTabNarrowPageClass(embedded)} text-ink">
	{#if replaces}
		<div class="mb-4 flex items-start justify-between gap-3">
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
			<HelpButton topic={helpTopic} label="Help with adding records" />
		</div>
		<div class="mb-4">{@render formatRule()}</div>
	{:else if !synthesisJobId}
		<div class="mb-4 flex items-center justify-between gap-3">
			{#if visibleModes.length > 1}
				<div class="tab-list min-w-0 flex-1" role="tablist" aria-label="What to write questions from">
					{#each visibleModes as tab (tab)}
						<button type="button" role="tab" aria-selected={mode === tab} class="tab" disabled={uploading || uploadingDocuments} onclick={() => (mode = tab)}>
							{modeLabels[tab]}
						</button>
					{/each}
				</div>
			{:else}
				{@render formatRule()}
			{/if}
			<HelpButton topic={helpTopic} label="Help with adding records" />
		</div>
	{/if}

	<div class="space-y-6">
		{#if synthesisJobId}
			{#if name && jobStatus !== "ready_for_review"}<h3 class="section-title">{name}</h3>{/if}
			{#if showingResumedJob && jobStatus === "idle" && !pollError}
				<p role="status" class="text-sm text-ink-subtle">Loading generation progress…</p>
			{/if}
		{:else if mode === "import"}
			<GoldenImportPanel
				samples={importSamples}
				onsampleschange={(s) => (importSamples = s)}
				onauthoredchange={(value) => (authoredByHand = value)}
				expectedRequired={isNewVersion || expectedAnswerRequired(taskType)}
				allowProductionLogs={isNewVersion || taskType === "document_qa"}
				onfile={suggestName}
				onproductionlogschange={(file) => {
					productionLogs = file;
					if (file && !isNewVersion) taskType ??= "document_qa";
				}}
			/>
			{#if hasRecords && !isNewVersion}
				<TaskTypePicker
					value={taskType}
					onchange={(value) => (taskType = value)}
					{hasImages}
					onimageschange={(value) => (hasImages = value)}
					hint="Benchmarks use this to pick the right scores."
				/>
				{#if taskTypeUsesCriteria(taskType)}
					<CriteriaEditor {orgId} {projectId} {taskType} {criteria} onchange={(next) => (criteria = next)} />
				{/if}
				{#if taskType === "field_extraction"}
					<FieldSchemaEditor
						fields={fieldSchema.length > 0 ? fieldSchema : suggestedFields}
						suggested={suggestedFields}
						onchange={(next) => (fieldSchema = next)}
					/>
				{/if}
				{@render details()}
			{/if}
		{:else}
			{#if mode === "documents"}
				<DocumentUploadPanel
					{orgId}
					{documents}
					bind:busy={uploadingDocuments}
					ondocumentschange={(next) => {
						if (next.length > documents.length) suggestName(next[0]!.originalName);
						documents = next;
					}}
				/>
			{:else}
				<ContextBuilderPanel {texts} ontextschange={(next) => (texts = next)} />
			{/if}
			{@render details()}
			<SynthesisOptionsForm
				{maxGoldensPerContext}
				{includeExpectedOutput}
				onmaxchange={(v) => (maxGoldensPerContext = v)}
				onincludechange={(v) => (includeExpectedOutput = v)}
				documentQa={mode === "documents" ? documentQa : undefined}
				ondocumentqachange={(v) => (documentQa = v)}
			/>
			{#if creditsEstimated > 0}
				{#if cannotAfford}
					<p class="notice notice--warning" role="status">
						This needs up to {creditsEstimated.toLocaleString()} credits and you can spend {allowance?.available.toLocaleString()} right now. Use fewer {mode === "documents" ? "documents" : "topics"} or questions. <CreditAction {orgId} {projectId} needed={creditsEstimated} newTab />
					</p>
				{:else}
					<p class="text-sm text-ink-muted">
						Up to {creditsEstimated.toLocaleString()} credits, charged when you save{allowance ? ` · ${allowance.left.toLocaleString()} left` : ""}
					</p>
				{/if}
			{/if}
		{/if}

		{#if pollError}
			<p role="alert" class="text-sm text-danger">Could not load generation progress.
				<button type="button" class="link" onclick={() => {
					if (synthesisJobId) startPolling(synthesisJobId);
				}}>Retry</button>
			</p>
		{/if}

		{#if synthesisJobId && jobStatus !== "idle" && jobStatus !== "ready_for_review"}
			<SynthesisJobProgress
				status={jobStatus}
				progress={jobProgress}
				errorMessage={jobError}
				oncancel={jobStatus === "committed" ? undefined : handleCancelJob}
			/>
		{/if}

		{#if synthesisModelLabel && jobStatus !== "ready_for_review"}
			<p class="text-sm text-ink-muted">Model: {synthesisModelLabel}</p>
		{/if}

		{#if jobStatus === "queued" || jobStatus === "parsing" || jobStatus === "generating"}
			<p class="text-sm text-ink-muted">You can close this and come back: it stays at the top of the Datasets page.</p>
		{/if}

		{#if contextPiiWarning}
			<p class="notice notice--warning" role="status">
				The pasted text holds personal data: {contextPiiWarning}. It was sent to the generation model. The questions are scanned again when you save them.
			</p>
		{/if}
	</div>

	{#if synthesisJobId && jobStatus === "ready_for_review" && review}
		<SynthesisReview
			jobUrl="/api/orgs/{orgId}/datasets/synthesis-jobs/{synthesisJobId}"
			drafts={draftSamples}
			{review}
			datasetName={name}
			modelLabel={synthesisModelLabel}
			balance={allowance?.left ?? null}
			bind:unsaved={reviewUnsaved}
			{onsave}
			onclose={oncancel}
			ondiscarded={done}
			onreload={reloadReview}
		/>
	{:else}
	<div class="{embedded && !replaces ? 'drawer-footer' : 'mt-6 space-y-3'}">
		{#if uploadError}
			<div class="notice notice--danger"><p role="alert">{uploadError}</p></div>
		{/if}
		<div class="flex flex-wrap items-center justify-end gap-3">
			{#if !synthesisJobId}
				{@const blocker = mode === "import" ? importBlocker : generateBlocker}
				{#if blocker}<p class="mr-auto text-sm text-ink-muted" role="status">{blocker}</p>{/if}
			{/if}
			{#if synthesisJobId && jobStatus === "failed"}
				<button type="button" class="btn btn--ghost mr-auto" disabled={uploading} onclick={() => (askDiscard = true)}>Discard</button>
			{/if}
			<button type="button" class="btn btn--secondary" onclick={oncancel} disabled={uploading}>
				{synthesisJobId ? "Close" : "Cancel"}
			</button>
			{#if mode === "import" && !synthesisJobId}
				<button type="button" aria-busy={uploading} class="btn btn--primary" disabled={!canSubmitImport} onclick={handleImportSubmit}>
					{uploading ? "Saving…" : isNewVersion ? `Save as v${(replaces?.version ?? 0) + 1}` : "Save dataset"}
				</button>
			{:else if showingResumedJob && jobStatus === "failed"}
				<button type="button" class="btn btn--primary" aria-busy={uploading} disabled={uploading} onclick={handleRetry}>Try again</button>
			{:else if !showingResumedJob && (jobStatus === "failed" || jobStatus === "cancelled")}
				<button type="button" class="btn btn--primary" onclick={editGeneration}>Change and try again</button>
			{:else if !synthesisJobId}
				<button type="button" aria-busy={uploading} class="btn btn--primary" disabled={!canStartSynthesis} onclick={handleStartSynthesis}>
					{uploading ? "Starting…" : "Generate questions"}
				</button>
			{/if}
		</div>
	</div>
	{/if}
</div>

<ConfirmDialog bind:open={askDiscard} title="Discard this generation?" confirmLabel="Discard" tone="danger" busy={uploading} onconfirm={handleCancelJob}>
	It failed before any questions were ready, so nothing was charged.
</ConfirmDialog>

{#snippet details()}
	<DatasetMetadataForm {name} {description} onNameChange={(v) => (name = v)} onDescriptionChange={(v) => (description = v)} />
{/snippet}
