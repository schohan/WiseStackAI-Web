/**
 * What a dataset tests, and for extraction datasets, which fields each case expects.
 * Client-safe: used by dataset creation, the dataset page, benchmark run checks and the run payload.
 * Field types and scoring mirror apps/execution-plane/app/jobs/benchmarks/field_scoring.py.
 */

export const DATASET_TASK_TYPES = [
	{
		id: "document_qa",
		label: "Document Q&A",
		description: "Questions answered from your documents or retrieved passages.",
		defaultMetrics: ["faithfulness", "factual_correctness", "abstention"],
	},
	{
		id: "field_extraction",
		label: "Extract fields",
		description: "Pull named fields, like a receipt's total and date, out of a document image or its text into JSON.",
		defaultMetrics: ["field_accuracy", "line_item_f1", "formatCompliance"],
	},
	{
		id: "image_qa",
		label: "Ask about an image",
		description: "Questions about a receipt, photo or chart, answered from the image.",
		defaultMetrics: ["factual_correctness", "answer_relevancy"],
	},
	{
		id: "classification",
		label: "Classify or route",
		description: "Pick a label or queue for each input.",
		defaultMetrics: ["label_match", "accuracy"],
	},
	{
		id: "summarization",
		label: "Summarize",
		description: "Condense a source text against a reference summary.",
		defaultMetrics: ["factual_correctness", "completeness"],
	},
	{
		id: "retrieval",
		label: "Search / retrieval",
		description: "Queries, each with candidate documents and the ones an embedding model should rank first.",
		defaultMetrics: ["recall_at_5", "mrr", "ndcg_at_5"],
	},
	{
		id: "chat_agent",
		label: "Chat or agent",
		description: "Multi-turn conversations or tool use.",
		defaultMetrics: ["task_success_rate", "tool_accuracy"],
	},
] as const;

export type DatasetTaskType = (typeof DATASET_TASK_TYPES)[number]["id"];
export const DATASET_TASK_TYPE_IDS = DATASET_TASK_TYPES.map((task) => task.id) as DatasetTaskType[];

export function isDatasetTaskType(value: unknown): value is DatasetTaskType {
	return typeof value === "string" && (DATASET_TASK_TYPE_IDS as string[]).includes(value);
}

export function datasetTaskTypeLabel(taskType: DatasetTaskType | undefined | null): string | null {
	return DATASET_TASK_TYPES.find((task) => task.id === taskType)?.label ?? null;
}

export const DATASET_FIELD_TYPES = [
	{ id: "text", label: "Text", hint: "Ignores capitals, spacing and trailing punctuation." },
	{ id: "number", label: "Number", hint: "Compared as a number: 3 equals 3.0." },
	{ id: "money", label: "Money", hint: "Ignores currency symbols and separators; compared to 2 decimals." },
	{ id: "date", label: "Date", hint: "Common formats compared as dates. 03/04/2026 counts if either reading matches." },
	{ id: "list", label: "List", hint: "Items matched one by one; scored with line-item F1." },
] as const;

export type DatasetFieldType = (typeof DATASET_FIELD_TYPES)[number]["id"];

export interface DatasetField {
	name: string;
	type: DatasetFieldType;
}

export const FIELD_METRIC_IDS = ["field_accuracy", "line_item_f1"] as const;
export const DATASET_FIELD_MAX = 50;
const FIELD_NAME = /^[A-Za-z_][A-Za-z0-9_ .-]{0,63}$/;

/** Validate a field list from a request. Returns the clean list or a user-facing error. */
export function normalizeFieldSchema(raw: unknown): { fields: DatasetField[] } | { error: string } {
	if (!Array.isArray(raw)) return { error: "fieldSchema must be a list of { name, type }." };
	if (raw.length > DATASET_FIELD_MAX) return { error: `A dataset can define at most ${DATASET_FIELD_MAX} fields.` };
	const fields: DatasetField[] = [];
	const seen = new Set<string>();
	for (const entry of raw) {
		const name = typeof entry?.name === "string" ? entry.name.trim() : "";
		if (!FIELD_NAME.test(name)) return { error: `"${name || "(blank)"}" is not a valid field name.` };
		if (seen.has(name.toLowerCase())) return { error: `The field "${name}" is listed twice.` };
		if (!DATASET_FIELD_TYPES.some((type) => type.id === entry?.type)) {
			return { error: `The field "${name}" needs a type: text, number, money, date or list.` };
		}
		seen.add(name.toLowerCase());
		fields.push({ name, type: entry.type });
	}
	return { fields };
}

function asObject(value: unknown): Record<string, unknown> | null {
	let parsed = value;
	if (typeof parsed === "string") {
		try {
			parsed = JSON.parse(parsed);
		} catch {
			return null;
		}
	}
	return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
}

/**
 * The expected JSON object of a case, if it has one. Reads stored cases ({ expected: { value } })
 * and raw uploaded rows (expected_output, expectedOutput, output).
 */
export function expectedObject(sample: { expected?: unknown }): Record<string, unknown> | null {
	const expected = sample.expected as { type?: string; value?: unknown } | undefined;
	if (!expected || typeof expected !== "object" || !("value" in expected)) {
		const raw = sample as Record<string, unknown>;
		return asObject(raw.expected_output ?? raw.expectedOutput ?? raw.output ?? null);
	}
	let value = expected.value;
	if (typeof value === "string") {
		try {
			value = JSON.parse(value);
		} catch {
			return null;
		}
	}
	return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

const MONEY_NAME = /(total|amount|price|cost|tax|subtotal|tip|fee|balance|due|paid)/i;
const DATE_NAME = /(date|_at$|^at$|day|issued|due_on)/i;
const MONEY_VALUE = /^[^\d-]{0,4}-?\d[\d,]*([.,]\d{2})?\s*[A-Z]{0,3}$/;
const DATE_VALUE = /^(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|[A-Za-z]{3,9}\.? \d{1,2},? \d{4}|\d{1,2} [A-Za-z]{3,9} \d{4})/;

function guessType(name: string, values: unknown[]): DatasetFieldType {
	if (values.some((value) => Array.isArray(value))) return "list";
	const present = values.filter((value) => value != null && value !== "");
	if (present.length === 0) return "text";
	if (present.every((value) => typeof value === "string" && DATE_VALUE.test(value.trim()))) return "date";
	const numeric = present.every(
		(value) => typeof value === "number" || (typeof value === "string" && MONEY_VALUE.test(value.trim())),
	);
	if (numeric) {
		const symbol = present.some((value) => typeof value === "string" && /[$€£¥₹]|[A-Z]{3}/.test(value));
		return symbol || MONEY_NAME.test(name) ? "money" : "number";
	}
	if (DATE_NAME.test(name) && present.every((value) => typeof value === "string")) return "date";
	return "text";
}

/** Suggest fields from the keys of the cases' expected JSON, with a guessed type per field. */
export function suggestFieldSchema(samples: ReadonlyArray<{ expected?: unknown }>, limit = 50): DatasetField[] {
	const valuesByKey = new Map<string, unknown[]>();
	for (const sample of samples.slice(0, limit)) {
		const object = expectedObject(sample);
		if (!object) continue;
		for (const [key, value] of Object.entries(object)) {
			if (!valuesByKey.has(key)) valuesByKey.set(key, []);
			valuesByKey.get(key)!.push(value);
		}
	}
	return [...valuesByKey.entries()]
		.slice(0, DATASET_FIELD_MAX)
		.map(([name, values]) => ({ name, type: guessType(name, values) }));
}

/**
 * Why an extraction benchmark can't run, or null when it can.
 * Checked before a run is created, so nothing is charged for a dataset the scorer can't read.
 */
export function extractionDatasetProblem(
	fieldSchema: DatasetField[] | undefined,
	samples: ReadonlyArray<{ expected?: unknown }>,
): string | null {
	if (!fieldSchema || fieldSchema.length === 0) {
		return "This extraction dataset has no fields defined. Add its fields on the dataset page before running.";
	}
	const notObjects = samples.filter((sample) => !expectedObject(sample)).length;
	if (notObjects > 0) {
		return `${notObjects} of ${samples.length} cases don't expect a JSON object, so their fields can't be scored. Fix those cases or remove them.`;
	}
	return null;
}

/** Read `taskType` and `fieldSchema` from a request body. Absent keys stay absent. */
export function readTaskFields(
	body: Record<string, unknown>,
): { value: { taskType?: DatasetTaskType; fieldSchema?: DatasetField[] } } | { error: string } {
	const value: { taskType?: DatasetTaskType; fieldSchema?: DatasetField[] } = {};
	if (body.taskType !== undefined) {
		if (!isDatasetTaskType(body.taskType)) {
			return { error: `taskType must be one of: ${DATASET_TASK_TYPE_IDS.join(", ")}` };
		}
		value.taskType = body.taskType;
	}
	if (body.fieldSchema !== undefined) {
		const parsed = normalizeFieldSchema(body.fieldSchema);
		if ("error" in parsed) return { error: parsed.error };
		value.fieldSchema = parsed.fields;
	}
	return { value };
}

/** Task type a template implies from its dataset family. Field extraction needs fields, so templates never guess it. */
export function taskTypeForFamily(family: string | undefined): DatasetTaskType | undefined {
	switch (family) {
		case "rag":
			return "document_qa";
		case "safety":
			return "classification";
		case "agent":
		case "conversation":
			return "chat_agent";
		case "retrieval":
			return "retrieval";
		default:
			return undefined;
	}
}
