/**
 * Rules shared by the Compare models screens and the Quick Compare service: attachment limits,
 * what counts as an answer, and model choice names. Each check returns the message to show, or null when the input is fine.
 */

export interface AttachmentLimits {
	maxFiles: number;
	maxTotalBytes: number;
}

/** Used when system configuration sets nothing (`maxQuickCompareAttachments`, `maxQuickCompareAttachmentsTotalMb`). */
export const DEFAULT_ATTACHMENT_LIMITS: AttachmentLimits = {
	maxFiles: 10,
	maxTotalBytes: 100 * 1024 * 1024,
};

/** A file size for people: KB under 1 MB, else MB. */
export function formatMegabytes(bytes: number): string {
	if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
	const mb = bytes / (1024 * 1024);
	return `${mb >= 10 || Number.isInteger(mb) ? Math.round(mb) : mb.toFixed(1)} MB`;
}

/** Why these files can't go with one comparison, or null. Files with an unknown size count as 0. */
export function attachmentLimitProblem(
	files: ReadonlyArray<{ sizeBytes?: number }>,
	limits: AttachmentLimits,
): string | null {
	if (files.length > limits.maxFiles) {
		return `Attach up to ${limits.maxFiles} ${limits.maxFiles === 1 ? "file" : "files"}. Remove ${files.length - limits.maxFiles} to continue.`;
	}
	const total = files.reduce((sum, file) => sum + (file.sizeBytes ?? 0), 0);
	if (total > limits.maxTotalBytes) {
		return `Attachments can add up to ${formatMegabytes(limits.maxTotalBytes)}; these come to ${formatMegabytes(total)}.`;
	}
	return null;
}

/** Whether a model answered: text or generated files, and no error. Voting and choosing need this. */
export function hasAnswer(
	output: { text?: string; assets?: readonly unknown[]; error?: string } | null | undefined,
): boolean {
	return Boolean(output && !output.error && (output.text?.trim() || output.assets?.length));
}

export const CHOICE_NAME_MAX = 80;
export const CHOICE_NOTE_MAX = 500;

/** Why a model choice name can't be saved, or null. */
export function choiceNameProblem(name: string): string | null {
	const trimmed = name.trim();
	if (!trimmed) return "Name this choice, e.g. what you will use the model for.";
	if (trimmed.length > CHOICE_NAME_MAX) return `Keep the name to ${CHOICE_NAME_MAX} characters.`;
	return null;
}

export function choiceNoteProblem(note: string): string | null {
	return note.trim().length > CHOICE_NOTE_MAX ? `Keep the note to ${CHOICE_NOTE_MAX} characters.` : null;
}
