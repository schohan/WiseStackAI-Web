/**
 * Turns typed dataset cases (`GoldenDatasetSample`) into the records a benchmark run scores.
 * A case that breaks the shape is skipped with a warning, never guessed at.
 */

export interface ExpectedToolCall {
  toolName: string;
  arguments: Record<string, unknown>;
}

/** An image or PDF page attached to a case. The runtime reads it from storage by `fileId`. */
export interface CaseFileRef {
  name: string;
  mimeType: string;
  fileId?: string;
  url?: string;
}

export interface NormalizedRecord {
  index: number;
  input: string;
  expectedOutput: string;
  expectedTools: ExpectedToolCall[];
  id: string;
  kind: string;
  context: string[] | null;
  rawInput: unknown;
  rawExpected: Record<string, unknown>;
  rawContext: unknown;
  environment: Record<string, unknown>;
  metadata: Record<string, unknown>;
  tags: string[];
  sourceFile: string | null;
  reference: string;
  referenceContexts: string[];
  observedContexts: string[];
  expectedLabels: Record<string, string>;
  answerable: boolean | null;
  files: CaseFileRef[];
  /** Retrieval cases: candidate documents as `[id, text]`, and the ids that should rank first. */
  corpus: Array<[string, string]>;
  relevantIds: string[];
  /** Pass/fail criteria the case's answer must meet, scored by rubric_score. */
  rubric: string[];
}

export interface NormalizedDataset {
  records: NormalizedRecord[];
  warnings: string[];
}

export interface ValidationIssue {
  recordIndex: number | null;
  code: string;
  message: string;
}

/** A record with defaults, for tests and for callers that build one by hand. */
export function makeRecord(fields: Partial<NormalizedRecord> & { index: number; input: string; expectedOutput: string }): NormalizedRecord {
  return {
    expectedTools: [],
    id: "",
    kind: "",
    context: null,
    rawInput: null,
    rawExpected: {},
    rawContext: null,
    environment: {},
    metadata: {},
    tags: [],
    sourceFile: null,
    reference: "",
    referenceContexts: [],
    observedContexts: [],
    expectedLabels: {},
    answerable: null,
    files: [],
    corpus: [],
    relevantIds: [],
    rubric: [],
    ...fields,
  };
}

const CASE_KINDS = new Set(["text_generation", "chat", "rag", "structured_output", "agent", "retrieval"]);

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** JSON with keys sorted and no spaces, so equal values always print the same way. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (isObject(value)) {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortKeys(value[key])]));
  }
  return value;
}

function jsonText(value: unknown): string {
  return typeof value === "string" ? value : canonicalJson(value);
}

function isJsonValue(value: unknown): boolean {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isJsonValue);
  if (isObject(value)) return Object.values(value).every(isJsonValue);
  return false;
}

function retrievalCase(row: Record<string, unknown>): { corpus: Array<[string, string]>; relevantIds: string[] } | string {
  const query = isObject(row.input) ? row.input.query : undefined;
  if (!nonEmpty(query)) return "retrieval input must have a non-empty query";
  const documents = isObject(row.context) ? row.context.corpus : undefined;
  if (!Array.isArray(documents) || documents.length === 0) return "retrieval context must have a non-empty corpus";
  const corpus: Array<[string, string]> = [];
  for (const document of documents) {
    const id = isObject(document) ? document.id : undefined;
    const text = isObject(document) ? document.text : undefined;
    if (typeof id !== "string" || !id || !nonEmpty(text)) return "retrieval corpus documents need an id and text";
    corpus.push([id, text]);
  }
  const known = new Set(corpus.map(([id]) => id));
  if (known.size !== corpus.length) return "retrieval corpus ids must be unique";
  const expected = row.expected as Record<string, unknown>;
  const value = expected.type === "equals" ? expected.value : undefined;
  const relevant = isObject(value) ? value.relevant_ids : undefined;
  if (
    !Array.isArray(relevant) ||
    relevant.length === 0 ||
    !relevant.every((id) => typeof id === "string" && known.has(id))
  ) {
    return "retrieval expected must be an equals assertion with relevant_ids from the corpus";
  }
  return { corpus, relevantIds: relevant as string[] };
}

/** The query a RAG or chat generator should see, following Ragas `user_input`. */
export function userQueryText(record: NormalizedRecord): string {
  const raw = record.rawInput;
  if (isObject(raw)) {
    for (const key of ["query", "user_query", "user_input", "question"]) {
      if (nonEmpty(raw[key])) return raw[key] as string;
    }
  }
  if (nonEmpty(raw)) return raw;
  return record.input;
}

function chunkText(chunk: unknown): string | null {
  if (nonEmpty(chunk)) return chunk;
  if (!isObject(chunk)) return null;
  const content = chunk.content || chunk.text || chunk.context;
  if (!nonEmpty(content)) return null;
  const source = chunk.source || chunk.title || chunk.id || chunk.documentId;
  return nonEmpty(source) ? `[${source}] ${content}` : content;
}

/** The chunks a generator is given, following Ragas `retrieved_contexts` / DeepEval `retrieval_context`. */
export function retrievedContextTexts(record: NormalizedRecord): string[] {
  const raw = record.rawInput;
  if (!isObject(raw)) return [];
  const chunks = raw.retrieved_contexts ?? raw.retrieval_context;
  return stringList(chunks);
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map(chunkText).filter((text): text is string => text !== null);
}

function normalizeContext(value: unknown): string[] | null {
  if (value === undefined || value === null) return null;
  return Array.isArray(value) ? value.map(jsonText) : [jsonText(value)];
}

function expectedText(expected: Record<string, unknown>): string | null {
  switch (expected.type) {
    case "equals":
      return jsonText(expected.value);
    case "contains":
      return Array.isArray(expected.value) ? expected.value.join("\n") : String(expected.value ?? "");
    case "matches":
      return String(expected.pattern ?? "");
    case "json_schema":
      return jsonText(expected.schema);
    default:
      return null;
  }
}

function referenceContexts(row: Record<string, unknown>): string[] {
  const direct = stringList(row.referenceContexts ?? row.reference_contexts);
  if (direct.length > 0) return direct;
  const context = row.context;
  if (isObject(context)) return stringList(context.reference_contexts ?? context.referenceContexts);
  if (Array.isArray(context)) return stringList(context);
  return [];
}

const LIST_MARKER = /^\s*(?:[-*•]|\d+[.)])\s+/;
export const MAX_CRITERIA = 25;
export const MAX_CRITERION_CHARS = 300;

/** Criteria from a list of strings or one per line. Markers dropped, blanks and repeats skipped, capped. */
export function criteriaList(raw: unknown): string[] {
  const items = typeof raw === "string" ? raw.split(/\r\n|\r|\n/) : Array.isArray(raw) ? raw : [];
  const seen = new Set<string>();
  const criteria: string[] = [];
  for (const item of items) {
    if (typeof item !== "string") continue;
    const text = item.replace(LIST_MARKER, "").trim().slice(0, MAX_CRITERION_CHARS);
    if (!text || seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    criteria.push(text);
    if (criteria.length === MAX_CRITERIA) break;
  }
  return criteria;
}

function caseFiles(raw: unknown): CaseFileRef[] {
  if (!Array.isArray(raw)) return [];
  const files: CaseFileRef[] = [];
  for (const item of raw) {
    if (!isObject(item)) continue;
    const mimeType = item.mimeType ?? item.mime_type;
    const name = nonEmpty(item.name) ? item.name : "file";
    const fileId = typeof item.fileId === "string" && item.fileId ? item.fileId : undefined;
    const url = typeof item.url === "string" && item.url ? item.url : undefined;
    if ((fileId || url) && typeof mimeType === "string" && mimeType) {
      files.push({ name, mimeType, ...(fileId ? { fileId } : {}), ...(url ? { url } : {}) });
    }
  }
  return files;
}

function referenceAnswer(row: Record<string, unknown>, expected: Record<string, unknown>): string {
  if (nonEmpty(row.reference)) return row.reference;
  if (expected.type !== "equals") return "";
  const value = expected.value;
  if (typeof value === "string") return value;
  if (isObject(value) && typeof value.text === "string") return value.text;
  return "";
}

function expectedLabels(row: Record<string, unknown>): Record<string, string> {
  const raw = row.expectedLabels ?? row.expected_labels;
  if (!isObject(raw)) return {};
  const labels: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") labels[key] = pyStr(value);
  }
  return labels;
}

/** How Python's `str()` prints a scalar, so labels like `True` compare as datasets wrote them. */
function pyStr(value: string | number | boolean): string {
  if (typeof value === "boolean") return value ? "True" : "False";
  return String(value);
}

function observedContexts(row: Record<string, unknown>): string[] {
  const observation = row.observation;
  if (!isObject(observation)) return [];
  return stringList(observation.retrievedContexts ?? observation.retrieved_contexts);
}

function expectedTools(expected: Record<string, unknown>): ExpectedToolCall[] | null {
  if (expected.type !== "equals" || !isObject(expected.value)) return null;
  const rows = expected.value.expected_tools;
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const tools: ExpectedToolCall[] = [];
  for (const row of rows) {
    if (!isObject(row)) return null;
    const name = row.tool_name;
    const args = row.arguments;
    if (typeof name !== "string" || !name || !isObject(args) || !isJsonValue(args)) return null;
    tools.push({ toolName: name, arguments: args });
  }
  return tools;
}

const REQUIRED = ["id", "kind", "input", "expected", "environment", "metadata", "tags"];

function recordFromCase(index: number, row: Record<string, unknown>): NormalizedRecord | string {
  const missing = REQUIRED.filter((key) => !(key in row));
  if (missing.length > 0) return `missing required field(s): ${missing.join(", ")}`;
  const { id, kind, expected } = row;
  if (typeof id !== "string" || !id) return "id must be a non-empty string";
  if (typeof kind !== "string" || !CASE_KINDS.has(kind)) return "kind is invalid";
  if (!isJsonValue(row.input)) return "input must be JSON-safe";
  if (!isObject(expected) || typeof expected.type !== "string") return "expected must be an assertion object";
  if (!isObject(row.environment) || !isJsonValue(row.environment)) return "environment must be a JSON object";
  if (!isObject(row.metadata) || !isJsonValue(row.metadata)) return "metadata must be a JSON object";
  if (!Array.isArray(row.tags) || !row.tags.every(nonEmpty)) return "tags must be non-empty strings";
  if ("context" in row && !isJsonValue(row.context)) return "context must be JSON-safe";
  const sourceFile = row.sourceFile;
  if (sourceFile !== undefined && sourceFile !== null && !nonEmpty(sourceFile)) return "sourceFile must be a non-empty string";

  let corpus: Array<[string, string]> = [];
  let relevantIds: string[] = [];
  if (kind === "retrieval") {
    const parsed = retrievalCase(row);
    if (typeof parsed === "string") return parsed;
    ({ corpus, relevantIds } = parsed);
  }

  let tools: ExpectedToolCall[] = [];
  let expectedOutput: string;
  if (kind === "agent") {
    const parsed = expectedTools(expected);
    if (!parsed) return "agent expected must be an equals assertion with non-empty expected_tools";
    tools = parsed;
    expectedOutput = "";
  } else {
    const text = expectedText(expected);
    if (text === null) return "expected assertion is invalid";
    expectedOutput = text;
  }

  return {
    index,
    id,
    kind,
    input: jsonText(row.input),
    expectedOutput,
    expectedTools: tools,
    context: normalizeContext(row.context),
    rawInput: row.input,
    rawExpected: expected,
    rawContext: row.context ?? null,
    environment: row.environment,
    metadata: row.metadata,
    tags: row.tags as string[],
    sourceFile: (sourceFile as string | undefined) ?? null,
    reference: referenceAnswer(row, expected),
    referenceContexts: referenceContexts(row),
    observedContexts: observedContexts(row),
    expectedLabels: expectedLabels(row),
    answerable: typeof row.answerable === "boolean" ? row.answerable : null,
    files: caseFiles(row.files),
    corpus,
    relevantIds,
    rubric: criteriaList(row.rubric),
  };
}

export function normalizeDataset(raw: { samples?: unknown }): NormalizedDataset {
  const samples = raw.samples;
  if (!Array.isArray(samples)) return { records: [], warnings: ["dataset missing samples"] };
  const warnings: string[] = [];
  const records: NormalizedRecord[] = [];
  const ids = new Set<string>();
  samples.forEach((row, index) => {
    if (!isObject(row)) {
      warnings.push(`sample at index ${index} is not an object`);
      return;
    }
    const record = recordFromCase(index, row);
    if (typeof record === "string") {
      warnings.push(`sample at index ${index} ${record}`);
      return;
    }
    if (ids.has(record.id)) {
      warnings.push(`sample at index ${index} has duplicate id`);
      return;
    }
    ids.add(record.id);
    records.push(record);
  });
  return { records, warnings };
}

export function validateRecords(records: NormalizedRecord[]): ValidationIssue[] {
  return records
    .filter((record) => !record.input.trim())
    .map((record) => ({ recordIndex: record.index, code: "empty_input", message: "Record input is empty" }));
}
