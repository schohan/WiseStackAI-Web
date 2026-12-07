import type { GoldenSynthesisRequest } from "@contracts";
import type { GoldenDraftSample } from "@contracts";
import type { SynthesisJobRegistry } from "./synthesis-job-registry";
import type { Logger } from "./logger";

const MOCK_CHUNKS_PER_DOCUMENT = 8;
const UNANSWERABLE_REFERENCE = "The provided context does not contain the answer.";

type QuestionType = "lookup" | "multi_hop" | "unanswerable";

/** Small seeded generator so mock drafts are stable per job. */
function seededRandom(seed: string): () => number {
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  return () => {
    state = Math.imul(state ^ (state >>> 15), 2246822507) >>> 0;
    state = Math.imul(state ^ (state >>> 13), 3266489909) >>> 0;
    return ((state ^= state >>> 16) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Same counts as the Python `question_mix`; order here is simply interleaved. */
function questionMix(total: number, unanswerableShare: number, multiHopShare: number, chunkCount: number): QuestionType[] {
  const unanswerable = Math.round(total * unanswerableShare);
  const multiHop = chunkCount >= 2 ? Math.min(Math.round(total * multiHopShare), total - unanswerable) : 0;
  const mix: QuestionType[] = Array.from({ length: total }, () => "lookup");
  for (let i = 0; i < unanswerable; i++) mix[Math.floor(((i + 0.5) * total) / unanswerable)] = "unanswerable";
  let placed = 0;
  for (let i = 0; i < total && placed < multiHop; i++) {
    if (mix[i] === "lookup" && i % 2 === 1) {
      mix[i] = "multi_hop";
      placed++;
    }
  }
  for (let i = 0; i < total && placed < multiHop; i++) {
    if (mix[i] === "lookup") {
      mix[i] = "multi_hop";
      placed++;
    }
  }
  return mix;
}

/** Document Q&A drafts: answer chunk(s) shuffled among distractors, as the Python runners do. */
function mockDocumentDrafts(
  payload: GoldenSynthesisRequest,
  index: number,
  documents: string[][],
  sourceFile: string,
  includeExpected: boolean,
): GoldenDraftSample[] {
  const options = payload.options;
  const random = seededRandom(`${payload.job_id}:${index}`);
  const chunks = documents[index];
  const size = options?.context_chunks ?? 6;
  const order = shuffle(chunks.map((_, i) => i), random);
  let cursor = 0;
  const nextChunk = () => order[cursor++ % chunks.length];
  const mix = questionMix(
    options?.max_goldens_per_context ?? 2,
    options?.unanswerable_share ?? 0.15,
    options?.multi_hop_share ?? 0.2,
    chunks.length,
  );
  return mix.map((questionType) => {
    const source = questionType === "multi_hop" ? [nextChunk(), nextChunk()].sort((a, b) => a - b) : [nextChunk()];
    const answerable = questionType !== "unanswerable";
    const answers = answerable ? source.map((i) => chunks[i]) : [];
    const sameDoc = shuffle(chunks.filter((_, i) => !source.includes(i)), random);
    const otherDocs = shuffle(documents.filter((_, d) => d !== index).flat(), random);
    const distractors = [...sameDoc, ...otherDocs].slice(0, Math.max(0, size - answers.length));
    const tagged = shuffle([...answers.map((text) => ({ text, answer: true })), ...distractors.map((text) => ({ text, answer: false }))], random);
    const sections = source.map((i) => `section ${i + 1}`).join(" and ");
    const expected = answerable ? `Mock answer drawn from ${sections}.` : UNANSWERABLE_REFERENCE;
    return {
      input: `(${questionType}) What does ${sourceFile} say in ${sections}?`,
      expected_output: includeExpected ? expected : "",
      context: tagged.map((item) => item.text),
      source_file: sourceFile,
      question_type: questionType,
      answerable,
      answer_chunks: tagged.flatMap((item, i) => (item.answer ? [i] : [])),
    };
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type ExtractionField = NonNullable<NonNullable<GoldenSynthesisRequest["options"]>["field_schema"]>[number];

/** Stable placeholder field values, as the Python mock: enough to exercise labelling without a model. */
export function mockFields(fields: ExtractionField[], seed: string): Record<string, unknown> {
  const n = Math.floor(seededRandom(seed)() * 0xffffff);
  const pad = (value: number) => String(value).padStart(2, "0");
  return Object.fromEntries(
    fields.map((field) => {
      switch (field.type) {
        case "number":
          return [field.name, n % 100];
        case "money":
          return [field.name, "$" + ((n % 90) + 10) + "." + pad(n % 100)];
        case "date":
          return [field.name, "2026-" + pad((n % 12) + 1) + "-" + pad((n % 28) + 1)];
        case "list":
          return [field.name, [1, 2].map((i) => ({ name: "Item " + i, price: ((n >> i) % 20) + 1 + ".00" }))];
        default:
          return [field.name, "Mock " + field.name];
      }
    }),
  );
}

function mockImageDrafts(payload: GoldenSynthesisRequest): GoldenDraftSample[] {
  const fields = payload.options?.field_schema ?? [];
  return (payload.documents ?? []).map((doc) => ({
    input: payload.options?.extraction_prompt || "Extract the fields below from this document.",
    expected_output: "",
    source_file: doc.original_name,
    document_id: doc.document_id,
    extracted_fields: mockFields(fields, doc.document_id),
  }));
}

/** One criterion per sentence of the description. Mirrors mock_criteria in criteria_draft.py. */
function mockCriteria(description: string): string[] {
  const sentences = description.split(/[.;\n]+/).map((part) => part.trim()).filter(Boolean);
  const drafted = [
    ...sentences.map((sentence) => `Meets this requirement: ${sentence}`),
    "Answers the question that was asked",
    "Contains no claims that contradict the sources it gives",
  ];
  return [...new Set(drafted)].slice(0, 10);
}

/**
 * Deterministic mock synthesis: generates draft goldens from provided contexts.
 */
export async function runMockSynthesis(input: {
  payload: GoldenSynthesisRequest;
  registry: SynthesisJobRegistry;
  abortSignal: AbortSignal;
  logger: Logger;
}): Promise<void> {
  const { payload, registry, abortSignal, logger } = input;
  const jobId = payload.job_id;
  const maxPerContext = payload.options?.max_goldens_per_context ?? 2;
  const includeExpected = payload.options?.include_expected_output ?? true;

  if (payload.mode === "draft_criteria") {
    const description = payload.options?.criteria_description?.trim();
    if (!description) {
      registry.setStatus(jobId, "failed", {
        progress: 1,
        completedAt: Date.now(),
        errorMessage: "draft_criteria needs a description of a good answer",
      });
      return;
    }
    registry.setStatus(jobId, "ready_for_review", {
      progress: 1,
      completedAt: Date.now(),
      draftCriteria: mockCriteria(description),
      message: "Criteria drafted",
    });
    return;
  }

  if (payload.mode === "from_images") {
    if (!payload.documents?.length || !payload.options?.field_schema?.length) {
      registry.setStatus(jobId, "failed", {
        progress: 1,
        completedAt: Date.now(),
        errorMessage: "from_images needs document images and a field schema",
      });
      return;
    }
    registry.setStatus(jobId, "generating", { progress: 0.4, message: "Reading document images" });
    await sleep(120);
    if (abortSignal.aborted) {
      registry.setStatus(jobId, "cancelled", { completedAt: Date.now() });
      return;
    }
    const draftSamples = mockImageDrafts(payload);
    registry.setStatus(jobId, "ready_for_review", {
      progress: 1,
      completedAt: Date.now(),
      draftSamples,
      message: "Pre-filled " + draftSamples.length + " images",
    });
    logger.info({ count: draftSamples.length }, "mock image pre-fill complete");
    return;
  }

  const contexts =
    payload.mode === "from_contexts"
      ? (payload.contexts ?? [])
      : (payload.documents ?? []).map((doc) =>
          Array.from(
            { length: MOCK_CHUNKS_PER_DOCUMENT },
            (_, i) => `${doc.original_name}, section ${i + 1}: mock passage text for section ${i + 1}.`,
          ),
        );

  if (contexts.length === 0) {
    registry.setStatus(jobId, "failed", {
      progress: 1,
      completedAt: Date.now(),
      errorMessage: "No contexts or documents provided",
    });
    return;
  }

  try {
    registry.setStatus(jobId, "parsing", { progress: 0.1, message: "Parsing sources" });
    await sleep(80);
    if (abortSignal.aborted) {
      registry.setStatus(jobId, "cancelled", { completedAt: Date.now() });
      return;
    }

    registry.setStatus(jobId, "generating", {
      progress: 0.4,
      message: "Generating goldens",
    });
    await sleep(120);
    if (abortSignal.aborted) {
      registry.setStatus(jobId, "cancelled", { completedAt: Date.now() });
      return;
    }

    const sourceFiles = payload.options?.source_files ?? [];
    const draftSamples: GoldenDraftSample[] = [];

    for (let i = 0; i < contexts.length; i++) {
      const ctx = contexts[i];
      const sourceFile =
        sourceFiles[i] ??
        payload.documents?.[i]?.original_name ??
        `context-${i + 1}`;
      const excerpt = ctx[0]?.slice(0, 80) ?? "general knowledge";

      if (payload.mode === "from_documents") {
        draftSamples.push(...mockDocumentDrafts(payload, i, contexts, sourceFile, includeExpected));
        continue;
      }

      for (let g = 0; g < maxPerContext; g++) {
        draftSamples.push({
          input: `What can you tell me about: ${excerpt}? (golden ${g + 1})`,
          expected_output: includeExpected
            ? `Based on the provided context, here is answer ${g + 1} about ${excerpt}.`
            : "",
          context: ctx,
          source_file: sourceFile,
        });
      }
    }

    registry.setStatus(jobId, "ready_for_review", {
      progress: 1,
      completedAt: Date.now(),
      draftSamples,
      message: `Generated ${draftSamples.length} draft goldens`,
    });
    logger.info({ count: draftSamples.length }, "mock synthesis complete");
  } catch (err) {
    registry.setStatus(jobId, "failed", {
      progress: 1,
      completedAt: Date.now(),
      errorMessage: (err as Error).message,
    });
    logger.error({ err: (err as Error).message }, "mock synthesis failed");
  }
}
