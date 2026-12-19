/**
 * Editing the expected values of a field extraction record, one input per field and one row per
 * list item. Each edit remembers what it started from, so saving changes only what the person
 * changed: untouched values keep their type, and values outside the dataset's fields stay.
 */

import type { DatasetField } from "../../lib/dataset-task-types";
import { dateCandidates, toNumber } from "../../lib/features/benchmarks/workflows/runtime/field-scoring";

/** What an empty field means: the scorer marks a value there wrong, or skips the field. */
export type BlankMeaning = "expected" | "unscored";

export interface ListRow {
	id: number;
	cells: string[];
	/** The stored item and the text it was shown as; absent on rows the person added. */
	source?: { item: unknown; cells: string[] };
}

export interface FieldEdit {
	name: string;
	type: DatasetField["type"];
	/** The stored answer's key, which may differ from the field's name in capitals. */
	key: string;
	/** The stored value; undefined when the answer doesn't mention the field. */
	stored: unknown;
	text: string;
	rows: ListRow[];
	/** Column names of a list of objects, e.g. ["name", "price"]; empty for plain lists and other types. */
	columns: string[];
	blank: BlankMeaning;
	/** The shown content and meaning before any edit. */
	start: string;
}

let rowId = 0;

function asText(value: unknown): string {
	if (value == null) return "";
	if (typeof value === "string") return value;
	if (typeof value === "number" || typeof value === "boolean") return String(value);
	return JSON.stringify(value);
}

function isObject(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Columns of a list whose items are all objects; a mixed list has none and shows each item whole. */
function columnsOf(items: unknown[]): string[] {
	return items.every(isObject) ? [...new Set(items.flatMap((item) => Object.keys(item as object)))] : [];
}

function filledRows(edit: Pick<FieldEdit, "rows">): ListRow[] {
	return edit.rows.filter((row) => row.cells.some((cell) => cell.trim() !== ""));
}

export function isBlank(edit: Pick<FieldEdit, "type" | "text" | "rows">): boolean {
	return edit.type === "list" ? filledRows(edit).length === 0 : edit.text.trim() === "";
}

function content(edit: Omit<FieldEdit, "start">): string {
	if (isBlank(edit)) return `blank:${edit.blank}`;
	return edit.type === "list" ? JSON.stringify(filledRows(edit).map((row) => row.cells)) : `text:${edit.text}`;
}

export function isEdited(edit: FieldEdit): boolean {
	return content(edit) !== edit.start;
}

export function emptyRow(columns: string[]): ListRow {
	return { id: ++rowId, cells: Array.from({ length: Math.max(1, columns.length) }, () => "") };
}

/**
 * `knownColumns` gives list columns seen on other records, so a list the model left empty still
 * gets its columns.
 */
export function fieldEdits(
	expected: Record<string, unknown>,
	schema: DatasetField[],
	knownColumns: Record<string, string[]> = {},
): FieldEdit[] {
	return schema.map((field) => {
		// The scorer finds a field whatever its capitals, so edit the key that is there.
		const key = field.name in expected ? field.name : (Object.keys(expected).find((name) => name.toLowerCase() === field.name.toLowerCase()) ?? field.name);
		const stored = expected[key];
		const edit: Omit<FieldEdit, "start"> = {
			name: field.name,
			type: field.type,
			key,
			stored,
			text: field.type === "list" ? "" : asText(stored),
			rows: [],
			columns: [],
			blank: stored === undefined ? "unscored" : "expected",
		};
		if (field.type === "list") {
			const items = Array.isArray(stored) ? stored : stored == null ? [] : [stored];
			edit.columns = items.length > 0 ? columnsOf(items) : (knownColumns[field.name] ?? []);
			edit.rows = items.map((item) => {
				const cells = edit.columns.length > 0 ? edit.columns.map((column) => asText((item as Record<string, unknown>)[column])) : [asText(item)];
				return { id: ++rowId, cells, source: { item, cells: [...cells] } };
			});
		}
		return { ...edit, start: content(edit) };
	});
}

/** List columns per list field, from the first record whose items are objects. */
export function listColumns(expected: ReadonlyArray<Record<string, unknown> | null>, schema: DatasetField[]): Record<string, string[]> {
	const found: Record<string, string[]> = {};
	for (const field of schema.filter((entry) => entry.type === "list")) {
		for (const answer of expected) {
			const value = answer?.[field.name];
			const columns = Array.isArray(value) ? columnsOf(value) : [];
			if (columns.length > 0) {
				found[field.name] = columns;
				break;
			}
		}
	}
	return found;
}

const PLAIN_NUMBER = /^-?(0|[1-9]\d{0,14})(\.\d+)?$/;

/** The typed text as the kind of value it replaces. */
function typed(text: string, like: unknown): unknown {
	if (typeof like === "number" && PLAIN_NUMBER.test(text)) return Number(text);
	if (typeof like === "boolean" && (text === "true" || text === "false")) return text === "true";
	if (like !== null && typeof like === "object") {
		try {
			return JSON.parse(text);
		} catch {
			return text;
		}
	}
	if (text === "" && like != null && typeof like !== "string") return null;
	return text;
}

function listItem(row: ListRow, edit: FieldEdit): unknown {
	const { item, cells } = row.source ?? {};
	const changed = (index: number) => !cells || row.cells[index] !== cells[index];
	if (edit.columns.length === 0) return changed(0) ? typed(row.cells[0].trim(), item) : item;
	const next: Record<string, unknown> = { ...(item as Record<string, unknown> | undefined) };
	const storedItems = Array.isArray(edit.stored) ? edit.stored.filter(isObject) : [];
	edit.columns.forEach((column, index) => {
		if (!changed(index)) return;
		const like = next[column] ?? storedItems.find((other) => other[column] != null)?.[column];
		next[column] = typed(row.cells[index].trim(), like);
	});
	return next;
}

/** The expected answer with the person's edits on top of the stored one. */
export function expectedFromEdits(stored: Record<string, unknown>, edits: FieldEdit[]): Record<string, unknown> {
	const expected = { ...stored };
	for (const edit of edits) {
		if (!isEdited(edit)) continue;
		if (isBlank(edit)) {
			if (edit.blank === "unscored") delete expected[edit.key];
			else expected[edit.key] = edit.type === "list" ? [] : null;
		} else if (edit.type === "list") {
			expected[edit.key] = filledRows(edit).map((row) => listItem(row, edit));
		} else {
			expected[edit.key] = typed(edit.text.trim(), edit.type === "number" ? 0 : edit.stored);
		}
	}
	return expected;
}

/** The person's edits on top of a newer stored answer; fields they didn't touch show the newer values. */
export function rebaseEdits(edits: FieldEdit[], fresh: FieldEdit[]): FieldEdit[] {
	return fresh.map((field) => {
		const mine = edits.find((edit) => edit.name === field.name);
		return mine && isEdited(mine) ? { ...field, text: mine.text, rows: mine.rows, columns: mine.columns, blank: mine.blank } : field;
	});
}

/** Why the scorer can't read a value as the field's type, or null. It then compares the value as text. */
export function fieldProblem(edit: FieldEdit): string | null {
	if (isBlank(edit)) return null;
	if (edit.type === "date" && dateCandidates(edit.text).size === 0) return "This isn't a date benchmarks can read. Use a form like 2026-03-31.";
	if (edit.type === "money" && toNumber(edit.text, true) === null) return "This isn't an amount benchmarks can read. Use a form like 12.50.";
	if (edit.type === "number" && toNumber(edit.text, false) === null) return "This isn't a number benchmarks can read.";
	return null;
}

/** Where to go after saving: the next unreviewed record after `index`, wrapping round; null when none is left. */
export function nextToReview(cases: ReadonlyArray<{ reviewed?: boolean }>, index: number): number | null {
	for (let step = 1; step <= cases.length; step++) {
		const candidate = (index + step) % cases.length;
		if (cases[candidate].reviewed === false) return candidate;
	}
	return null;
}
