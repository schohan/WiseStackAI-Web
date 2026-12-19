<script lang="ts">
	import type { Snippet } from "svelte";
	import DatasetRecordSlideOver from "./DatasetRecordSlideOver.svelte";
	import { couldNotBeRead } from "./image-batch";
	import { expectedText, inputText, isDrafted } from "./record-text";
	import { SEARCH_THRESHOLD } from "../../lib/find/project-tab-views";
	import type { DatasetField, DatasetTaskType } from "../../lib/dataset-task-types";
	import { formatRunModel } from "../../lib/modules/platform-models/run-model";
	import type {
		ExpectedAssertion,
		JsonValue,
	} from "../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";

	type SynthesisMetadata = {
		inferenceId?: string;
		displayName?: string;
		runner?: "mock" | "live";
	};

	interface Sample {
		id: string;
		input: JsonValue | string;
		expected?: ExpectedAssertion;
		expectedOutput?: string;
		evaluationCriteria?: string[];
		tags?: string[];
		synthesisMetadata?: SynthesisMetadata;
		metadata?: { synthesis?: SynthesisMetadata };
		reviewed?: boolean;
	}

	let { orgId, dataset, selectedVersion, noun = "record", pageSize = 50, query = $bindable(""), controls, onmetadata, onreview }: {
		orgId: string;
		dataset: { _id: string; name: string; taskType?: DatasetTaskType; fieldSchema?: DatasetField[] };
		selectedVersion: number;
		/** What the page calls them. */
		noun?: "record" | "case";
		pageSize?: number;
		/** What the records are searched for. Bind it to search from outside, e.g. for one case id. */
		query?: string;
		controls?: Snippet;
		/** The version's metadata, each time a page loads. */
		onmetadata?: (metadata: { unreviewedCases?: number }) => void;
		/** Opens a record on the review screen, where its answer can be changed. */
		onreview?: (caseId: string) => void;
	} = $props();

	const searchId = $props.id();
	const title = $derived(noun === "case" ? "Case" : "Record");
	let request: AbortController | undefined;
	let samples = $state<Sample[]>([]);
	let numbers = $state<number[]>([]);
	/** Records that match the search; all of the version's when there is none. */
	let total = $state(0);
	let versionTotal = $state(0);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let reload = $state(0);

	let page = $state(0);
	const pages = $derived(Math.max(1, Math.ceil(total / pageSize)));
	const searching = $derived(query.trim() !== "");
	const showSearch = $derived(versionTotal > SEARCH_THRESHOLD || searching);

	let openSample = $state<{ sample: Sample; number: number } | null>(null);
	/** Place of the open record among the matches, from 0. */
	let openIndex = $state(0);
	let recordOpen = $state(false);

	function openRecord(index: number) {
		const onPage = index - page * pageSize;
		openIndex = index;
		recordOpen = true;
		if (loading || onPage < 0 || onPage >= samples.length) {
			// The next or previous page opens its record once it has loaded.
			page = Math.floor(index / pageSize);
			loading = true;
			return;
		}
		openSample = { sample: samples[onPage], number: numbers[onPage] ?? index + 1 };
	}

	async function load(version: number, search: string, at: number, signal: AbortSignal) {
		loading = true;
		error = null;
		try {
			const params = new URLSearchParams({ version: String(version), skip: String(at * pageSize), limit: String(pageSize) });
			if (search) params.set("q", search);
			const res = await fetch(`/api/orgs/${orgId}/datasets/${dataset._id}/versions?${params}`, { signal });
			const data = (await res.json().catch(() => ({}))) as {
				samples?: Sample[];
				numbers?: number[];
				total?: number;
				metadata?: { unreviewedCases?: number };
				error?: string;
			};
			if (!res.ok || !data.samples) throw new Error(data.error ?? "Couldn't load the records.");
			if (signal.aborted) return;
			samples = data.samples;
			numbers = data.numbers ?? [];
			total = data.total ?? 0;
			if (!search) versionTotal = total;
			onmetadata?.(data.metadata ?? {});
			const onPage = openIndex - at * pageSize;
			if (recordOpen && samples[onPage]) openSample = { sample: samples[onPage], number: numbers[onPage] ?? openIndex + 1 };
		} catch (err) {
			if (!signal.aborted) error = err instanceof Error ? err.message : "Couldn't load the records.";
		} finally {
			if (!signal.aborted) loading = false;
		}
	}

	let shown = "";
	$effect(() => {
		void reload;
		const version = selectedVersion;
		const search = query.trim();
		const key = `${version}:${search}`;
		if (shown !== "" && shown !== key) {
			page = 0;
			recordOpen = false;
		}
		const typed = shown !== "" && shown !== key && search !== "";
		shown = key;
		const at = page;
		const controller = new AbortController();
		request = controller;
		// Typing waits a moment, so each letter doesn't send a request.
		const timer = setTimeout(() => void load(version, search, at, controller.signal), typed ? 250 : 0);
		return () => {
			clearTimeout(timer);
			request?.abort();
		};
	});

	function tags(sample: Sample): string {
		return (sample.evaluationCriteria?.length ? sample.evaluationCriteria : (sample.tags ?? [])).join(", ");
	}

	function answer(sample: Sample): string {
		return sample.expectedOutput || expectedText(sample.expected);
	}
</script>

<section class="card min-w-0 p-4 sm:p-5" aria-labelledby="{searchId}-title">
	<div class="mb-4 flex flex-wrap items-center gap-3">
		<h2 id="{searchId}-title" class="section-title mr-auto">
			{title}s
			{#if total > 0 && !error}
				<span class="text-sm font-normal text-ink-subtle">
					{page * pageSize + 1}–{Math.min((page + 1) * pageSize, total)} of {total}{searching ? " that match" : ""}
				</span>
			{/if}
		</h2>
		{#if showSearch}
			<div class="w-full sm:w-56">
				<input type="search" class="form-input text-sm" placeholder="Search {noun}s" aria-label="Search {noun}s" bind:value={query} />
			</div>
		{/if}
		{@render controls?.()}
	</div>
	{#if error}
		<div class="notice notice--danger flex flex-wrap items-center justify-between gap-3">
			<p role="alert">{error}</p>
			<button type="button" class="btn btn--secondary btn--sm" onclick={() => reload++}>Retry</button>
		</div>
	{:else if loading && samples.length === 0}
		<div class="space-y-3" role="status" aria-label="Loading records">
			{#each Array(5) as _}<div class="h-5 animate-pulse rounded bg-surface-muted"></div>{/each}
		</div>
	{:else if samples.length === 0}
		<p class="py-6 text-center text-sm text-ink-muted" role="status">
			{#if searching}
				No {noun}s match “{query.trim()}”. <button type="button" class="link" onclick={() => (query = "")}>Show all</button>
			{:else}
				This version has no {noun}s.
			{/if}
		</p>
	{:else}
		{@const synthesized = samples.find((sample) => sample.metadata?.synthesis || sample.synthesisMetadata)}
		{@const synthesis = synthesized?.metadata?.synthesis ?? synthesized?.synthesisMetadata}
		{#if synthesis}
			<p class="mb-3 text-sm text-ink-muted">
				Written by
				{synthesis.inferenceId || synthesis.displayName || synthesis.runner
					? formatRunModel({
							requestedInferenceId: synthesis.inferenceId ?? null,
							displayName: synthesis.displayName ?? null,
							providerSlug: null,
							runner: synthesis.runner ?? "live",
						})
					: "a model that was not recorded"}
			</p>
		{/if}
		<table class="w-full table-fixed text-left text-sm" aria-busy={loading}>
			<thead>
				<tr class="border-b border-line text-xs text-ink-subtle">
					<th class="w-9 py-2 pr-2 font-medium sm:w-12">#</th>
					<th class="py-2 pr-4 font-medium">Input</th>
					<th class="hidden py-2 pr-4 font-medium sm:table-cell">Expected answer</th>
					<th class="hidden w-44 py-2 font-medium lg:table-cell">Tags</th>
				</tr>
			</thead>
			<tbody class="divide-y divide-line">
				{#each samples as sample, i (sample.id ?? i)}
					{@const number = numbers[i] ?? page * pageSize + i + 1}
					<!-- The button inside opens the record from the keyboard; the row only widens the click area. -->
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<tr class="cursor-pointer align-top hover:bg-surface-muted" onclick={() => openRecord(page * pageSize + i)}>
						<td class="py-2.5 pr-2 text-xs text-ink-subtle">{number}</td>
						<td class="py-2.5 pr-4">
							<button type="button" class="block w-full text-left text-ink" aria-label="Open {noun} {number}">
								<span class="line-clamp-2 whitespace-pre-line wrap-anywhere">{inputText(sample.input).slice(0, 400) || "—"}</span>
							</button>
							{#if sample.reviewed === false}<span class="badge badge--warning mt-1">{couldNotBeRead(sample) ? "Couldn't be read" : "To review"}</span>{/if}
							{#if isDrafted(sample)}<span class="badge badge--neutral mt-1">Drafted</span>{/if}
							<span class="mt-1 line-clamp-2 text-ink-muted wrap-anywhere sm:hidden">{answer(sample).slice(0, 400)}</span>
						</td>
						<td class="hidden py-2.5 pr-4 text-ink-muted sm:table-cell">
							<span class="line-clamp-2 whitespace-pre-line wrap-anywhere">{answer(sample).slice(0, 400) || "—"}</span>
						</td>
						<td class="hidden py-2.5 text-xs text-ink-subtle lg:table-cell"><span class="line-clamp-2 wrap-anywhere">{tags(sample) || "—"}</span></td>
					</tr>
				{/each}
			</tbody>
		</table>

		{#if pages > 1}
			<div class="mt-4 flex items-center justify-between border-t border-line pt-3">
				<button type="button" class="btn btn--secondary btn--sm" onclick={() => page--} disabled={page === 0 || loading}>Previous</button>
				<span class="text-xs text-ink-subtle">Page {page + 1} of {pages}</span>
				<button type="button" class="btn btn--secondary btn--sm" onclick={() => page++} disabled={page >= pages - 1 || loading}>Next</button>
			</div>
		{/if}
	{/if}
</section>

<DatasetRecordSlideOver
	open={recordOpen && openSample !== null}
	title="{title} {openSample?.number ?? ''}"
	subtitle="{dataset.name} · v{selectedVersion}"
	record={(openSample?.sample as unknown as Record<string, unknown>) ?? null}
	taskType={dataset.taskType}
	fieldSchema={dataset.fieldSchema}
	{orgId}
	onprevious={openIndex > 0 ? () => openRecord(openIndex - 1) : undefined}
	onnext={openIndex < total - 1 ? () => openRecord(openIndex + 1) : undefined}
	paged
	onreview={onreview && openSample ? () => onreview(openSample!.sample.id) : undefined}
	onclose={() => (recordOpen = false)}
/>
