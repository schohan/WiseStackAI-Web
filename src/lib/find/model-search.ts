/** Lower case, with every run of punctuation as one space: "openai/gpt-5.4" → "openai gpt 5 4". */
function spaced(value: string): string {
	return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/**
 * True when every word of the query is in the fields, in any order. Punctuation is ignored, and so is
 * a missing space after a letter: "gpt 5.4", "gpt5.4" and "openai/gpt" all find "OpenAI: GPT-5.4".
 */
export function matchesModelSearch(query: string, fields: readonly (string | undefined)[]): boolean {
	const words = query.split(/\s+/).map(spaced).filter(Boolean);
	if (words.length === 0) return true;
	const text = spaced(fields.filter(Boolean).join(" "));
	const compact = text.replaceAll(" ", "");
	return words.every((word) =>
		// Digits alone must match as written, or "5.4" would also find "54K".
		text.includes(word) || (/\p{L}/u.test(word) && compact.includes(word.replaceAll(" ", ""))),
	);
}
