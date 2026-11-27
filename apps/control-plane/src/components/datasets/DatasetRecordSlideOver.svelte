<script lang="ts">
	import GuideSlideOver from "../shared/GuideSlideOver.svelte";

	interface Props {
		open: boolean;
		title: string;
		subtitle?: string;
		record: Record<string, unknown> | null;
		onclose: () => void;
	}

	let { open, title, subtitle, record, onclose }: Props = $props();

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
		return META_KEYS.flatMap((key) => {
			const value = record[key];
			if (isEmpty(value)) return [];
			return [{ key, label: labelFor(key, value), text: formatValue(value) }];
		});
	});

	let sections = $derived.by(() => {
		if (!record) return [];
		const used = new Set<string>(META_KEYS);
		const ordered = SECTION_ORDER.flatMap((key) => {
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
