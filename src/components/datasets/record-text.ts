/** A case's input and expected answer as a person reads them. JSON stays JSON only when the case is structured. */

function isObject(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

function json(value: unknown, pretty: boolean): string {
	return JSON.stringify(value, null, pretty ? 2 : undefined) ?? "";
}

/** "user: Hi" lines for a list of chat messages, or null for anything else. */
function conversation(value: unknown): string | null {
	if (!Array.isArray(value) || value.length === 0) return null;
	const lines = value.map((turn) =>
		isObject(turn) && typeof turn.role === "string" && typeof turn.content === "string"
			? `${turn.role}: ${turn.content}`
			: null,
	);
	return lines.every((line) => line !== null) ? lines.join("\n") : null;
}

/** The field that asks the question when an input also carries passages or other material. */
const QUESTION_FIELDS = ["query", "question", "prompt"] as const;

/**
 * The question or prompt itself. `{"prompt": "Hi"}` reads as "Hi"; chat messages read as a conversation.
 * In a list (not `pretty`), lists and objects that come with a question, such as passages, are left out.
 */
export function inputText(input: unknown, pretty = false): string {
	if (input == null) return "";
	if (typeof input !== "object") return String(input);
	const chat = conversation(input);
	if (chat !== null) return chat;
	if (isObject(input)) {
		const values = Object.values(input);
		// One field holds the whole input, so its name adds nothing.
		if (values.length === 1 && (typeof values[0] !== "object" || conversation(values[0]) !== null)) {
			return inputText(values[0], pretty);
		}
		const field = QUESTION_FIELDS.find((name) => typeof input[name] === "string");
		const onlyMaterialBeside = Object.entries(input).every(([name, value]) => name === field || (typeof value === "object" && value !== null));
		if (!pretty && field && onlyMaterialBeside) return String(input[field]);
	}
	return json(input, pretty);
}

/** The answer a case expects: text as it is, anything else as the JSON the model should return. */
export function expectedText(expected: unknown, pretty = false): string {
	if (!isObject(expected)) return typeof expected === "string" ? expected : expected == null ? "" : json(expected, pretty);
	const value =
		expected.type === "matches" ? expected.pattern : expected.type === "json_schema" ? expected.schema : "value" in expected ? expected.value : expected;
	// An answer with its sources reads as the answer in a list.
	if (!pretty && isObject(value) && typeof value.text === "string" && Array.isArray(value.citations)) return value.text;
	if (expected.type === "contains" && Array.isArray(value)) return value.join(pretty ? "\n" : ", ");
	return typeof value === "string" ? value : value == null ? "" : json(value, pretty);
}

/** What the expected answer is checked as, for a heading. Plain equality needs no explaining. */
export function expectedLabel(expected: unknown): string {
	const type = isObject(expected) ? expected.type : undefined;
	if (type === "contains") return "Expected answer contains";
	if (type === "matches") return "Expected answer matches this pattern";
	if (type === "json_schema") return "Expected answer follows this JSON schema";
	return "Expected answer";
}

/** True for a case a model wrote from an example prompt. */
export function isDrafted(record: { metadata?: unknown } | null | undefined): boolean {
	return isObject(record?.metadata) && record.metadata.source === "drafted";
}
