import { ChatError, type ContentPart } from "../../../../modules/inference/chat-completion";
import type { DatasetField } from "../../../../dataset-task-types";
import { extractDocumentText } from "./document-text";
import type { GoldenSynthesisJobDocument } from "./golden-synthesis.schema";
import {
  assembleContext,
  chunkText,
  planTasks,
  questionMix,
  seededRng,
  taskPrompt,
} from "./qa-cases";
import { UNANSWERABLE_REFERENCE } from "./review-edits";
import type { SynthesisDraft } from "./synthesis-draft";
import {
  DEFAULT_EXTRACTION_PROMPT,
  ModelReplyError,
  casePrompt,
  contextPrompt,
  criteriaPrompt,
  mockCases,
  mockCriteria,
  mockFields,
  parseCases,
  parseCriteria,
  parseFields,
  parseGoldens,
  parseTaskGoldens,
  prefillPrompt,
} from "./synthesis-prompts";

export const SYNTHESIS_MAX_ATTEMPTS = 3;
/** Images read at the same time. */
export const IMAGES_AT_ONCE = 4;
/** Wait before asking a busy provider again; doubles each time. */
const RETRY_DELAY_MS = 500;
/** Sections each document gets in a mock run; mock runs don't read the files. */
export const MOCK_CHUNKS_PER_DOCUMENT = 8;
const DEFAULT_CASE_COUNT = 3;

export interface SourceDocument {
  id: string;
  name: string;
  mimeType: string;
}

/** Sends one prompt to the synthesis model and returns its reply. Throws `ChatError`. */
export type Complete = (
  prompt: string,
  options: { temperature?: number; attachments?: ContentPart[]; signal: AbortSignal },
) => Promise<string>;

export interface SynthesisDeps {
  /** Absent in a mock run. */
  complete?: Complete;
  readDocument(document: SourceDocument): Promise<Buffer>;
  onProgress(status: "parsing" | "generating", progress: number): Promise<void>;
  signal: AbortSignal;
}

export type SynthesisResult = { draftCriteria: string[] } | { draftSamples: SynthesisDraft[] };

/** A failure the user should read, such as a document with no text. */
export class SynthesisError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SynthesisError";
  }
}

type SynthesisJob = Pick<
  GoldenSynthesisJobDocument,
  | "_id"
  | "mode"
  | "options"
  | "contexts"
  | "fieldSchema"
  | "extractionPrompt"
  | "criteriaDescription"
  | "taskLabel"
  | "casePrompt"
  | "caseContext"
  | "caseCount"
  | "caseExisting"
>;

/** Runs one synthesis job and returns its drafts. Mock when `deps.complete` is absent. */
export async function runSynthesis(
  job: SynthesisJob,
  documents: SourceDocument[],
  deps: SynthesisDeps,
): Promise<SynthesisResult> {
  switch (job.mode) {
    case "draft_criteria":
      return { draftCriteria: await draftCriteria(job, deps) };
    case "draft_cases":
      return { draftSamples: await draftCases(job, deps) };
    case "from_images":
      return { draftSamples: await prefillImages(job, documents, deps) };
    default:
      return { draftSamples: await generateGoldens(job, documents, deps) };
  }
}

/** Asks until the reply parses, retrying bad replies and retryable provider errors. */
async function ask<T>(
  deps: SynthesisDeps,
  prompt: string,
  parse: (reply: string) => T,
  options: { temperature?: number; attachments?: ContentPart[] } = {},
): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    deps.signal.throwIfAborted();
    try {
      return parse(await deps.complete!(prompt, { ...options, signal: deps.signal }));
    } catch (error) {
      if (deps.signal.aborted) throw deps.signal.reason;
      const retryable = error instanceof ModelReplyError || (error instanceof ChatError && error.retryable);
      if (!retryable || attempt >= SYNTHESIS_MAX_ATTEMPTS) throw error;
      if (error instanceof ChatError) await abortableDelay(RETRY_DELAY_MS * 2 ** (attempt - 1), deps.signal);
    }
  }
}

function abortableDelay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function draftCriteria(job: SynthesisJob, deps: SynthesisDeps): Promise<string[]> {
  const description = job.criteriaDescription?.trim();
  if (!description) throw new SynthesisError("draft_criteria needs a description of a good answer");
  if (!deps.complete) return mockCriteria(description);
  await deps.onProgress("generating", 0.3);
  return ask(deps, criteriaPrompt(description, job.taskLabel), parseCriteria, { temperature: 0 });
}

async function draftCases(job: SynthesisJob, deps: SynthesisDeps): Promise<SynthesisDraft[]> {
  const prompt = job.casePrompt?.trim();
  if (!prompt) throw new SynthesisError("draft_cases needs a prompt");
  const count = job.caseCount ?? DEFAULT_CASE_COUNT;
  if (!deps.complete) return mockCases(prompt, count);
  await deps.onProgress("generating", 0.3);
  return ask(deps, casePrompt(prompt, job.caseContext?.trim() || undefined, job.taskLabel, count, job.caseExisting), (reply) => parseCases(reply, count), {
    temperature: 0.7,
  });
}

/**
 * One draft per image, in order. An image that can't be read keeps its place with empty fields,
 * marked `unread`, for the person reviewing it. The job fails only when none could be read.
 */
async function prefillImages(job: SynthesisJob, documents: SourceDocument[], deps: SynthesisDeps): Promise<SynthesisDraft[]> {
  const fields: DatasetField[] = job.fieldSchema ?? [];
  if (fields.length === 0 || documents.length === 0) {
    throw new SynthesisError("from_images needs document images and a field schema");
  }
  const input = job.extractionPrompt || DEFAULT_EXTRACTION_PROMPT;
  const draft = (document: SourceDocument, extractedFields: Record<string, unknown> | null): SynthesisDraft => ({
    input,
    expectedOutput: "",
    sourceFile: document.name,
    documentId: document.id,
    extractedFields: extractedFields ?? {},
    ...(extractedFields ? {} : { unread: true }),
  });

  await deps.onProgress("generating", 0.1);
  if (!deps.complete) {
    await abortableDelay(120, deps.signal);
    return documents.map((document) => draft(document, mockFields(fields, document.id)));
  }

  const prompt = prefillPrompt(job.extractionPrompt, fields);
  const drafts = new Array<SynthesisDraft>(documents.length);
  const errors: unknown[] = [];
  let next = 0;
  let finished = 0;
  const readNext = async (): Promise<void> => {
    while (next < documents.length) {
      const index = next++;
      const document = documents[index]!;
      let values: Record<string, unknown> | null = null;
      try {
        const data = await readOrFail(deps, document);
        const image = { type: "image_url", image_url: { url: `data:${document.mimeType || "image/png"};base64,${data.toString("base64")}` } };
        values = await ask(deps, prompt, (reply) => parseFields(reply, fields), { temperature: 0, attachments: [image] });
      } catch (error) {
        if (deps.signal.aborted) throw deps.signal.reason;
        errors.push(error);
      }
      drafts[index] = draft(document, values);
      finished += 1;
      await deps.onProgress("generating", 0.1 + (0.85 * finished) / documents.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(IMAGES_AT_ONCE, documents.length) }, readNext));
  if (errors.length === documents.length) {
    const reason = errors.find((error) => !(error instanceof ModelReplyError));
    throw reason ?? new SynthesisError("The model couldn't read any of these images. Check that they show a document, or choose a stronger image model.");
  }
  return drafts;
}

async function readOrFail(deps: SynthesisDeps, document: SourceDocument): Promise<Buffer> {
  try {
    return await deps.readDocument(document);
  } catch {
    throw new SynthesisError(`Could not read ${document.name}. Upload it again.`);
  }
}

/** Q&A goldens from pasted contexts, or from uploaded documents with distractor chunks. */
async function generateGoldens(job: SynthesisJob, documents: SourceDocument[], deps: SynthesisDeps): Promise<SynthesisDraft[]> {
  const { options } = job;
  const fromDocuments = job.mode === "from_documents";
  const max = options.maxGoldensPerContext;
  const includeExpected = options.includeExpectedOutput;

  await deps.onProgress("parsing", 0.1);
  const contexts: Array<{ rows: string[]; source?: string }> = [];
  if (!fromDocuments) {
    for (const rows of job.contexts ?? []) contexts.push({ rows });
  } else if (!deps.complete) {
    await abortableDelay(80, deps.signal);
    for (const document of documents) {
      contexts.push({
        rows: Array.from(
          { length: MOCK_CHUNKS_PER_DOCUMENT },
          (_, i) => `${document.name}, section ${i + 1}: mock passage text for section ${i + 1}.`,
        ),
        source: document.name,
      });
    }
  } else {
    for (const document of documents) {
      deps.signal.throwIfAborted();
      const data = await readOrFail(deps, document);
      const text = await extractDocumentText(data, document.mimeType, document.name);
      if (!text) throw new SynthesisError(`No text could be read from ${document.name}`);
      contexts.push({ rows: chunkText(text), source: document.name });
    }
  }
  if (contexts.length === 0) throw new SynthesisError("No contexts or documents provided");

  await deps.onProgress("generating", 0.4);
  if (!deps.complete) await abortableDelay(120, deps.signal);
  const chunksByDocument = contexts.map((context) => context.rows);
  const drafts: SynthesisDraft[] = [];
  for (const [index, { rows, source }] of contexts.entries()) {
    deps.signal.throwIfAborted();
    // Pasted contexts have no file; mock runs name them so the review screen shows something.
    const sourceFile = source ?? (deps.complete ? undefined : `context-${index + 1}`);
    if (fromDocuments) {
      const rng = seededRng(`${job._id.toHexString()}:${index}`);
      const tasks = planTasks(questionMix(max, options.unanswerableShare, options.multiHopShare, rows.length), rows.length, rng);
      const answers = deps.complete
        ? await ask(deps, taskPrompt(tasks, rows, source), (reply) => parseTaskGoldens(reply, tasks.length))
        : tasks.map((task) => ({
            input: `(${task.questionType}) What does ${source} say in ${task.sourceChunks.map((i) => `section ${i + 1}`).join(" and ")}?`,
            expectedOutput: `Mock answer drawn from ${task.sourceChunks.map((i) => `section ${i + 1}`).join(" and ")}.`,
          }));
      tasks.forEach((task, i) => {
        const answer = answers[i];
        if (!answer) return;
        const { context, answerChunks } = assembleContext(task, index, chunksByDocument, options.contextChunks, rng);
        const answerable = task.questionType !== "unanswerable";
        drafts.push({
          input: answer.input,
          expectedOutput: includeExpected ? (answerable ? answer.expectedOutput : UNANSWERABLE_REFERENCE) : "",
          context,
          sourceFile,
          questionType: task.questionType,
          answerable,
          answerChunks,
        });
      });
    } else {
      const excerpt = rows[0]?.slice(0, 80) || "general knowledge";
      const goldens = deps.complete
        ? await ask(deps, contextPrompt(rows, max), (reply) => parseGoldens(reply, max))
        : Array.from({ length: max }, (_, i) => ({
            input: `What can you tell me about: ${excerpt}? (golden ${i + 1})`,
            expectedOutput: `Based on the provided context, here is answer ${i + 1} about ${excerpt}.`,
          }));
      for (const golden of goldens) {
        drafts.push({
          input: golden.input,
          expectedOutput: includeExpected ? golden.expectedOutput : "",
          context: rows,
          sourceFile,
        });
      }
    }
    await deps.onProgress("generating", Math.min(0.95, 0.4 + (0.5 * (index + 1)) / contexts.length));
  }
  return drafts;
}
