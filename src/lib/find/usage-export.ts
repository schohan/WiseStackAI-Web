import { csvRows } from "../csv";

/**
 * Production usage a person enters: totals typed in, or added up from the CSV a provider's usage page
 * exports. It runs in the browser, so the file is never uploaded.
 *
 * Providers don't document their column names and change them, so columns are recognised by what the
 * name says, and the form shows the totals for the person to check before they are used.
 */

/** Totals over some days. Null: not given, or not in the file. */
export interface UsageTotals {
	requests: number | null;
	inputTokens: number | null;
	outputTokens: number | null;
	days: number | null;
}

export interface UsageFile extends UsageTotals {
	rows: number;
	/** The columns each total was added up from, as the file names them. */
	columns: { requests: string[]; inputTokens: string[]; outputTokens: string[] };
}

export interface MonthlyUsage {
	requestsPerMonth: number;
	inputTokensPerRequest: number | null;
	outputTokensPerRequest: number | null;
}

export class UsageFileError extends Error {}

const DAY_MS = 86_400_000;

/** "Usage: Input Tokens" → "input_tokens"; prefixes that only say "this is a count" are dropped. */
function plainName(header: string): string {
	return header
		.replace(/^\uFEFF/, "")
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "_")
		.replace(/^_+|_+$/g, "")
		.replace(/^(?:(?:usage|total|num|number_of|n|sum)_)+/, "");
}

const REQUESTS = new Set(["requests", "request_count", "requests_count", "model_requests", "api_requests", "requests_total"]);
/** In a log with one row per request, each row is one. */
const REQUEST_IDS = new Set(["generation_id", "request_id"]);
const INPUT = new Set(["input_tokens", "prompt_tokens", "tokens_prompt", "tokens_input", "context_tokens"]);
const OUTPUT = new Set(["output_tokens", "completion_tokens", "tokens_completion", "tokens_output", "generated_tokens"]);
const STARTS = new Set(["date", "day", "date_utc", "usage_date", "created_at", "start_time_iso", "start_time", "start_date", "starting_at", "timestamp"]);
const ENDS = new Set(["end_time_iso", "end_time", "end_date", "ending_at"]);

/** Which columns add up to the input tokens, without counting cached tokens twice. */
function inputColumns(names: string[]): number[] {
	const total = names.findIndex((name) => INPUT.has(name));
	// "cache_read_input_tokens" beside "input_tokens" is counted apart from it; "input_cached_tokens" is part of it.
	const apart = pick(names, (name) => /^cache_(?:read|creation|write)_input_tokens$/.test(name));
	if (total !== -1) return [total, ...apart];
	const parts = pick(names, (name) => /(?:input|prompt)/.test(name) && /token/.test(name) && /cache/.test(name) && !/(?:audio|image|text)/.test(name));
	// Cache writes may be listed as a whole and again by how long they last.
	const byDuration = parts.filter((index) => /_(?:5m|1h)(?:_|$)/.test(names[index]!));
	const wholeWrites = parts.some((index) => !byDuration.includes(index) && /(?:write|creation)/.test(names[index]!));
	return wholeWrites ? parts.filter((index) => !byDuration.includes(index)) : parts;
}

function pick(names: string[], matches: (name: string) => boolean): number[] {
	return names.flatMap((name, index) => (matches(name) ? [index] : []));
}

function amount(cell: string | undefined, column: string, row: number): number {
	const text = (cell ?? "").trim();
	if (text === "") return 0;
	const value = Number(/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(text) ? text.replaceAll(",", "") : text);
	if (!Number.isFinite(value) || value < 0) throw new UsageFileError(`Row ${row}: "${text.slice(0, 40)}" in ${column} isn't a number of requests or tokens.`);
	return value;
}

/** Milliseconds, from an ISO date or a Unix time. Null for forms like 03/04/2026, where the day and month can't be told apart. */
function time(cell: string | undefined): number | null {
	const text = (cell ?? "").trim();
	if (/^\d{10}$/.test(text)) return Number(text) * 1000;
	if (/^\d{13}$/.test(text)) return Number(text);
	const iso = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(text);
	if (!iso) return null;
	const value = Date.parse(`${iso[1]}T${iso[2] ?? "00:00"}Z`);
	return Number.isNaN(value) ? null : value;
}

/**
 * How many days the rows cover. Null when that can't be told: no dates, only one, or gaps of a week
 * or more, which look like weekly or monthly rows whose length the file doesn't say.
 */
function daysCovered(rows: string[][], start: number, end: number): number | null {
	if (start === -1) return null;
	const starts = rows.map((row) => time(row[start]));
	if (starts.some((value) => value === null)) return null;
	const days = [...new Set((starts as number[]).map((value) => Math.floor(value / DAY_MS)))].sort((a, b) => a - b);
	const ends = end === -1 ? [] : rows.map((row) => time(row[end]));
	if (ends.length > 0 && ends.every((value) => value !== null)) {
		const span = Math.ceil((ends as number[]).reduce((a, b) => Math.max(a, b)) / DAY_MS) - days[0]!;
		// A log's end times can equal its starts; a span shorter than the start days is no use.
		if (span >= days.length && span > 1) return span;
	}
	if (days.length < 2 || days.some((day, index) => index > 0 && day - days[index - 1]! >= 7)) return null;
	return days.at(-1)! - days[0]! + 1;
}

export function readUsageCsv(text: string): UsageFile {
	const [header, ...body] = csvRows(text);
	const rows = body.filter((row) => !/^(?:grand )?totals?$/i.test((row[0] ?? "").trim()));
	if (!header || rows.length === 0) throw new UsageFileError("This file has no usage rows. Choose the CSV your provider's usage page exports.");
	const names = header.map(plainName);
	const first = (known: Set<string>) => names.findIndex((name) => known.has(name));
	const requests = first(REQUESTS);
	const input = inputColumns(names);
	const output = first(OUTPUT);
	if (requests === -1 && input.length === 0 && output === -1) {
		throw new UsageFileError("No request or token columns found. Choose a usage export, not a cost or invoice export.");
	}
	const sum = (columns: number[]) =>
		columns.length === 0
			? null
			: rows.reduce((total, row, index) => total + columns.reduce((part, column) => part + amount(row[column], header[column]!, index + 2), 0), 0);
	const id = first(REQUEST_IDS);
	const label = (columns: number[]) => columns.map((column) => header[column]!.replace(/^\uFEFF/, "").trim());
	return {
		requests: requests !== -1 ? sum([requests]) : id !== -1 ? new Set(rows.map((row) => row[id])).size : null,
		inputTokens: sum(input),
		outputTokens: sum(output === -1 ? [] : [output]),
		days: daysCovered(rows, first(STARTS), first(ENDS)),
		rows: rows.length,
		columns: { requests: label(requests !== -1 ? [requests] : id !== -1 ? [id] : []), inputTokens: label(input), outputTokens: label(output === -1 ? [] : [output]) },
	};
}

/** A month's worth of the totals. 28 to 31 days is already a month; anything else is scaled to 30. Null until there is enough to go on. */
export function monthlyUsage({ requests, inputTokens, outputTokens, days }: UsageTotals): MonthlyUsage | null {
	if (!requests || requests < 0 || !days || days < 1) return null;
	const each = (tokens: number | null) => (tokens === null ? null : Math.round(tokens / requests));
	return {
		requestsPerMonth: days >= 28 && days <= 31 ? requests : Math.round((requests / days) * 30),
		inputTokensPerRequest: each(inputTokens),
		outputTokensPerRequest: each(outputTokens),
	};
}
