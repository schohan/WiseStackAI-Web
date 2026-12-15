/**
 * Editing a field extraction case's expected values as plain text, one input per field.
 * Lists are one item per line; object items (line items) are their values joined by " | ",
 * in the column order the list's items already use.
 */

import type { DatasetField } from "../../lib/dataset-task-types";

export const COLUMN_SEPARATOR = " | ";

export interface FieldEdit {
	name: string;
	type: DatasetField["type"];
	text: string;
	/** Column names of a list of objects, e.g. ["name", "price"]; empty for plain lists and other types. */
	columns: string[];
}

function asText(value: unknown): string {
	if (value == null) return "";
	if (typeof value === "string") return value;
	if (typeof value === "number" || typeof value === "boolean") return String(value);
	return JSON.stringify(value);
}

function isObject(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

function columnsOf(items: unknown[]): string[] {
	const columns: string[] = [];
	for (const item of items) {
		if (!isObject(item)) continue;
		for (const key of Object.keys(item)) if (!columns.includes(key)) columns.push(key);
	}
	return columns;
}

/**
 * `knownColumns` gives list columns seen on other cases, so a list the model left empty still
 * gets "name | price" rows rather than plain lines.
 */
export function fieldEdits(expected: unknown, schema: DatasetField[], knownColumns: Record<string, string[]> = {}): FieldEdit[] {
	const values = isObject(expected) ? expected : {};
	return schema.map((field) => {
		const value = values[field.name];
		if (field.type !== "list") return { name: field.name, type: field.type, text: asText(value), columns: [] };
		const items = Array.isArray(value) ? value : value == null ? [] : [value];
		const own = columnsOf(items);
		const columns = own.length > 0 || items.length > 0 ? own : (knownColumns[field.name] ?? []);
		const text = items
			.map((item) => (isObject(item) && columns.length > 0 ? columns.map((column) => asText(item[column])).join(COLUMN_SEPARATOR) : asText(item)))
			.join("\n");
		return { name: field.name, type: field.type, text, columns };
	});
}

function parseItem(line: string, columns: string[]): unknown {
	if (columns.length === 0) return line;
	const cells = line.split("|").map((cell) => cell.trim());
	return Object.fromEntries(columns.map((column, index) => [column, cells[index] ?? ""]));
}

/** List columns per list field, from the first case whose items are objects. */
export function listColumns(cases: ReadonlyArray<{ expected?: unknown }>, schema: DatasetField[]): Record<string, string[]> {
	const found: Record<string, string[]> = {};
	for (const field of schema.filter((entry) => entry.type === "list")) {
		for (const item of cases) {
			const value = isObject(item.expected) && isObject(item.expected.value) ? item.expected.value[field.name] : undefined;
			const columns = Array.isArray(value) ? columnsOf(value) : [];
			if (columns.length > 0) {
				found[field.name] = columns;
				break;
			}
		}
	}
	return found;
}

/** The expected object from the edited text. Blank fields are left out, so they expect nothing. */
export function expectedFromEdits(edits: FieldEdit[]): Record<string, unknown> {
	const expected: Record<string, unknown> = {};
	for (const edit of edits) {
		const text = edit.text.trim();
		if (!text) continue;
		if (edit.type === "list") {
			expected[edit.name] = text
				.split("\n")
				.map((line) => line.trim())
				.filter(Boolean)
				.map((line) => parseItem(line, edit.columns));
		} else if (edit.type === "number" && /^-?\d+(\.\d+)?$/.test(text)) {
			expected[edit.name] = Number(text);
		} else {
			expected[edit.name] = text;
		}
	}
	return expected;
}

/** Where to go after saving: the next unreviewed case after `index`, wrapping round; null when none is left. */
export function nextToReview(cases: ReadonlyArray<{ reviewed?: boolean }>, index: number): number | null {
	for (let step = 1; step <= cases.length; step++) {
		const candidate = (index + step) % cases.length;
		if (cases[candidate].reviewed === false) return candidate;
	}
	return null;
}
