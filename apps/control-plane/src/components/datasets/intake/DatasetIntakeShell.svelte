<script lang="ts">
	import { onDestroy } from "svelte";
	import GoldenDatasetHelp from "../GoldenDatasetHelp.svelte";
	import { workspaceTabNarrowPageClass } from "../../../lib/find/workspace-tab-layout";
	import DatasetMetadataForm from "./DatasetMetadataForm.svelte";
	import TaskTypePicker from "../TaskTypePicker.svelte";
	import FieldSchemaEditor from "../FieldSchemaEditor.svelte";
	import {
		normalizeFieldSchema,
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
	import type { DatasetScope, IntakeMode, Sample, Team } from "./types";

	interface Props {
		orgId: string;
		initialSample?: Sample;
		teams: Team[];
		datasetId?: string;
		defaultTeamId?: string;
		defaultScope?: DatasetScope;
		presetId?: string;
		benchmarkId?: string;
		resumeSynthesisJobId?: string;
		allowOrgScope?: boolean;
		allowBenchmarkScope?: boolean;
		embedded?: boolean;
		initialMode?: IntakeMode;
		enabledModes?: IntakeMode[];
		showPageHeader?: boolean;
		onsave: (datasetId?: string) => void;
		oncancel: () => void;
	}

	let {
		orgId,
		initialSample,
		teams,
		datasetId,
		defaultTeamId = "",
		defaultScope = "team",
		presetId,
		benchmarkId,
		resumeSynthesisJobId,
		allowOrgScope = false,
		allowBenchmarkScope = false,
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
	const suggestedFields = $derived(
		taskType === "field_extraction" ? suggestFieldSchema(importSamples) : [],
	);
	// Metadata
	let name = $state("");
	let description = $state("");
	let scope = $state<DatasetScope>(
		allowBenchmarkScope && benchmarkId
			? "benchmark"
			: defaultScope === "org" && allowOrgScope
				? "org"
				: defaultScope,
	);
	let selectedTeamId = $state(defaultTeamId || teams[0]?._id || "");

	// Import mode
	// svelte-ignore state_referenced_locally (The drawer mounts with a fresh starter case.)
	let importSamples = $state<Sample[]>(initialSample ? [initialSample] : []);
	// svelte-ignore state_referenced_locally (The starter case uses the typed JSON format.)
	let importFormat = $state<"json" | "csv" | "jsonl" | null>(initialSample ? "json" : null);
	let productionLogs = $state<ProductionLogFile | null>(null);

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

	const canSubmitImport = $derived(
		((importSamples.length > 0 && importFormat !== null) || productionLogs !== null) &&
			(!initialSample || importSamples.every(({ expected }) => !("value" in expected) ||
				(expected.value != null && (typeof expected.value !== "string" || expected.value.trim().length > 0)))) &&
			!uploading &&
			(isNewVersion ||
				(taskType !== null &&
				name.trim().length > 0 &&
					(scope === "org" ||
						(scope === "team" && selectedTeamId.length > 0) ||
						(scope === "benchmark" && !!benchmarkId && selectedTeamId.length > 0)))),
	);

	const canStartSynthesis = $derived(
		!uploading &&
			name.trim().length > 0 &&
			(scope === "org" ||
				(scope === "team" && selectedTeamId.length > 0) ||
				(scope === "benchmark" && !!benchmarkId && selectedTeamId.length > 0)) &&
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
			if (!isNewVersion) {
				payload.name = name.trim();
				payload.scope = scope;
				if (scope !== "org") payload.teamId = selectedTeamId;
				if (scope === "benchmark" && benchmarkId) {
					payload.benchmarkId = benchmarkId;
					if (presetId) payload.presetId = presetId;
				}
				if (description.trim()) payload.description = description.trim();
				if (taskType) payload.taskType = taskType;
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
				scope,
				mode: mode === "documents" ? "from_documents" : "from_contexts",
				options: {
					maxGoldensPerContext,
					includeExpectedOutput,
					...(mode === "documents" ? documentQa : {}),
				},
			};
			if (description.trim()) body.description = description.trim();
			if (scope !== "org") body.teamId = selectedTeamId;
			if (benchmarkId) body.benchmarkId = benchmarkId;
			if (scope === "benchmark" && presetId) body.presetId = presetId;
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

<div class={workspaceTabNarrowPageClass(embedded)}>
	<div class="flex items-center gap-3 mb-6">
		{#if showPageHeader}
			<button
				class="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700"
				onclick={oncancel}
			>
				← Back
			</button>
			<h1 class="text-xl font-bold text-slate-900 dark:text-white">
				{isNewVersion ? "Upload New Version" : "Create Golden Dataset"}
			</h1>
		{/if}
		<div class="ml-auto">
			<DatasetGuideButton guideId={guideId} />
		</div>
	</div>

	{#if visibleModes.length > 1 && !synthesisJobId}
		<div class="flex gap-1 mb-4 border-b border-slate-200 dark:border-gray-700" role="tablist">
			{#each visibleModes as tab (tab)}
				<button
					type="button"
					role="tab"
					aria-selected={mode === tab}
					class="px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors {mode === tab
						? 'border-blue-500 text-blue-600'
						: 'border-transparent text-slate-500 hover:text-slate-700'}"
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
			{#if name}<h2 class="text-base font-semibold text-slate-900 dark:text-white">{name}</h2>{/if}
			{#if showingResumedJob && jobStatus === "idle" && !pollError}
				<p role="status" class="text-sm text-slate-500">Loading generation progress…</p>
			{/if}
		{:else}
			<GoldenDatasetHelp variant={mode === "import" && showPageHeader ? "full" : "compact"} />

			{#if !isNewVersion && mode === "import"}
				<div class="card p-5">
					<TaskTypePicker
						value={taskType}
						onchange={(value) => (taskType = value)}
						hint="Sets the default metrics for benchmarks that use this dataset."
					/>
				</div>
			{/if}

			{#if !isNewVersion}
				<DatasetMetadataForm
					{name}
					{description}
					{scope}
					{selectedTeamId}
					{teams}
					{allowOrgScope}
					{allowBenchmarkScope}
					{benchmarkId}
					onNameChange={(v) => (name = v)}
					onDescriptionChange={(v) => (description = v)}
					onScopeChange={(v) => (scope = v)}
					onTeamChange={(v) => (selectedTeamId = v)}
				/>
			{/if}

			{#if mode === "import"}
				<GoldenImportPanel
					samples={importSamples}
					onsampleschange={(s) => (importSamples = s)}
					onformatchange={(f) => (importFormat = f)}
					allowProductionLogs={isNewVersion || taskType === "document_qa"}
					onproductionlogschange={(file) => (productionLogs = file)}
				/>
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
					teamId={selectedTeamId}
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
			<p role="alert" class="text-sm text-red-600">Could not load generation progress.
				<button type="button" class="text-primary underline" onclick={() => {
					if (synthesisJobId) startPolling(synthesisJobId);
				}}>Retry</button>
			</p>
		{/if}

		{#if synthesisModelLabel}
			<p class="text-sm text-slate-600 dark:text-slate-300">{synthesisModelLabel}</p>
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
			<p class="text-sm text-slate-600 dark:text-slate-300">You can close this panel and resume from Dataset generation.</p>
		{/if}

		{#if jobStatus === "ready_for_review"}
			<SynthesisReviewTable samples={draftSamples} onsampleschange={(s) => (draftSamples = s)} />
		{/if}

		{#if contextPiiWarning}
			<div class="rounded-md border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/40" role="status">
				<p class="text-sm text-amber-900 dark:text-amber-100">
					The pasted text holds personal data: {contextPiiWarning}. It was sent to the generation model. The generated cases are scanned again when you save them.
				</p>
			</div>
		{/if}

		{#if uploadError}
			<div class="rounded-md bg-red-50 border border-red-200 p-3">
				<p class="text-sm text-red-800">{uploadError}</p>
			</div>
		{/if}

		<div class="flex justify-end gap-3">
			<button class="btn btn--secondary" onclick={oncancel} disabled={uploading}>
				{synthesisJobId ? "Close" : "Cancel"}
			</button>
			{#if mode === "import" && !synthesisJobId}
				<button class="btn btn--primary" disabled={!canSubmitImport || uploading} onclick={handleImportSubmit}>
					{uploading ? "Saving…" : isNewVersion ? "Upload Version" : "Save Dataset"}
				</button>
			{:else if jobStatus === "ready_for_review"}
				<button class="btn btn--primary" disabled={!canCommitSynthesis || uploading} onclick={handleCommitSynthesis}>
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
				<button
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
