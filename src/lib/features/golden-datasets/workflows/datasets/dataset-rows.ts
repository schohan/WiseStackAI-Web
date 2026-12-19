/**
 * Turns an uploaded dataset file (CSV, JSON or JSONL) into checked cases. The upload form previews a
 * file with this and the API saves with it, so both read a file the same way.
 * Keep it free of database, storage and Node imports: it runs in the browser.
 */
import { parseCaseFiles } from "../case-files/case-file-refs";
import { DatasetProfileError, profileSamples } from "./dataset-profile";
import { detectDialect, dialectCell, importDialectRows } from "./dialect-import";
import {
  DATASET_QUESTION_TYPES,
  DatasetFormatError,
  GOLDEN_DATASET_CASE_KINDS,
  type DatasetFormat,
  type DatasetImportSource,
  type DatasetQuestionType,
  type DatasetToolRef,
  type DatasetTurn,
  type ExpectedAssertion,
  type FrozenObservation,
  type GoldenDatasetCaseKind,
  type GoldenDatasetSample,
  type JsonObject,
  type JsonValue,
} from "./golden-dataset.schema";

interface FileRows {
  rows: unknown[];
  /** Where a row is in the file, for error messages. */
  label: (index: number) => string;
}

export function parseSamples(
  data: unknown,
  format: DatasetFormat,
  source?: DatasetImportSource,
): GoldenDatasetSample[] {
  return samplesFromRows(readRows(data, format, source), source);
}

/**
 * Reads a file a person chose. `contents` is what they said it holds; without it, a file of logged
 * requests (questions with the chunks a retriever returned, and no reference answer) is recognised.
 */
export function readDatasetFile(
  text: string,
  format: DatasetFormat,
  contents?: "cases" | "production_logs",
): { samples: GoldenDatasetSample[]; productionLogs: boolean } {
  let data: unknown = text;
  if (format === "json") {
    try {
      data = JSON.parse(withoutByteOrderMark(text));
    } catch (error) {
      throw new DatasetFormatError(`This isn't valid JSON: ${error instanceof Error ? error.message : "it can't be read"}`);
    }
  }
  const productionLogs = contents ? contents === "production_logs" : looksLikeProductionLogs(readRows(data, format).rows);
  const source = productionLogs ? "production_logs" : undefined;
  return { samples: samplesFromRows(readRows(data, format, source), source), productionLogs };
}

/** True when the case expects nothing, so scores that compare with an answer skip it. */
export function hasNoExpectedAnswer(sample: Pick<GoldenDatasetSample, "expected">): boolean {
  return sample.expected.type === "contains" && Array.isArray(sample.expected.value) && sample.expected.value.length === 0;
}

function looksLikeProductionLogs(rows: unknown[]): boolean {
  const row = rows[0];
  if (!isPlainObject(row)) return false;
  const hasAny = (...names: string[]) => names.some((name) => name in row);
  return (
    hasAny("query", "question") &&
    hasAny("retrieved_chunks", "chunks", "contexts") &&
    !hasAny("reference", "expected_answer", "ground_truth", "expected_output", "expectedOutput")
  );
}

function withoutByteOrderMark(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function readRows(data: unknown, format: DatasetFormat, source?: DatasetImportSource): FileRows {
  if (format === "json") {
    if (!Array.isArray(data)) throw new DatasetFormatError("The file must be a list of records: [ … ]");
    return { rows: data, label: (index) => `JSON row ${index + 1}` };
  }
  if (format !== "jsonl" && format !== "csv") throw new DatasetFormatError(`Unsupported format: ${String(format)}`);
  if (typeof data !== "string") throw new DatasetFormatError(`${format.toUpperCase()} data must be a string`);
  const text = withoutByteOrderMark(data);
  return format === "csv" ? readCsvRows(text, source) : readJsonlRows(text);
}

function readJsonlRows(text: string): FileRows {
  const rows: unknown[] = [];
  const lineNumbers: number[] = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (line.trim() === "") continue;
    try {
      rows.push(JSON.parse(line));
      lineNumbers.push(index + 1);
    } catch {
      throw new DatasetFormatError(`JSONL line ${index + 1}: invalid JSON`);
    }
  }
  return { rows, label: (index) => `JSONL line ${lineNumbers[index]}` };
}

/** Columns of a file in the typed shape, whose other cells hold JSON. */
const TYPED_COLUMNS = new Set(["id", "kind", "input", "context", "expected", "environment", "metadata", "tags", "sourceFile"]);
const TYPED_REQUIRED = ["id", "kind", "input", "expected", "environment", "metadata", "tags"];
/** Plain columns are found however they are capitalised or spaced: "Expected Output" is `expectedOutput`. */
const PLAIN_COLUMNS = new Map(
  ["id", "kind", "input", "expectedOutput", "evaluationCriteria", "tags"].map((name) => [name.toLowerCase(), name]),
);

function plainColumn(column: string): string {
  return PLAIN_COLUMNS.get(column.toLowerCase().replace(/[\s_-]/g, "")) ?? column;
}

function readCsvRows(text: string, source?: DatasetImportSource): FileRows {
  const [first, ...dataRows] = parseCsv(text);
  if (!first || dataRows.length === 0) {
    throw new DatasetFormatError("CSV must have a header row and at least one data row");
  }
  const header = first.map((value) => value.trim());
  const typed =
    !source && header.every((column) => TYPED_COLUMNS.has(column)) && header.includes("kind") && header.includes("expected");
  const columns = typed ? header : header.map(plainColumn);
  const repeated = columns.find((column, index) => columns.indexOf(column) !== index);
  if (repeated) throw new DatasetFormatError(`CSV has two "${repeated}" columns. Keep one.`);
  if (typed) {
    const missing = TYPED_REQUIRED.find((column) => !columns.includes(column));
    if (missing) throw new DatasetFormatError(`CSV header is missing required "${missing}" column`);
  }

  const label = (index: number) => `CSV row ${index + 2}`;
  const rows = dataRows.map((cells, index) => {
    if (cells.length !== columns.length) {
      const hint = cells.length > columns.length ? " Put text that contains a comma in double quotes." : "";
      throw new DatasetFormatError(`${label(index)}: expected ${columns.length} columns, found ${cells.length}.${hint}`);
    }
    return Object.fromEntries(
      columns.flatMap((column, columnIndex) => {
        const cell = cells[columnIndex] ?? "";
        if (!typed) return [[column, dialectCell(column, cell)]];
        if (column === "context" && cell.trim() === "") return [];
        return [[column, typedCell(column, cell, label(index))]];
      }),
    );
  });
  return { rows, label };
}

function typedCell(column: string, cell: string, row: string): unknown {
  if (column === "id" || column === "kind" || column === "sourceFile") return cell;
  try {
    return JSON.parse(cell);
  } catch {
    throw new DatasetFormatError(`${row}: "${column}" must contain valid JSON`);
  }
}

/** Splits CSV text into rows of cells: quoted cells may hold commas, line breaks and doubled quotes. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let state: "plain" | "quoted" | "closed" = "plain";
  const endCell = () => {
    row.push(cell);
    cell = "";
    state = "plain";
  };
  const endRow = () => {
    endCell();
    if (row.some((value) => value !== "")) rows.push(row);
    row = [];
  };
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;
    if (state === "quoted") {
      if (char !== '"') cell += char;
      else if (text[index + 1] === '"') {
        cell += '"';
        index++;
      } else state = "closed";
    } else if (char === ",") endCell();
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index++;
      endRow();
    } else if (state === "closed") {
      if (char.trim() !== "") throw new DatasetFormatError(`CSV row ${rows.length + 1}: text after a closing quote. Write a quote inside a cell as "".`);
    } else if (char === '"' && cell.trim() === "") {
      cell = "";
      state = "quoted";
    } else cell += char;
  }
  if (state === "quoted") throw new DatasetFormatError(`CSV row ${rows.length + 1}: a double quote is opened but never closed`);
  endRow();
  return rows;
}

function samplesFromRows({ rows, label }: FileRows, source?: DatasetImportSource): GoldenDatasetSample[] {
  const dialect = source ?? detectDialect(rows);
  if (dialect === "production_logs") return importDialectRows(rows, dialect, label);
  if (dialect === "deepeval" || dialect === "ragas") {
    const imported = importDialectRows(rows, dialect, label);
    return validateRows(imported, label);
  }
  if (dialect === null) refuseUnknownColumns(rows);
  const samples = validateRows(rows, label);
  try {
    profileSamples(samples);
  } catch (error) {
    throw new DatasetFormatError(error instanceof DatasetProfileError ? error.message : "invalid dataset");
  }
  return samples;
}

/** Rows in none of the shapes we read: say which columns are there and which are needed. */
function refuseUnknownColumns(rows: unknown[]): void {
  const row = rows[0];
  if (!isPlainObject(row) || "kind" in row || ("id" in row && "expected" in row)) return;
  const names = Object.keys(row);
  const separator = names.length === 1 && /[;\t]/.test(names[0]!) ? " Separate columns with commas." : "";
  throw new DatasetFormatError(
    `Each record needs "input" and "expectedOutput". This file has: ${names.slice(0, 8).join(", ") || "nothing"}.${separator}`,
  );
}

function validateRows(rows: unknown[], label: (index: number) => string): GoldenDatasetSample[] {
  if (rows.length === 0) throw new DatasetFormatError("Dataset must contain at least one test case");
  const ids = new Set<string>();
  return rows.map((row, index) => {
    try {
      const sample = validateSample(row);
      if (ids.has(sample.id)) throw new Error(`duplicate id "${sample.id}"`);
      ids.add(sample.id);
      return sample;
    } catch (error) {
      const detail = error instanceof Error ? error.message : "invalid test case";
      throw new DatasetFormatError(`${label(index)}: ${detail}`);
    }
  });
}

function validateSample(value: unknown): GoldenDatasetSample {
  if (!isPlainObject(value)) throw new Error("must be an object");
  const allowed = new Set([
    "id", "kind", "input", "context", "expected", "environment", "metadata", "tags", "sourceFile",
    "scenario", "reference", "referenceContexts", "expectedTools", "expectedOutcome", "expectedLabels",
    "rubric", "answerable", "questionType", "sourceDialect", "observation", "files", "reviewed",
  ]);
  for (const key of Object.keys(value)) if (!allowed.has(key)) throw new Error(`unknown field "${key}"`);
  const required = ["id", "kind", "input", "expected", "environment", "metadata", "tags"];
  for (const key of required) if (!(key in value)) throw new Error(`missing required field "${key}"`);
  if (typeof value.id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(value.id)) {
    throw new Error('"id" must be a stable identifier using letters, numbers, ".", "_", ":", or "-"');
  }
  if (!GOLDEN_DATASET_CASE_KINDS.includes(value.kind as GoldenDatasetCaseKind)) {
    throw new Error(`"kind" must be one of ${GOLDEN_DATASET_CASE_KINDS.join(", ")}`);
  }
  if (!isJsonValue(value.input)) throw new Error('"input" must be JSON-safe');
  if (value.context !== undefined && !isJsonValue(value.context)) throw new Error('"context" must be JSON-safe');
  if (!isPlainObject(value.environment) || !isJsonValue(value.environment)) throw new Error('"environment" must be a JSON object');
  if (!isPlainObject(value.metadata) || !isJsonValue(value.metadata)) throw new Error('"metadata" must be a JSON object');
  if (!Array.isArray(value.tags) || !value.tags.every((tag) => typeof tag === "string" && tag.trim() !== "")) throw new Error('"tags" must be an array of non-empty strings');
  if (value.sourceFile !== undefined && (typeof value.sourceFile !== "string" || value.sourceFile.trim() === "")) throw new Error('"sourceFile" must be a non-empty string');
  if (value.kind === "retrieval") validateRetrievalCase(value);
  const optional = optionalSampleFields(value);
  return {
    id: value.id,
    kind: value.kind as GoldenDatasetCaseKind,
    input: value.input as JsonValue,
    ...(value.context !== undefined ? { context: value.context as JsonValue } : {}),
    expected: validateExpected(value.expected),
    environment: value.environment as JsonObject,
    metadata: value.metadata as JsonObject,
    tags: value.tags,
    ...(value.sourceFile !== undefined ? { sourceFile: value.sourceFile } : {}),
    ...optional,
  };
}

/** Same rules the runner applies (dataset_normalizer.py), so a bad file fails on import, not mid-run. */
function validateRetrievalCase(value: Record<string, unknown>): void {
  const input = value.input;
  if (!isPlainObject(input) || typeof input.query !== "string" || !input.query.trim()) {
    throw new Error('a retrieval case needs "input.query"');
  }
  const context = value.context;
  const corpus = isPlainObject(context) ? context.corpus : undefined;
  if (!Array.isArray(corpus) || corpus.length === 0) throw new Error('a retrieval case needs "context.corpus" documents');
  const ids = new Set<string>();
  for (const document of corpus) {
    const id = isPlainObject(document) ? document.id : undefined;
    const text = isPlainObject(document) ? document.text : undefined;
    if (typeof id !== "string" || !id || typeof text !== "string" || !text.trim()) {
      throw new Error('each "context.corpus" document needs an "id" and "text"');
    }
    if (ids.has(id)) throw new Error(`corpus document id "${id}" is repeated`);
    ids.add(id);
  }
  const expected = value.expected;
  const expectedValue = isPlainObject(expected) && expected.type === "equals" ? expected.value : undefined;
  const relevant = isPlainObject(expectedValue) ? expectedValue.relevant_ids : undefined;
  if (!Array.isArray(relevant) || relevant.length === 0 || !relevant.every((id) => typeof id === "string" && ids.has(id))) {
    throw new Error('a retrieval case expects { "type": "equals", "value": { "relevant_ids": [...] } } using corpus ids');
  }
}

function optionalSampleFields(value: Record<string, unknown>): Partial<GoldenDatasetSample> {
  const extra: Partial<GoldenDatasetSample> = {};
  if (value.scenario !== undefined) {
    if (typeof value.scenario !== "string" || !value.scenario.trim()) throw new Error('"scenario" must be a non-empty string');
    extra.scenario = value.scenario;
  }
  if (value.reference !== undefined) {
    if (typeof value.reference !== "string" || !value.reference.trim()) throw new Error('"reference" must be a non-empty string');
    extra.reference = value.reference;
  }
  if (value.referenceContexts !== undefined) {
    if (!Array.isArray(value.referenceContexts) || !value.referenceContexts.every((item) => typeof item === "string")) {
      throw new Error('"referenceContexts" must be an array of strings');
    }
    extra.referenceContexts = value.referenceContexts;
  }
  if (value.expectedTools !== undefined) extra.expectedTools = validateTools(value.expectedTools);
  if (value.expectedOutcome !== undefined) {
    if (typeof value.expectedOutcome !== "string" || !value.expectedOutcome.trim()) throw new Error('"expectedOutcome" must be a non-empty string');
    extra.expectedOutcome = value.expectedOutcome;
  }
  if (value.expectedLabels !== undefined) {
    if (!isPlainObject(value.expectedLabels) || !Object.values(value.expectedLabels).every((item) => typeof item === "string")) {
      throw new Error('"expectedLabels" must be an object of strings');
    }
    extra.expectedLabels = value.expectedLabels as Record<string, string>;
  }
  if (value.rubric !== undefined) {
    if (typeof value.rubric !== "string" || !value.rubric.trim()) throw new Error('"rubric" must be a non-empty string');
    extra.rubric = value.rubric;
  }
  if (value.answerable !== undefined) {
    if (typeof value.answerable !== "boolean") throw new Error('"answerable" must be a boolean');
    extra.answerable = value.answerable;
  }
  if (value.questionType !== undefined) {
    if (!DATASET_QUESTION_TYPES.includes(value.questionType as DatasetQuestionType)) {
      throw new Error(`"questionType" must be one of ${DATASET_QUESTION_TYPES.join(", ")}`);
    }
    extra.questionType = value.questionType as DatasetQuestionType;
  }
  if (value.sourceDialect !== undefined) {
    if (value.sourceDialect !== "wisestack" && value.sourceDialect !== "deepeval" && value.sourceDialect !== "ragas") {
      throw new Error('"sourceDialect" must be wisestack, deepeval, or ragas');
    }
    extra.sourceDialect = value.sourceDialect;
  }
  if (value.observation !== undefined) extra.observation = validateObservation(value.observation);
  if (value.files !== undefined) {
    const files = parseCaseFiles(value.files);
    if ("error" in files) throw new Error(files.error);
    if (files.length > 0) extra.files = files;
  }
  if (value.reviewed !== undefined) {
    if (typeof value.reviewed !== "boolean") throw new Error('"reviewed" must be a boolean');
    if (!value.reviewed) extra.reviewed = false;
  }
  return extra;
}

function validateTools(value: unknown): DatasetToolRef[] {
  if (!Array.isArray(value) || value.length === 0) throw new Error('"expectedTools" must be a non-empty array');
  return value.map((item) => {
    if (!isPlainObject(item) || typeof item.name !== "string" || !item.name.trim()) {
      throw new Error('"expectedTools" entries need a name');
    }
    return {
      name: item.name,
      ...(item.arguments !== undefined && isPlainObject(item.arguments)
        ? { arguments: item.arguments as JsonObject }
        : {}),
    };
  });
}

function validateObservation(value: unknown): FrozenObservation {
  if (!isPlainObject(value)) throw new Error('"observation" must be an object');
  const observation: FrozenObservation = {};
  if (value.response !== undefined) {
    if (typeof value.response !== "string") throw new Error('"observation.response" must be a string');
    observation.response = value.response;
  }
  if (value.retrievedContexts !== undefined) {
    if (!Array.isArray(value.retrievedContexts) || !value.retrievedContexts.every((item) => typeof item === "string")) {
      throw new Error('"observation.retrievedContexts" must be an array of strings');
    }
    observation.retrievedContexts = value.retrievedContexts;
  }
  if (value.toolsCalled !== undefined) observation.toolsCalled = validateTools(value.toolsCalled);
  if (value.turns !== undefined) {
    if (!Array.isArray(value.turns)) throw new Error('"observation.turns" must be an array');
    observation.turns = value.turns.map((turn) => {
      if (!isPlainObject(turn) || typeof turn.role !== "string" || typeof turn.content !== "string") {
        throw new Error('"observation.turns" entries need role and content');
      }
      return { role: turn.role, content: turn.content } satisfies DatasetTurn;
    });
  }
  return observation;
}

function validateExpected(value: unknown): ExpectedAssertion {
  if (!isPlainObject(value) || typeof value.type !== "string") throw new Error('"expected" must be an assertion object with a type');
  if (value.type === "equals" && isJsonValue(value.value) && Object.keys(value).length === 2) return { type: "equals", value: value.value };
  if (value.type === "contains" && (typeof value.value === "string" || (Array.isArray(value.value) && value.value.every((item) => typeof item === "string"))) && Object.keys(value).length === 2) return { type: "contains", value: value.value };
  if (value.type === "matches" && typeof value.pattern === "string" && value.pattern !== "" && (value.flags === undefined || typeof value.flags === "string") && Object.keys(value).every((key) => ["type", "pattern", "flags"].includes(key))) {
    try { new RegExp(value.pattern, value.flags); } catch { throw new Error('"expected" matches assertion has an invalid regular expression'); }
    return value.flags === undefined ? { type: "matches", pattern: value.pattern } : { type: "matches", pattern: value.pattern, flags: value.flags };
  }
  if (value.type === "json_schema" && isPlainObject(value.schema) && isJsonValue(value.schema) && Object.keys(value).length === 2) return { type: "json_schema", schema: value.schema };
  throw new Error('"expected" must be a valid equals, contains, matches, or json_schema assertion');
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

export function isJsonValue(value: unknown, ancestors = new Set<object>()): value is JsonValue {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "object" || value === null) return false;
  if (ancestors.has(value)) return false;
  ancestors.add(value);
  const values = Array.isArray(value)
    ? value
    : isPlainObject(value)
      ? Object.values(value)
      : null;
  const valid = values !== null && values.every((item) => isJsonValue(item, ancestors));
  ancestors.delete(value);
  return valid;
}
