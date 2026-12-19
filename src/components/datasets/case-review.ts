/** What the per-task review views show for one case. Pure, so the views stay thin. */

import { expectedObject, type DatasetField, type DatasetTaskType } from "../../lib/dataset-task-types";

type CaseRecord = Record<string, unknown>;

export interface QaChunk {
	/** 1-based, matching the [n] numbers models cite. */
	number: number;
	text: string;
	/** A gold passage: it holds (part of) the answer. */
	answer: boolean;
}

export interface QaReview {
	question: string;
	chunks: QaChunk[];
	answerable: boolean | null;
	questionType: string | null;
	reference: string | null;
	/** The answer a production model gave, for imported logs. */
	loggedAnswer: string | null;
}

export interface CaseFileView {
	fileId: string;
	name: string;
	mimeType: string;
}

export interface ExtractionReview {
	/** The document image(s); empty for text-only cases. */
	files: CaseFileView[];
	document: string;
	fields: Array<{ name: string; type: string; expected: string }>;
}

export interface ImageQaReview {
	files: CaseFileView[];
	question: string;
	reference: string | null;
}

export type CaseReview =
	| { kind: "qa"; review: QaReview; covered: string[] }
	| { kind: "extraction"; review: ExtractionReview; covered: string[] }
	| { kind: "image"; review: ImageQaReview; covered: string[] }
	| null;

function filesOf(record: CaseRecord): CaseFileView[] {
	if (!Array.isArray(record.files)) return [];
	return record.files.flatMap((file) => {
		const row = file as Partial<CaseFileView> | null;
		return row && typeof row.fileId === "string" && typeof row.mimeType === "string"
			? [{ fileId: row.fileId, name: typeof row.name === "string" ? row.name : "file", mimeType: row.mimeType }]
			: [];
	});
}

function text(value: unknown): string | null {
	if (typeof value === "string") return value.trim() ? value : null;
	if (value && typeof value === "object" && !Array.isArray(value)) {
		const object = value as CaseRecord;
		return text(object.content ?? object.text);
	}
	return null;
}

function texts(value: unknown): string[] {
	return Array.isArray(value) ? value.map(text).filter((item): item is string => item !== null) : [];
}

function display(value: unknown): string {
	if (value == null) return "";
	if (typeof value === "string") return value;
	if (Array.isArray(value)) return value.map(display).join("; ");
	if (typeof value === "object") return JSON.stringify(value);
	return String(value);
}

/** "Latte · 5.5" for an object line item; plain values as they are. */
function lineItem(value: unknown): string {
	return value && typeof value === "object" && !Array.isArray(value)
		? Object.values(value as CaseRecord).map(display).join(" · ")
		: display(value);
}

function questionOf(input: unknown): string | null {
	if (typeof input === "string") return input;
	if (input && typeof input === "object" && !Array.isArray(input)) {
		const object = input as CaseRecord;
		return text(object.question ?? object.query ?? object.user_input ?? object.input);
	}
	return null;
}

function expectedValue(record: CaseRecord): string | null {
	const expected = record.expected as { type?: string; value?: unknown } | undefined;
	return expected?.type === "equals" && typeof expected.value === "string" ? expected.value : null;
}

export function qaReview(record: CaseRecord): { review: QaReview; covered: string[] } | null {
	const observation = (record.observation ?? {}) as CaseRecord;
	const shown = texts(record.context);
	const chunks = shown.length > 0 ? shown : texts(observation.retrievedContexts);
	const question = questionOf(record.input);
	if (chunks.length === 0 || question === null) return null;
	const gold = new Set(texts(record.referenceContexts).map((chunk) => chunk.trim()));
	const reference = text(record.reference) ?? expectedValue(record);
	const covered = ["input", "context", "referenceContexts", "reference", "answerable", "questionType", "observation"];
	// The expected value repeats the reference for Q&A cases, and the question when there is none.
	const expected = expectedValue(record);
	const assertion = record.expected as { type?: string; value?: unknown } | undefined;
	const expectsNothing = assertion?.type === "contains" && Array.isArray(assertion.value) && assertion.value.length === 0;
	if (expectsNothing || (expected !== null && (expected === reference || expected === question))) covered.push("expected");
	return {
		review: {
			question,
			chunks: chunks.map((chunk, index) => ({ number: index + 1, text: chunk, answer: gold.has(chunk.trim()) })),
			answerable: typeof record.answerable === "boolean" ? record.answerable : null,
			questionType: text(record.questionType),
			reference: reference === question ? null : reference,
			loggedAnswer: text(observation.response),
		},
		covered,
	};
}

/** The text a case gives the model. A single text field (e.g. the OCR text) is the document itself. */
export function documentText(input: unknown): string {
	if (typeof input === "string") return input;
	const entries = input && typeof input === "object" && !Array.isArray(input) ? Object.entries(input as CaseRecord) : [];
	if (entries.length === 1 && typeof entries[0][1] === "string") return entries[0][1];
	return entries.map(([key, value]) => `${key}: ${display(value)}`).join("\n");
}

export function extractionReview(
	record: CaseRecord,
	fieldSchema: DatasetField[],
): { review: ExtractionReview; covered: string[] } | null {
	const expected = expectedObject(record);
	if (!expected || fieldSchema.length === 0) return null;
	return {
		review: {
			files: filesOf(record),
			document: documentText(record.input),
			fields: fieldSchema.map((field) => {
				const value = expected[field.name];
				if (value === undefined) return { name: field.name, type: field.type, expected: "Not scored" };
				if (value === null || value === "" || (Array.isArray(value) && value.length === 0)) return { name: field.name, type: field.type, expected: "Should be blank" };
				// One line item per line, so a receipt's items read like the receipt.
				const shown = Array.isArray(value) ? value.map(lineItem).join("\n") : display(value);
				return { name: field.name, type: field.type, expected: shown };
			}),
		},
		covered: ["input", "expected", "expectedOutput", "files", "reviewed"],
	};
}

export function imageQaReview(record: CaseRecord): { review: ImageQaReview; covered: string[] } | null {
	const files = filesOf(record);
	const question = questionOf(record.input);
	if (files.length === 0 || question === null) return null;
	const reference = text(record.reference) ?? expectedValue(record);
	return {
		review: { files, question, reference },
		covered: ["input", "files", "reference", ...(reference !== null && reference === expectedValue(record) ? ["expected"] : [])],
	};
}

/** The task view for a case, or null to show the generic record view. */
export function caseReview(
	record: CaseRecord | null,
	taskType: DatasetTaskType | undefined,
	fieldSchema: DatasetField[] = [],
): CaseReview {
	if (!record) return null;
	if (taskType === "document_qa" || (taskType === undefined && record.kind === "rag")) {
		const qa = qaReview(record);
		return qa ? { kind: "qa", ...qa } : null;
	}
	if (taskType === "field_extraction") {
		const extraction = extractionReview(record, fieldSchema);
		return extraction ? { kind: "extraction", ...extraction } : null;
	}
	// Images are an input, not a task: any other case that sends one shows it beside the question.
	const image = imageQaReview(record);
	return image ? { kind: "image", ...image } : null;
}
