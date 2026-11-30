<script lang="ts">
	import GuideSlideOver from "../shared/GuideSlideOver.svelte";
	import { caseReview } from "./case-review";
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
		onclose: () => void;
	}

	let { open, title, subtitle, record, taskType, orgId, fieldSchema = [], onclose }: Props = $props();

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

	const META_KEYS = ["id", "kind", "questionType", "answerable", "sourceDialect"] as const;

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
		"environment",
		"metadata",
		"synthesisMetadata",
		"sourceFile",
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

	function expectedLabel(value: unknown): string {
		if (!value || typeof value !== "object" || Array.isArray(value)) return "Expected";
		const type = (value as { type?: unknown }).type;
		return typeof type === "string" && type.length > 0 ? `Expected (${type})` : "Expected";
	}

	function expectedText(value: unknown): string {
		if (!value || typeof value !== "object" || Array.isArray(value)) return formatValue(value);
		const assertion = value as { type?: string; value?: unknown; pattern?: string; schema?: unknown };
		if (assertion.type === "matches" && typeof assertion.pattern === "string") return assertion.pattern;
		if (assertion.type === "json_schema") return formatValue(assertion.schema);
		if ("value" in assertion) return formatValue(assertion.value);
		return formatValue(value);
	}

	function labelFor(key: string, value: unknown): string {
		if (key === "expected") return expectedLabel(value);
		return LABELS[key] ?? key;
	}

	function textFor(key: string, value: unknown): string {
		if (key === "expected") return expectedText(value);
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
		const used = new Set<string>([...META_KEYS, ...(view?.covered ?? [])]);
		const ordered = SECTION_ORDER.flatMap((key) => {
			if (used.has(key)) return [];
			used.add(key);
			const value = record[key];
			if (isEmpty(value)) return [];
			const text = textFor(key, value);
			if (key === "expectedOutput") {
				const expected = record.expected;
				if (!isEmpty(expected) && expectedText(expected) === text) return [];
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
</script>

{#snippet caseFiles(files: Array<{ fileId: string; name: string; mimeType: string }>)}
	{#each files as file (file.fileId)}
		{#if file.mimeType.startsWith("image/") && orgId}
			<a href={fileUrl(file.fileId)} target="_blank" rel="noopener" class="mt-1.5 block">
				<img src={fileUrl(file.fileId)} alt="Case file: {file.name}" class="max-h-[60vh] w-full rounded-lg border border-slate-200 object-contain dark:border-gray-700" />
			</a>
		{:else if orgId}
			<a href={fileUrl(file.fileId)} target="_blank" rel="noopener" class="link mt-1.5 block text-sm">{file.name}</a>
		{:else}
			<p class="mt-1.5 text-sm">{file.name}</p>
		{/if}
	{/each}
{/snippet}

<GuideSlideOver {open} {title} {subtitle} wide {onclose}>
	{#if meta.length > 0}
		<dl class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
			{#each meta as item (item.key)}
				<div class="min-w-0">
					<dt class="inline">{item.label}:</dt>
					<dd class="inline break-all text-slate-700 dark:text-slate-200">{item.text}</dd>
				</div>
			{/each}
		</dl>
	{/if}

	{#if view?.kind === "qa"}
		{@const qa = view.review}
		<section aria-labelledby="qa-question">
			<h3 id="qa-question" class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Question</h3>
			<p class="mt-1.5 text-sm text-slate-900 dark:text-white">{qa.question}</p>
			<p class="mt-2 flex flex-wrap gap-2 text-xs">
				{#if qa.questionType && qa.questionType !== "unanswerable"}
					<span class="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700 dark:bg-gray-800 dark:text-slate-200">
						{QUESTION_TYPE_LABELS[qa.questionType] ?? qa.questionType}
					</span>
				{/if}
				{#if qa.answerable === false}
					<span class="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
						Not answerable from these chunks
					</span>
				{:else if qa.answerable === true}
					<span class="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200">
						Answerable
					</span>
				{/if}
			</p>
		</section>
		{#if qa.reference}
			<section>
				<h3 class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Reference answer</h3>
				<p class="mt-1.5 whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-100">{qa.reference}</p>
			</section>
		{/if}
		{#if qa.loggedAnswer}
			<section>
				<h3 class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Answer in production</h3>
				<p class="mt-1.5 whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-100">{qa.loggedAnswer}</p>
			</section>
		{/if}
		<section>
			<h3 class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
				Chunks the model sees ({qa.chunks.length})
			</h3>
			{#if qa.chunks.some((chunk) => chunk.answer)}
				<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">Highlighted chunks hold the answer.</p>
			{/if}
			<ol class="mt-2 space-y-2">
				{#each qa.chunks as chunk (chunk.number)}
					<li
						class="rounded-lg border p-3 text-sm {chunk.answer
							? 'border-emerald-400 bg-emerald-50 dark:border-emerald-700 dark:bg-emerald-900/20'
							: 'border-slate-200 dark:border-gray-700'}"
					>
						<span class="mr-1 font-mono text-xs text-slate-500 dark:text-slate-400">[{chunk.number}]</span>
						{#if chunk.answer}<span class="sr-only">Answer chunk.</span>{/if}
						<span class="whitespace-pre-wrap text-slate-800 dark:text-slate-100">{chunk.text}</span>
					</li>
				{/each}
			</ol>
		</section>
	{:else if view?.kind === "image_qa"}
		{@const imageQa = view.review}
		<div class="grid gap-4 md:grid-cols-2">
			<section>
				<h3 class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Image</h3>
				{@render caseFiles(imageQa.files)}
			</section>
			<div class="space-y-4">
				<section>
					<h3 class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Question</h3>
					<p class="mt-1.5 text-sm text-slate-900 dark:text-white">{imageQa.question}</p>
				</section>
				{#if imageQa.reference}
					<section>
						<h3 class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Reference answer</h3>
						<p class="mt-1.5 whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-100">{imageQa.reference}</p>
					</section>
				{/if}
			</div>
		</div>
	{:else if view?.kind === "extraction"}
		{@const extraction = view.review}
		<div class="grid gap-4 md:grid-cols-2">
			<section>
				<h3 class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Document</h3>
				{@render caseFiles(extraction.files)}
				{#if extraction.files.length > 0 && extraction.document}
					<p class="mt-3 text-xs font-medium text-slate-500 dark:text-slate-400">Prompt or OCR text</p>
				{/if}
				<pre
					class="mt-1.5 max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-slate-200 p-3 font-mono text-xs leading-relaxed text-slate-800 dark:border-gray-700 dark:text-slate-100">{extraction.document}</pre>
			</section>
			<section>
				<h3 class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Expected fields</h3>
				{#if record?.reviewed === false}
					<p class="mt-1 text-xs text-amber-800 dark:text-amber-200">Pre-filled by a model and not reviewed yet. Check them with Label cases.</p>
				{/if}
				<dl class="mt-1.5 divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-gray-700 dark:border-gray-700">
					{#each extraction.fields as field (field.name)}
						<div class="grid grid-cols-[minmax(6rem,auto)_1fr] gap-3 px-3 py-2 text-sm">
							<dt class="font-medium text-slate-900 dark:text-white">
								{field.name}
								<span class="block text-xs font-normal text-slate-500 dark:text-slate-400">{field.type}</span>
							</dt>
							<dd class="whitespace-pre-wrap break-words text-slate-800 dark:text-slate-100">{field.expected || "—"}</dd>
						</div>
					{/each}
				</dl>
			</section>
		</div>
	{/if}

	{#each sections as section (section.key)}
		<section>
			<h3 class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
				{section.label}
			</h3>
			<pre
				class="mt-1.5 whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-slate-800 dark:text-slate-100">{section.text}</pre>
		</section>
	{/each}
</GuideSlideOver>
