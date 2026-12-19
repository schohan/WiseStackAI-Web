/**
 * Prompt templates with `{{slot}}` placeholders, rendered per dataset case.
 *
 * Benchmark runs render through this too (`lib/features/benchmarks/workflows/runtime/prompt-render.ts`).
 * A case fills a slot from its own input and context. Expected answers are never exposed.
 */

const SLOT_PATTERN = /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;

/** Aliases that resolve to the user's question when the case input is plain text. */
const QUESTION_SLOTS = new Set(["question", "query", "user_input"]);
/** Case fields that hold answers. A template can never read them. */
const HIDDEN_FIELDS = new Set(["expected", "expected_output", "reference", "expectedOutcome", "expectedLabels", "rubric"]);

export function templateSlots(body: string): string[] {
	const seen = new Set<string>();
	for (const match of body.matchAll(SLOT_PATTERN)) seen.add(match[1]);
	return [...seen];
}

/** Double braces that look like a slot but won't be filled: an unclosed one, or a name with spaces or dashes. */
export function brokenSlots(body: string): string[] {
	const rest = body.replace(SLOT_PATTERN, " ");
	const found = rest.match(/\{\{[^{}\n"]{0,40}\}{0,2}|\{[A-Za-z_][A-Za-z0-9_]*\}\}/g) ?? [];
	return [...new Set(found.map((text) => text.trim()))];
}

/** Fill known slots. Unknown slots stay as written so a caller can spot them. */
export function renderPromptTemplate(body: string, values: Record<string, string>): string {
	return body.replace(SLOT_PATTERN, (token, name: string) =>
		Object.prototype.hasOwnProperty.call(values, name) ? values[name] : token,
	);
}

function asText(value: unknown): string | undefined {
	if (value == null) return undefined;
	if (typeof value === "string") return value;
	if (typeof value === "number" || typeof value === "boolean") return String(value);
	return JSON.stringify(value, null, 2);
}

/** Chunks reach the model numbered [1], [2], ... so answers can cite them. Mirrors Python `number_chunks`. */
export function numberChunks(texts: string[]): string {
	return texts.map((text, index) => `[${index + 1}] ${text}`).join("\n\n");
}

function joinChunks(value: unknown): string | undefined {
	if (!Array.isArray(value)) return undefined;
	const texts = value
		.map((chunk) =>
			typeof chunk === "string"
				? chunk
				: chunk && typeof chunk === "object"
					? asText((chunk as Record<string, unknown>).content ?? (chunk as Record<string, unknown>).text)
					: undefined,
		)
		.filter((text): text is string => Boolean(text?.trim()));
	return texts.length > 0 ? numberChunks(texts) : undefined;
}

/** Minimal case shape: works for stored samples and for normalized records. */
export interface TemplateCase {
	input?: unknown;
	context?: unknown;
}

/** Slot values one case provides. */
export function caseSlotValues(sample: TemplateCase): Record<string, string> {
	const values: Record<string, string> = {};
	const input = sample.input;
	const inputObject =
		input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : null;

	const inputText = asText(input);
	if (inputText !== undefined) values.input = inputText;

	if (inputObject) {
		for (const [key, value] of Object.entries(inputObject)) {
			if (HIDDEN_FIELDS.has(key)) continue;
			const text = asText(value);
			if (text !== undefined) values[key] = text;
		}
	}

	const question = inputObject
		? asText(inputObject.question ?? inputObject.query ?? inputObject.user_input)
		: typeof input === "string"
			? input
			: undefined;
	if (question !== undefined) for (const alias of QUESTION_SLOTS) values[alias] = question;

	const retrieved = inputObject
		? joinChunks(inputObject.retrieved_contexts ?? inputObject.retrieval_context)
		: undefined;
	const context =
		retrieved ?? joinChunks(sample.context) ?? (typeof sample.context === "string" ? sample.context : undefined) ??
		(sample.context && typeof sample.context === "object" ? asText(sample.context) : undefined);
	if (context !== undefined) values.context = context;

	return values;
}

export interface MissingSlot {
	slot: string;
	/** Number of cases that cannot fill it. */
	cases: number;
}

/** Slots that at least one case cannot fill. An empty list means every case renders completely. */
export function missingTemplateSlots(body: string, samples: TemplateCase[]): MissingSlot[] {
	const slots = templateSlots(body);
	if (slots.length === 0) return [];
	const missing = new Map<string, number>();
	for (const sample of samples) {
		const values = caseSlotValues(sample);
		for (const slot of slots) {
			if (values[slot] === undefined) missing.set(slot, (missing.get(slot) ?? 0) + 1);
		}
	}
	return slots.filter((slot) => missing.has(slot)).map((slot) => ({ slot, cases: missing.get(slot) ?? 0 }));
}

export function describeMissingSlots(missing: MissingSlot[], total: number): string {
	const parts = missing.map(({ slot, cases }) => `{{${slot}}} (${cases} of ${total} cases)`);
	return `This benchmark's prompt uses ${parts.join(", ")}, which the dataset cases don't provide. Edit the prompt or pick a dataset whose cases have these fields.`;
}
