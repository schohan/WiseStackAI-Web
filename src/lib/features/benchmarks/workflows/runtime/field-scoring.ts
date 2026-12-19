/**
 * Field-by-field scoring for extraction datasets (receipts, invoices, forms).
 *
 * A dataset declares its fields once: name plus type (text, number, money, date, list). Each case
 * expects a JSON object. A model's answer is parsed as JSON and compared field by field after
 * normalizing values by type, so "$12.50" matches 12.5 and "04/03/2026" can match 2026-03-04.
 *
 * Scores per case:
 * - field_accuracy: share of declared fields the model got right.
 * - line_item_f1: mean F1 over list fields (items matched after normalizing).
 * - field:<name>: 1 or 0 for each field, so results can show accuracy per field.
 */
import { canonicalJson } from "./dataset-normalizer";

export type FieldType = "text" | "number" | "money" | "date" | "list";
const FIELD_TYPES = new Set<string>(["text", "number", "money", "date", "list"]);
export const FIELD_SCORE_PREFIX = "field:";
export const FIELD_METRICS = new Set(["field_accuracy", "line_item_f1"]);

export interface FieldSpec {
  name: string;
  type: FieldType;
}

/** Rounds like Python's `round(x, places)` closely enough for scores. */
export function roundTo(value: number, places: number): number {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

/** The dataset's field schema. Unknown types fall back to text; bad entries are skipped. */
export function parseFieldSchema(raw: unknown): FieldSpec[] {
  if (!Array.isArray(raw)) return [];
  const fields: FieldSpec[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const { name, type } = entry as Record<string, unknown>;
    if (typeof name !== "string" || !name.trim() || seen.has(name)) continue;
    seen.add(name);
    fields.push({ name, type: typeof type === "string" && FIELD_TYPES.has(type) ? (type as FieldType) : "text" });
  }
  return fields;
}

// ── JSON extraction ────────────────────────────────────────────────────

const FENCE = /```(?:json)?\s*([\s\S]*?)```/gi;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function tryParse(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

/** The first JSON object in a model answer, allowing code fences and leading prose. */
export function parseJsonObject(text: unknown): Record<string, unknown> | null {
  if (isPlainObject(text)) return text;
  if (typeof text !== "string") return null;
  const candidates = [...[...text.matchAll(FENCE)].map((match) => match[1]), text];
  for (const candidate of candidates) {
    const stripped = candidate.trim();
    let parsed = tryParse(stripped);
    if (!parsed.ok) {
      const start = stripped.indexOf("{");
      const end = stripped.lastIndexOf("}");
      if (start === -1 || end <= start) continue;
      parsed = tryParse(stripped.slice(start, end + 1));
      if (!parsed.ok) continue;
    }
    if (isPlainObject(parsed.value)) return parsed.value;
  }
  return null;
}

function lookup(obj: Record<string, unknown>, name: string): [boolean, unknown] {
  if (Object.prototype.hasOwnProperty.call(obj, name)) return [true, obj[name]];
  const lowered = name.toLowerCase();
  for (const [key, value] of Object.entries(obj)) {
    if (key.toLowerCase() === lowered) return [true, value];
  }
  return [false, undefined];
}

// ── Normalizers ────────────────────────────────────────────────────────

export function normalizeText(value: unknown): string {
  const text = typeof value === "string" ? value : value === null || value === undefined ? "" : canonicalJson(value);
  return text.toLowerCase().replace(/\s+/g, " ").trim().replace(/[.,;:]+$/, "");
}

/** The number a value reads as, or null when it has none. */
export function toNumber(value: unknown, money: boolean): number | null {
  if (typeof value === "boolean") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim();
  const negative = text.startsWith("-") || (text.startsWith("(") && text.endsWith(")"));
  let digits = text.replace(/[^0-9.,]/g, "");
  if (!digits || !/\d/.test(digits)) return null;
  if (money && digits.includes(",") && digits.includes(".")) {
    const decimal = digits.lastIndexOf(".") > digits.lastIndexOf(",") ? "." : ",";
    const thousands = decimal === "." ? "," : ".";
    digits = digits.split(thousands).join("").replace(decimal, ".");
  } else if (money && /,\d{2}$/.test(digits) && digits.split(",").length === 2) {
    digits = digits.replace(",", ".");
  } else {
    digits = digits.split(",").join("");
  }
  if (!/^\d*\.?\d*$/.test(digits)) return null;
  const number = Number(digits);
  if (!Number.isFinite(number)) return null;
  return negative ? -number : number;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const FULL_MONTHS = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];

function monthNumber(name: string): number | null {
  const lower = name.toLowerCase();
  const short = MONTHS.indexOf(lower);
  if (short !== -1) return short + 1;
  const full = FULL_MONTHS.indexOf(lower);
  return full === -1 ? null : full + 1;
}

function isoDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const NUMERIC_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/;
/** The formats Python's `strptime` list accepted: ISO-like, day-month-name, month-name-day, compact. */
const NAMED_DATES: Array<{ pattern: RegExp; parts: (m: RegExpMatchArray) => [number, number | null, number] }> = [
  { pattern: /^(\d{1,4})([-/.])(\d{1,2})\2(\d{1,2})$/, parts: (m) => [Number(m[1]), Number(m[3]), Number(m[4])] },
  { pattern: /^(\d{1,2}) ([A-Za-z]+) (\d{1,4})$/, parts: (m) => [Number(m[3]), monthNumber(m[2]), Number(m[1])] },
  { pattern: /^([A-Za-z]+) (\d{1,2}),? (\d{1,4})$/, parts: (m) => [Number(m[3]), monthNumber(m[1]), Number(m[2])] },
  { pattern: /^(\d{1,2})-([A-Za-z]+)-(\d{1,4})$/, parts: (m) => [Number(m[3]), monthNumber(m[2]), Number(m[1])] },
  { pattern: /^(\d{4})(\d{2})(\d{2})$/, parts: (m) => [Number(m[1]), Number(m[2]), Number(m[3])] },
];

/** ISO dates a value could mean. An ambiguous day/month date yields both readings. */
export function dateCandidates(value: unknown): Set<string> {
  const found = new Set<string>();
  if (typeof value !== "string") return found;
  const text = value.trim().replace(/\s+/g, " ").split(/[T ]\d{1,2}:\d{2}/)[0].trim();
  const numeric = NUMERIC_DATE.exec(text);
  if (numeric) {
    const first = Number(numeric[1]);
    const second = Number(numeric[2]);
    let year = Number(numeric[3]);
    if (year < 100) year += 2000;
    for (const [day, month] of [[first, second], [second, first]]) {
      const iso = isoDate(year, month, day);
      if (iso) found.add(iso);
    }
    return found;
  }
  for (const { pattern, parts } of NAMED_DATES) {
    const match = text.match(pattern);
    if (!match) continue;
    const [year, month, day] = parts(match);
    const iso = month === null ? null : isoDate(year, month, day);
    if (iso) found.add(iso);
  }
  return found;
}

/** Python's `f"{x:g}"`: six significant digits, trailing zeros dropped. */
function formatG(value: number): string {
  return String(Number(value.toPrecision(6)));
}

function canonicalItemValue(value: unknown): string {
  const number = toNumber(value, true);
  if (number !== null) return formatG(roundTo(number, 4));
  return normalizeText(value);
}

function canonicalItem(item: unknown): string {
  if (isPlainObject(item)) {
    const parts = Object.entries(item)
      .map(([key, value]) => [key.toLowerCase(), canonicalItemValue(value)] as [string, string])
      .sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : a[0] < b[0] ? -1 : 1));
    return JSON.stringify(parts);
  }
  return canonicalItemValue(item);
}

function counts(items: unknown[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const item of items) {
    const key = canonicalItem(item);
    out.set(key, (out.get(key) ?? 0) + 1);
  }
  return out;
}

/** F1 over list items after normalizing each item. Two empty lists score 1. */
export function listF1(expected: unknown, actual: unknown): number {
  const expectedItems = Array.isArray(expected) ? expected : [];
  const actualItems = Array.isArray(actual) ? actual : [];
  if (expectedItems.length === 0 && actualItems.length === 0) return 1;
  const want = counts(expectedItems);
  const got = counts(actualItems);
  let overlap = 0;
  for (const [key, count] of want) overlap += Math.min(count, got.get(key) ?? 0);
  if (overlap === 0) return 0;
  const precision = overlap / actualItems.length;
  const recall = overlap / expectedItems.length;
  return roundTo((2 * precision * recall) / (precision + recall), 4);
}

export function fieldMatches(type: FieldType, expected: unknown, actual: unknown): boolean {
  if (type === "list") return listF1(expected, actual) === 1;
  if (type === "number" || type === "money") {
    const money = type === "money";
    const want = toNumber(expected, money);
    const got = toNumber(actual, money);
    if (want === null || got === null) return normalizeText(expected) === normalizeText(actual);
    const places = money ? 2 : 6;
    return roundTo(want, places) === roundTo(got, places);
  }
  if (type === "date") {
    const want = dateCandidates(expected);
    const got = dateCandidates(actual);
    if (want.size > 0 && got.size > 0) return [...want].some((date) => got.has(date));
    return normalizeText(expected) === normalizeText(actual);
  }
  return normalizeText(expected) === normalizeText(actual);
}

// ── Scores ─────────────────────────────────────────────────────────────

/** Per-case field scores. Empty when the case has no expected object or no declared field. */
export function scoreFields(fields: FieldSpec[], expectedOutput: unknown, actualOutput: unknown): Record<string, number> {
  const expected = parseJsonObject(expectedOutput);
  if (fields.length === 0 || expected === null) return {};
  const actual = parseJsonObject(actualOutput) ?? {};
  const scores: Record<string, number> = {};
  const listScores: number[] = [];
  let correct = 0;
  let counted = 0;
  for (const spec of fields) {
    const [present, want] = lookup(expected, spec.name);
    if (!present) continue;
    const [, got] = lookup(actual, spec.name);
    counted += 1;
    let ok: boolean;
    if (spec.type === "list") {
      const f1 = listF1(want, got);
      listScores.push(f1);
      ok = f1 === 1;
    } else {
      ok = fieldMatches(spec.type, want, got);
    }
    if (ok) correct += 1;
    scores[`${FIELD_SCORE_PREFIX}${spec.name}`] = ok ? 1 : 0;
  }
  if (counted === 0) return {};
  scores.field_accuracy = roundTo(correct / counted, 4);
  if (listScores.length > 0) scores.line_item_f1 = roundTo(listScores.reduce((a, b) => a + b, 0) / listScores.length, 4);
  return scores;
}

/** Requested metrics plus per-field keys, so summaries carry accuracy per field. */
export function summaryScoreKeys(metrics: string[], rowScores: Record<string, number>): string[] {
  const extra = Object.keys(rowScores).filter((key) => key.startsWith(FIELD_SCORE_PREFIX) && !metrics.includes(key));
  return [...metrics, ...extra];
}
