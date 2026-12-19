/** A dataset name to start from: "support_questions-v2.csv" reads as "Support questions v2". */
export function nameFromFile(fileName: string): string {
	const words = fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
	return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The passages in pasted text: a line holding only --- starts a new one. */
export function passagesOf(text: string): string[] {
	return text.split(/^[ \t]*---[ \t]*$/m).map((passage) => passage.trim()).filter(Boolean);
}
