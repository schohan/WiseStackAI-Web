import { DatasetFormatError, GOLDEN_DATASET_CASE_KINDS, type DatasetToolRef, type ExpectedAssertion, type FrozenObservation, type GoldenDatasetSample, type JsonObject, type JsonValue } from "./golden-dataset.schema";
import { profileSamples } from "./dataset-profile";

type Row = Record<string, unknown>;

function isRow(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function asStringList(value: unknown): string[] | undefined {
  if (typeof value === "string" && value.trim()) {
    return value.split("|").map((item) => item.trim()).filter(Boolean);
  }
  if (!Array.isArray(value)) return undefined;
  const items = value.map(asString).filter((item): item is string => Boolean(item));
  return items.length ? items : undefined;
}

function asObject(value: unknown): Row | undefined {
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value) as unknown;
      return isRow(parsed) ? parsed : undefined;
    } catch {
      return undefined;
    }
  }
  return isRow(value) ? value : undefined;
}

function tools(value: unknown): DatasetToolRef[] | undefined {
  const rows = Array.isArray(value) ? value : undefined;
  if (!rows) return undefined;
  const parsed: DatasetToolRef[] = [];
  for (const row of rows) {
    const object = asObject(row);
    if (!object) continue;
    const name = asString(object.name) ?? asString(object.tool_name);
    if (!name) continue;
    const args = object.arguments ?? object.args;
    parsed.push({
      name,
      ...(isRow(args) ? { arguments: args as JsonObject } : {}),
    });
  }
  return parsed.length ? parsed : undefined;
}

function labels(value: unknown): Record<string, string> | undefined {
  const object = asObject(value);
  if (!object) return undefined;
  const entries = Object.entries(object).filter((entry): entry is [string, string] => typeof entry[1] === "string");
  return entries.length ? Object.fromEntries(entries) : undefined;
}

function equalsAssertion(value: JsonValue): ExpectedAssertion {
  return { type: "equals", value };
}

/**
 * What a row without an expected answer expects: nothing. The question must never stand in for the
 * answer; scores that compare with a reference skip the case.
 */
function expectedOrNone(value: JsonValue | undefined): ExpectedAssertion {
  return value === undefined ? { type: "contains", value: [] } : equalsAssertion(value);
}

/** Text as it is, numbers and JSON as they are, and undefined for an empty cell. */
function jsonValue(value: unknown): JsonValue | undefined {
  return typeof value === "string" ? asString(value) : value === null ? undefined : (value as JsonValue | undefined);
}

function tagList(value: unknown): string[] | undefined {
  return asStringList(typeof value === "string" ? value.replaceAll(";", "|") : value);
}

/** The row's own `kind`, when it names one. */
function kindOf(row: Row): GoldenDatasetSample["kind"] | undefined {
  const kind = asString(row.kind);
  if (kind === undefined) return undefined;
  const known = GOLDEN_DATASET_CASE_KINDS.find((item) => item === kind);
  if (!known) throw new Error(`"kind" must be one of ${GOLDEN_DATASET_CASE_KINDS.join(", ")}`);
  return known;
}

function canonicalKind(row: Row): boolean {
  return typeof row.kind === "string" && "expected" in row && "id" in row;
}

function observationFrom(row: Row): FrozenObservation | undefined {
  const response = asString(row.actual_output) ?? asString(row.actualOutput) ?? asString(row.response);
  const retrieved = asStringList(row.retrieval_context) ?? asStringList(row.retrievalContext) ?? asStringList(row.retrieved_contexts) ?? asStringList(row.contexts);
  const called = tools(row.tools_called ?? row.toolsCalled);
  const turns = Array.isArray(row.turns)
    ? row.turns.flatMap((turn) => {
        const object = asObject(turn);
        const role = object ? asString(object.role) : undefined;
        const content = object ? asString(object.content) : undefined;
        return role && content ? [{ role, content }] : [];
      })
    : undefined;
  if (!response && !retrieved && !called && !turns?.length) return undefined;
  return {
    ...(response ? { response } : {}),
    ...(retrieved ? { retrievedContexts: retrieved } : {}),
    ...(called ? { toolsCalled: called } : {}),
    ...(turns?.length ? { turns } : {}),
  };
}

function metadataFrom(row: Row): JsonObject {
  const metadata = asObject(row.metadata) ?? asObject(row.additional_metadata) ?? asObject(row.additionalMetadata) ?? {};
  const persona = asString(row.persona_name) ?? asString(row.persona);
  const queryStyle = asString(row.query_style);
  return {
    ...metadata,
    ...(persona ? { persona } : {}),
    ...(queryStyle ? { queryStyle } : {}),
  } as JsonObject;
}

function baseSample(index: number, row: Row, dialect: GoldenDatasetSample["sourceDialect"]): Omit<GoldenDatasetSample, "kind" | "input" | "expected"> & { id: string } {
  const tags = tagList(row.tags) ?? tagList(row.evaluationCriteria) ?? tagList(row.evaluation_criteria) ?? [];
  return {
    id: (typeof row.id === "number" ? String(row.id) : asString(row.id)) ?? `case-${index + 1}`,
    environment: (asObject(row.environment) ?? {}) as JsonObject,
    metadata: metadataFrom(row),
    tags,
    sourceDialect: dialect,
    ...(asString(row.source_file) || asString(row.sourceFile) ? { sourceFile: asString(row.source_file) ?? asString(row.sourceFile) } : {}),
  };
}

export function detectDialect(rows: unknown[]): "wisestack" | "deepeval" | "ragas" | null {
  const objects = rows.filter(isRow);
  if (objects.length === 0) return null;
  if (objects.every(canonicalKind)) return "wisestack";
  if (objects.some((row) => "scenario" in row || "expected_outcome" in row || "expectedOutcome" in row)) {
    return "deepeval";
  }
  if (objects.some((row) => "user_input" in row || "reference_contexts" in row || "reference_tool_calls" in row)) {
    return "ragas";
  }
  if (objects.some((row) => "expected_output" in row || "expectedOutput" in row || "context" in row || "expected_tools" in row)) {
    return "deepeval";
  }
  if (objects.some((row) => "query" in row || "expected_answer" in row || "ground_truth" in row)) {
    return "ragas";
  }
  return null;
}

function deepevalSample(row: Row, index: number): GoldenDatasetSample {
  const scenario = asString(row.scenario);
  const base = baseSample(index, row, "deepeval");
  const answer = jsonValue(row.expected_output) ?? jsonValue(row.expectedOutput);
  const reference = asString(answer);
  const contexts = asStringList(row.context);
  const expectedTools = tools(row.expected_tools ?? row.expectedTools);
  const expectedLabels = labels(row.expected_labels ?? row.expectedLabels);
  const expectedOutcome = asString(row.expected_outcome) ?? asString(row.expectedOutcome);
  const rubric = asString(row.rubric) ?? asString((asObject(row.expectations) ?? {}).criteria);
  const observation = observationFrom(row);
  if (scenario) {
    return {
      ...base,
      kind: "chat",
      scenario,
      input: scenario,
      expected: expectedOrNone(expectedOutcome),
      ...(expectedOutcome ? { expectedOutcome } : {}),
      ...(contexts ? { referenceContexts: contexts, context: contexts } : {}),
      ...(expectedLabels ? { expectedLabels } : {}),
      ...(rubric ? { rubric } : {}),
      ...(observation ? { observation } : {}),
    };
  }
  const input = jsonValue(row.input);
  if (input === undefined) throw new Error('missing "input" or "scenario"');
  const structured = expectedLabels !== undefined || (typeof answer === "object" && answer !== null);
  const kind = kindOf(row) ?? (expectedTools ? "agent" : contexts ? "rag" : structured ? "structured_output" : "text_generation");
  return {
    ...base,
    kind,
    input,
    expected: expectedOrNone(answer ?? expectedLabels),
    ...(reference ? { reference } : {}),
    ...(contexts ? { referenceContexts: contexts, context: contexts } : {}),
    ...(expectedTools ? { expectedTools } : {}),
    ...(expectedLabels ? { expectedLabels } : {}),
    ...(rubric ? { rubric } : {}),
    ...(observation ? { observation } : {}),
  };
}

function messageText(value: unknown): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return JSON.stringify(value);
  return value
    .map((message) => {
      const object = asObject(message);
      if (!object) return "";
      const role = asString(object.role) ?? asString(object.type) ?? "message";
      const content = asString(object.content) ?? "";
      return `${role}: ${content}`;
    })
    .filter(Boolean)
    .join("\n");
}

function ragasSample(row: Row, index: number): GoldenDatasetSample {
  const base = baseSample(index, row, "ragas");
  const userInput = row.user_input ?? row.query ?? row.question ?? row.input;
  const multi = Array.isArray(userInput);
  const inputText = multi ? messageText(userInput) : asString(userInput);
  if (!inputText) throw new Error('missing "user_input", "query", or "input"');
  const reference = asString(row.reference) ?? asString(row.expected_answer) ?? asString(row.expected_output) ?? asString(row.expectedOutput) ?? asString(row.ground_truth);
  const contexts = asStringList(row.reference_contexts);
  const expectedTools = tools(row.reference_tool_calls);
  const rubricObject = asObject(row.rubric) ?? asObject(row.rubrics);
  const rubric = rubricObject ? Object.values(rubricObject).filter((item) => typeof item === "string").join("\n") : asString(row.rubric);
  const observation = observationFrom(row);
  if (multi || expectedTools) {
    return {
      ...base,
      kind: expectedTools ? "agent" : "chat",
      input: multi ? (userInput as JsonValue) : inputText,
      ...(multi ? { scenario: inputText } : {}),
      expected: expectedOrNone(reference),
      ...(reference ? { reference, ...(expectedTools ? { expectedOutcome: reference } : {}) } : {}),
      ...(expectedTools ? { expectedTools } : {}),
      ...(contexts ? { referenceContexts: contexts, context: contexts } : {}),
      ...(rubric ? { rubric } : {}),
      ...(observation ? { observation } : {}),
    };
  }
  return {
    ...base,
    kind: contexts ? "rag" : "text_generation",
    input: inputText,
    expected: expectedOrNone(reference),
    ...(reference ? { reference } : {}),
    ...(contexts ? { referenceContexts: contexts, context: contexts } : {}),
    ...(rubric ? { rubric } : {}),
    ...(observation ? { observation } : {}),
  };
}

/**
 * One production request: the user's query, the chunks the retriever returned and, optionally,
 * the answer the production model gave. Every candidate model is asked again with the same chunks.
 */
function productionLogSample(row: Row, index: number): GoldenDatasetSample {
  const base = baseSample(index, row, "production_logs");
  const query = asString(row.query) ?? asString(row.question) ?? asString(row.user_input) ?? asString(row.input);
  if (!query) throw new Error('missing "query"');
  const chunks =
    asStringList(row.retrieved_chunks) ??
    asStringList(row.retrieved_contexts) ??
    asStringList(row.retrieval_context) ??
    asStringList(row.contexts) ??
    asStringList(row.chunks) ??
    asStringList(row.context);
  if (!chunks) throw new Error('missing "retrieved_chunks"');
  const answer = asString(row.answer) ?? asString(row.response) ?? asString(row.output) ?? asString(row.actual_output);
  const reference = asString(row.reference) ?? asString(row.expected_answer) ?? asString(row.ground_truth);
  return {
    ...base,
    kind: "rag",
    input: query,
    context: chunks,
    // Logs rarely carry a reference answer.
    expected: expectedOrNone(reference),
    ...(reference ? { reference } : {}),
    observation: { retrievedContexts: chunks, ...(answer ? { response: answer } : {}) },
  };
}

export type ImportDialect = "deepeval" | "ragas" | "production_logs";

const DIALECT_SAMPLE: Record<ImportDialect, (row: Row, index: number) => GoldenDatasetSample> = {
  deepeval: deepevalSample,
  ragas: ragasSample,
  production_logs: productionLogSample,
};

export function importDialectRows(rows: unknown[], dialect: ImportDialect, label: (index: number) => string): GoldenDatasetSample[] {
  if (rows.length === 0) throw new DatasetFormatError("Dataset must contain at least one test case");
  const samples = rows.map((row, index) => {
    if (!isRow(row)) throw new DatasetFormatError(`${label(index)}: must be an object`);
    try {
      return DIALECT_SAMPLE[dialect](row, index);
    } catch (error) {
      const detail = error instanceof Error ? error.message : "invalid row";
      throw new DatasetFormatError(`${label(index)}: ${detail}`);
    }
  });
  try {
    profileSamples(samples);
  } catch (error) {
    throw new DatasetFormatError(error instanceof Error ? error.message : "invalid dataset");
  }
  return samples;
}

/** Columns that hold text a person wrote. They stay text even when they look like JSON. */
const TEXT_COLUMNS = new Set([
  "input", "expectedOutput", "expected_output", "reference", "expected_answer", "ground_truth",
  "query", "question", "answer", "response",
]);

/** Split a non-canonical CSV cell list on `|`, leaving JSON cells intact. */
export function dialectCell(column: string, value: string): unknown {
  const trimmed = value.trim();
  if (TEXT_COLUMNS.has(column)) return trimmed;
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      return JSON.parse(trimmed) as unknown;
    } catch {
      return trimmed;
    }
  }
  if (
    ["context", "retrieval_context", "reference_contexts", "retrieved_contexts", "retrieved_chunks", "contexts", "chunks"].includes(column) &&
    trimmed.includes("|")
  ) {
    return trimmed.split("|").map((item) => item.trim()).filter(Boolean);
  }
  return trimmed;
}
