<script lang="ts">
	import type { Snippet } from "svelte";
	import DatasetRecordSlideOver from "./DatasetRecordSlideOver.svelte";
	import type { DatasetField, DatasetTaskType } from "../../lib/dataset-task-types";
	import { formatRunModel } from "../../lib/modules/platform-models/run-model";
	import type {
		ExpectedAssertion,
		JsonValue,
	} from "../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";
	import {
		expectedPreviewText,
		jsonPreviewText,
	} from "../../lib/features/golden-datasets/workflows/datasets/sample-catalog/preview-text";

	type SynthesisMetadata = {
		inferenceId?: string;
		displayName?: string;
		runner?: "mock" | "live";
	};

	interface Sample {
		input: JsonValue | string;
		expected?: ExpectedAssertion;
		expectedOutput?: string;
		evaluationCriteria?: string[];
		tags?: string[];
		synthesisMetadata?: SynthesisMetadata;
		metadata?: { synthesis?: SynthesisMetadata };
		reviewed?: boolean;
	}

	let { orgId, dataset, selectedVersion, pageSize = 50, controls, onmetadata }: {
		orgId: string;
		dataset: { _id: string; name: string; taskType?: DatasetTaskType; fieldSchema?: DatasetField[] };
		selectedVersion: number;
		pageSize?: number;
		controls?: Snippet;
		/** The version's metadata, each time a page loads. */
		onmetadata?: (metadata: { unreviewedCases?: number }) => void;
	} = $props();

	let request: AbortController | undefined;
	let previousVersion: number | undefined;
	let samples = $state<Sample[]>([]);
	let totalSamples = $state(0);
	let samplesLoading = $state(false);
	let samplesError = $state<string | null>(null);

	let page = $state(0);
	const limit = $derived(pageSize);
	let totalPages = $derived(Math.max(1, Math.ceil(totalSamples / limit)));

	let recordOpen = $state(false);
	let recordTitle = $state("Record");
	let record = $state<Record<string, unknown> | null>(null);

	function openRecord(sample: Sample, index: number) {
		record = sample as unknown as Record<string, unknown>;
		recordTitle = `Record ${page * limit + index + 1}`;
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

	async function fetchSamples() {
		if (previousVersion !== selectedVersion) {
			previousVersion = selectedVersion;
			page = 0;
			recordOpen = false;
		}
		request?.abort();
		const controller = new AbortController();
		request = controller;
		samplesLoading = true;
		samplesError = null;
		try {
			const skip = page * limit;
			const res = await fetch(
				`/api/orgs/${orgId}/datasets/${dataset._id}/versions?version=${selectedVersion}&skip=${skip}&limit=${limit}`,
				{ signal: controller.signal },
			);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as { samples: Sample[]; total: number; metadata?: { unreviewedCases?: number } };
			if (controller.signal.aborted) return;
			samples = data.samples;
			totalSamples = data.total;
			onmetadata?.(data.metadata ?? {});
		} catch (err) {
			if (controller.signal.aborted) return;
			samplesError = err instanceof Error ? err.message : "Failed to load records";
		} finally {
			if (!controller.signal.aborted) samplesLoading = false;
		}
	}

	function prevPage() {
		if (page > 0) page--;
	}

	function nextPage() {
		if (page < totalPages - 1) page++;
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
		void fetchSamples();
		return () => request?.abort();
	});
</script>

<div class="card min-w-0 p-5">
	<div class="mb-4 flex flex-wrap items-center justify-between gap-3">
		<h2 class="text-sm font-semibold text-slate-900 dark:text-white">
			Records
			{#if !samplesLoading && !samplesError && totalSamples > 0}
				<span class="font-normal text-slate-500 dark:text-slate-400">
					({page * limit + 1}–{Math.min((page + 1) * limit, totalSamples)} of {totalSamples})
				</span>
			{/if}
		</h2>
		{@render controls?.()}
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
		<p class="text-sm text-slate-500 dark:text-slate-400 text-center py-6">No records in this version.</p>
	{:else}
		{@const synthesized = samples.find((sample) => sample.metadata?.synthesis || sample.synthesisMetadata)}
		{@const synthesis = synthesized?.metadata?.synthesis ?? synthesized?.synthesisMetadata}
		{#if synthesis}
			<p class="mb-3 text-sm text-slate-600 dark:text-slate-300">
				{synthesis.inferenceId || synthesis.displayName || synthesis.runner
					? formatRunModel({
							requestedInferenceId: synthesis.inferenceId ?? null,
							displayName: synthesis.displayName ?? null,
							providerSlug: null,
							runner: synthesis.runner ?? "live",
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
							aria-label="View full record {page * limit + i + 1}"
							onclick={() => openRecord(sample, i)}
							onkeydown={(event) => onRecordKey(event, sample, i)}
						>
							<td class="py-2 px-3 text-slate-400 text-xs">
								{page * limit + i + 1}
								{#if sample.reviewed === false}
									<span class="mt-1 block whitespace-nowrap rounded-full bg-amber-100 px-1.5 text-[11px] text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">To review</span>
								{/if}
							</td>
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
		taskType={dataset.taskType}
		fieldSchema={dataset.fieldSchema}
		{orgId}
		onclose={closeRecord}
/>
