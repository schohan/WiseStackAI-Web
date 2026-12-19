<script lang="ts">
	import GuideSlideOver from "../shared/GuideSlideOver.svelte";
	import { caseReview } from "./case-review";
	import { couldNotBeRead } from "./image-batch";
	import { expectedLabel, expectedText, inputText, isDrafted } from "./record-text";
	import type { DatasetField, DatasetTaskType } from "../../lib/dataset-task-types";

	interface Props {
		open: boolean;
		title: string;
		subtitle?: string;
		record: Record<string, unknown> | null;
		/** Picks the task view (Q&A, extraction, image question). Other task types keep the generic view. */
		taskType?: DatasetTaskType;
		/** Needed to show case images. */
		orgId?: string;
		fieldSchema?: DatasetField[];
		/** Shows Previous and Next, which the arrow keys also use. Absent handlers disable them. */
		paged?: boolean;
		onprevious?: () => void;
		onnext?: () => void;
		/** Opens this record on the review screen. */
		onreview?: () => void;
		onclose: () => void;
	}

	let { open, title, subtitle, record, taskType, orgId, fieldSchema = [], paged = false, onprevious, onnext, onreview, onclose }: Props = $props();

	function onkeydown(event: KeyboardEvent) {
		if (!open || !paged || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		if (event.key === "ArrowLeft") onprevious?.();
		if (event.key === "ArrowRight") onnext?.();
	}

	function fileUrl(fileId: string): string {
		return `/api/orgs/${orgId}/datasets/files/${fileId}`;
	}

	const view = $derived(caseReview(record, taskType, fieldSchema));
	const QUESTION_TYPE_LABELS: Record<string, string> = {
		lookup: "Lookup",
		multi_hop: "Multi-hop",
		numeric: "Numeric",
		conflict: "Conflicting sources",
		unanswerable: "Unanswerable",
	};

	const META_KEYS = ["questionType", "answerable"] as const;
	/** Where the case came from and how it is stored: folded away under Details. */
	const DETAIL_KEYS = ["id", "kind", "sourceDialect", "sourceFile", "environment", "metadata", "synthesisMetadata"] as const;

	const SECTION_ORDER = [
		"input",
		"expectedOutput",
		"expected",
		"reference",
		"context",
		"referenceContexts",
		"rubric",
		"scenario",
		"expectedOutcome",
		"observation",
		"evaluationCriteria",
		"tags",
		"expectedTools",
		"expectedLabels",
	] as const;

	const LABELS: Record<string, string> = {
		id: "Id",
		kind: "Kind",
		questionType: "Question type",
		answerable: "Answerable",
		sourceDialect: "Source",
		input: "Input",
		expectedOutput: "Expected output",
		expected: "Expected",
		reference: "Reference",
		context: "Context",
		referenceContexts: "Reference contexts",
		rubric: "Rubric",
		scenario: "Scenario",
		expectedOutcome: "Expected outcome",
		observation: "Observation",
		evaluationCriteria: "Criteria",
		tags: "Tags",
		expectedTools: "Expected tools",
		expectedLabels: "Expected labels",
		environment: "Environment",
		metadata: "Metadata",
		synthesisMetadata: "Synthesis",
		sourceFile: "Source file",
	};

	function isEmpty(value: unknown): boolean {
		if (value == null) return true;
		if (typeof value === "string") return value.trim().length === 0;
		if (Array.isArray(value)) return value.length === 0;
		if (typeof value === "object") return Object.keys(value as object).length === 0;
		return false;
	}

	function formatValue(value: unknown): string {
		if (typeof value === "string") return value;
		if (typeof value === "number" || typeof value === "boolean") return String(value);
		if (Array.isArray(value) && value.every((item) => typeof item === "string")) {
			return value.join("\n");
		}
		try {
			return JSON.stringify(value, null, 2);
		} catch {
			return String(value);
		}
	}

	function labelFor(key: string, value: unknown): string {
		if (key === "expected") return expectedLabel(value);
		return LABELS[key] ?? key;
	}

	function textFor(key: string, value: unknown): string {
		if (key === "input") return inputText(value, true);
		if (key === "expected") return expectedText(value, true);
		return formatValue(value);
	}

	let meta = $derived.by(() => {
		if (!record) return [];
		const covered = new Set(view?.covered ?? []);
		return META_KEYS.flatMap((key) => {
			if (covered.has(key)) return [];
			const value = record[key];
			if (isEmpty(value)) return [];
			return [{ key, label: labelFor(key, value), text: formatValue(value) }];
		});
	});

	let sections = $derived.by(() => {
		if (!record) return [];
		const used = new Set<string>([...META_KEYS, ...DETAIL_KEYS, ...(view?.covered ?? [])]);
		const ordered = SECTION_ORDER.flatMap((key) => {
			if (used.has(key)) return [];
			used.add(key);
			const value = record[key];
			if (isEmpty(value)) return [];
			const text = textFor(key, value);
			if (key === "expected" && !text.trim()) return [{ key, label: "Expected answer", text: "No expected answer" }];
			if (key === "reference" && expectedText(record?.expected, true) === text) return [];
			if (key === "expectedOutput") {
				const expected = record.expected;
				if (!isEmpty(expected) && expectedText(expected, true) === text) return [];
			}
			return [{ key, label: labelFor(key, value), text }];
		});
		const rest = Object.keys(record)
			.filter((key) => !used.has(key))
			.sort()
			.flatMap((key) => {
				const value = record[key];
				if (isEmpty(value)) return [];
				return [{ key, label: labelFor(key, value), text: textFor(key, value) }];
			});
		return [...ordered, ...rest];
	});

	const details = $derived(
		DETAIL_KEYS.flatMap((key) => {
			const value = record?.[key];
			return isEmpty(value) ? [] : [{ key, label: labelFor(key, value), text: formatValue(value) }];
		}),
	);
</script>

{#snippet caseFiles(files: Array<{ fileId: string; name: string; mimeType: string }>)}
	{#each files as file (file.fileId)}
		{#if file.mimeType.startsWith("image/") && orgId}
			<a href={fileUrl(file.fileId)} target="_blank" rel="noopener" class="mt-1.5 block">
				<img src={fileUrl(file.fileId)} alt="Case file: {file.name}" class="max-h-[60vh] w-full rounded-lg border border-line object-contain" />
			</a>
		{:else if orgId}
			<a href={fileUrl(file.fileId)} target="_blank" rel="noopener" class="link mt-1.5 block text-sm">{file.name}</a>
		{:else}
			<p class="mt-1.5 text-sm">{file.name}</p>
		{/if}
	{/each}
{/snippet}

<svelte:window {onkeydown} />

<GuideSlideOver {open} {title} {subtitle} wide {onclose} contentKey={record}>
	{#snippet actions()}
		{#if paged}
			<div class="flex shrink-0 gap-1">
				<button type="button" class="btn btn--secondary btn--sm" disabled={!onprevious} onclick={onprevious}>Previous</button>
				<button type="button" class="btn btn--secondary btn--sm" disabled={!onnext} onclick={onnext}>Next</button>
			</div>
		{/if}
	{/snippet}

	{#if onreview}
		<button type="button" class="btn btn--sm {record?.reviewed === false ? 'btn--primary' : 'btn--secondary'}" onclick={onreview}>
			{record?.reviewed === false ? "Review" : "Edit answer"}
		</button>
	{/if}

	{#if isDrafted(record)}
		<p class="flex flex-wrap items-center gap-2 text-sm text-ink-subtle"><span class="badge badge--neutral">Drafted</span> A model wrote this case from an example prompt.</p>
	{/if}

	{#if meta.length > 0}
		<dl class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-subtle">
			{#each meta as item (item.key)}
				<div class="min-w-0">
					<dt class="inline">{item.label}:</dt>
					<dd class="inline break-all text-ink">{item.text}</dd>
				</div>
			{/each}
		</dl>
	{/if}

	{#if view?.kind === "qa"}
		{@const qa = view.review}
		<section aria-labelledby="qa-question">
			<h3 id="qa-question" class="eyebrow">Question</h3>
			<p class="mt-1.5 text-sm text-ink">{qa.question}</p>
			<p class="mt-2 flex flex-wrap gap-2 text-xs">
				{#if qa.questionType && qa.questionType !== "unanswerable"}
					<span class="badge badge--neutral">
						{QUESTION_TYPE_LABELS[qa.questionType] ?? qa.questionType}
					</span>
				{/if}
				{#if qa.answerable === false}
					<span class="badge badge--warning">
						Not answerable from these chunks
					</span>
				{:else if qa.answerable === true}
					<span class="badge badge--success">
						Answerable
					</span>
				{/if}
			</p>
		</section>
		{#if qa.reference}
			<section>
				<h3 class="eyebrow">Reference answer</h3>
				<p class="mt-1.5 whitespace-pre-wrap text-sm text-ink">{qa.reference}</p>
			</section>
		{/if}
		{#if qa.loggedAnswer}
			<section>
				<h3 class="eyebrow">Answer in production</h3>
				<p class="mt-1.5 whitespace-pre-wrap text-sm text-ink">{qa.loggedAnswer}</p>
			</section>
		{/if}
		<section>
			<h3 class="eyebrow">
				Chunks the model sees ({qa.chunks.length})
			</h3>
			{#if qa.chunks.some((chunk) => chunk.answer)}
				<p class="mt-1 text-xs text-ink-subtle">Highlighted chunks hold the answer.</p>
			{/if}
			<ol class="mt-2 space-y-2">
				{#each qa.chunks as chunk (chunk.number)}
					<li
						class="rounded-lg border p-3 text-sm {chunk.answer
							? 'border-emerald-400 bg-emerald-50 dark:border-emerald-700 dark:bg-emerald-900/20'
							: 'border-line'}"
					>
						<span class="mr-1 font-mono text-xs text-ink-subtle">[{chunk.number}]</span>
						{#if chunk.answer}<span class="sr-only">Answer chunk.</span>{/if}
						<span class="whitespace-pre-wrap text-ink">{chunk.text}</span>
					</li>
				{/each}
			</ol>
		</section>
	{:else if view?.kind === "image"}
		{@const imageQa = view.review}
		<div class="grid gap-4 md:grid-cols-2">
			<section>
				<h3 class="eyebrow">Image</h3>
				{@render caseFiles(imageQa.files)}
			</section>
			<div class="space-y-4">
				<section>
					<h3 class="eyebrow">Question</h3>
					<p class="mt-1.5 text-sm text-ink">{imageQa.question}</p>
				</section>
				{#if imageQa.reference}
					<section>
						<h3 class="eyebrow">Reference answer</h3>
						<p class="mt-1.5 whitespace-pre-wrap text-sm text-ink">{imageQa.reference}</p>
					</section>
				{/if}
			</div>
		</div>
	{:else if view?.kind === "extraction"}
		{@const extraction = view.review}
		<div class="grid gap-4 md:grid-cols-2">
			<section>
				<h3 class="eyebrow">Document</h3>
				{@render caseFiles(extraction.files)}
				{#if extraction.files.length > 0 && extraction.document}
					<p class="mt-3 text-xs font-medium text-ink-subtle">Prompt or OCR text</p>
				{/if}
				<pre
					class="mt-1.5 max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line p-3 font-mono text-xs leading-relaxed text-ink">{extraction.document}</pre>
			</section>
			<section>
				<h3 class="eyebrow">Expected fields</h3>
				{#if record?.reviewed === false}
					<p class="mt-1 text-xs text-amber-800 dark:text-amber-200">{couldNotBeRead(record) ? "The model couldn't read this image. Fill in the fields with Review." : "A model filled these in, and nobody has checked them yet."}</p>
				{/if}
				<dl class="mt-1.5 divide-y divide-line rounded-lg border border-line">
					{#each extraction.fields as field (field.name)}
						<div class="grid grid-cols-[minmax(6rem,auto)_1fr] gap-3 px-3 py-2 text-sm">
							<dt class="font-medium text-ink">
								{field.name}
								<span class="block text-xs font-normal text-ink-subtle">{field.type}</span>
							</dt>
							<dd class="whitespace-pre-wrap break-words text-ink">{field.expected || "—"}</dd>
						</div>
					{/each}
				</dl>
			</section>
		</div>
	{/if}

	{#each sections as section (section.key)}
		<section>
			<h3 class="eyebrow">
				{section.label}
			</h3>
			<pre
				class="mt-1.5 whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-ink">{section.text}</pre>
		</section>
	{/each}
	{#if details.length > 0}
		<details class="border-t border-line pt-3">
			<summary class="cursor-pointer text-sm text-ink-muted">Details</summary>
			<dl class="mt-2 space-y-3">
				{#each details as item (item.key)}
					<div>
						<dt class="text-xs text-ink-subtle">{item.label}</dt>
						<dd class="whitespace-pre-wrap text-xs text-ink-muted wrap-anywhere">{item.text}</dd>
					</div>
				{/each}
			</dl>
		</details>
	{/if}
</GuideSlideOver>
