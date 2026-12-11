/**
 * Document Q&A cases: chunking, the question mix, and contexts with distractor chunks.
 *
 * A case's context is its answer chunk(s) shuffled among distractor chunks from the same
 * documents, like a real retriever returns. Retrieval stays fixed per case so every model sees
 * the same chunks. An unanswerable case leaves out the chunk its question came from.
 */

export type QuestionType = "lookup" | "multi_hop" | "unanswerable";

export const CHUNK_TARGET_CHARS = 800;
export const UNANSWERABLE_REFERENCE = "The provided context does not contain the answer.";

const SENTENCE_END = /(?<=[.!?])\s+/;

/** A seeded random source, so the same job and document always draw the same cases. */
export interface Rng {
  next(): number;
  shuffle<T>(items: T[]): void;
}

export function seededRng(seed: string): Rng {
  // FNV-1a hash of the seed, then mulberry32.
  let state = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    state ^= seed.charCodeAt(i);
    state = Math.imul(state, 16777619);
  }
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    shuffle(items) {
      for (let i = items.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [items[i], items[j]] = [items[j]!, items[i]!];
      }
    },
  };
}

function splitLong(paragraph: string, target: number): string[] {
  const pieces: string[] = [];
  let current = "";
  for (const sentence of paragraph.split(SENTENCE_END)) {
    if (current && current.length + sentence.length + 1 > target) {
      pieces.push(current);
      current = sentence;
    } else {
      current = `${current} ${sentence}`.trim();
    }
  }
  if (current) pieces.push(current);
  // A single sentence longer than the target is cut hard so no chunk grows unbounded.
  const cut: string[] = [];
  for (const piece of pieces) {
    for (let i = 0; i < piece.length; i += target * 2) cut.push(piece.slice(i, i + target * 2));
  }
  return cut;
}

const squash = (text: string) => text.replace(/\s+/g, " ").trim();

/** Split on paragraphs, merging short ones up to about `target` characters. */
export function chunkText(text: string, target = CHUNK_TARGET_CHARS): string[] {
  let paragraphs = text.split(/\n\s*\n/).map(squash);
  if (paragraphs.filter(Boolean).length <= 1) {
    // Text without blank lines (common from PDFs): fall back to single line breaks.
    paragraphs = text.split(/\r?\n/).map(squash);
  }
  const chunks: string[] = [];
  let current = "";
  for (const paragraph of paragraphs) {
    if (!paragraph) continue;
    if (paragraph.length > target) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      chunks.push(...splitLong(paragraph, target));
      continue;
    }
    if (current && current.length + paragraph.length + 1 > target) {
      chunks.push(current);
      current = paragraph;
    } else {
      current = current ? `${current}\n${paragraph}` : paragraph;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/** Question types for `total` cases, spread through the list rather than bunched at the end. */
export function questionMix(
  total: number,
  unanswerableShare: number,
  multiHopShare: number,
  chunkCount: number,
): QuestionType[] {
  if (total <= 0) return [];
  const unanswerable = Math.round(total * unanswerableShare);
  const multiHop = Math.min(chunkCount >= 2 ? Math.round(total * multiHopShare) : 0, total - unanswerable);
  const counts: Record<QuestionType, number> = {
    lookup: total - unanswerable - multiHop,
    multi_hop: multiHop,
    unanswerable,
  };
  const placed: Record<QuestionType, number> = { lookup: 0, multi_hop: 0, unanswerable: 0 };
  const kinds = Object.keys(counts) as QuestionType[];
  const mix: QuestionType[] = [];
  for (let position = 0; position < total; position += 1) {
    // Pick the type furthest behind its share at this point (largest remainder spreading).
    const behind = (kind: QuestionType) => (counts[kind] * (position + 1)) / total - placed[kind];
    let best = kinds[0]!;
    for (const kind of kinds.slice(1)) {
      if (behind(kind) > behind(best) || (behind(kind) === behind(best) && counts[kind] > counts[best])) best = kind;
    }
    mix.push(best);
    placed[best] += 1;
  }
  return mix;
}

export interface QaTask {
  questionType: QuestionType;
  /** Indexes into the document's chunks that the question is written from. */
  sourceChunks: number[];
}

/** Pick source chunks per question, cycling through the document so questions spread out. */
export function planTasks(mix: QuestionType[], chunkCount: number, rng: Rng): QaTask[] {
  if (chunkCount === 0) return [];
  const order = Array.from({ length: chunkCount }, (_, i) => i);
  rng.shuffle(order);
  let cursor = 0;
  const nextChunk = () => order[cursor++ % chunkCount]!;
  return mix.map((questionType) => {
    if (questionType !== "multi_hop") return { questionType, sourceChunks: [nextChunk()] };
    const first = nextChunk();
    let second = nextChunk();
    if (second === first) second = (first + 1) % chunkCount;
    return { questionType, sourceChunks: [first, second].sort((a, b) => a - b) };
  });
}

/**
 * The case's chunks and the positions of its answer chunks within them. Distractors come from
 * the same document first, then from the other documents. An unanswerable case drops its
 * source chunk, so no chunk holds the answer.
 */
export function assembleContext(
  task: QaTask,
  document: number,
  documents: string[][],
  size: number,
  rng: Rng,
): { context: string[]; answerChunks: number[] } {
  const source = new Set(task.sourceChunks);
  const chunks = documents[document] ?? [];
  const answers = task.questionType === "unanswerable" ? [] : task.sourceChunks.map((i) => chunks[i]!);
  const sameDoc = chunks.filter((_, i) => !source.has(i));
  const otherDocs = documents.flatMap((rows, d) => (d === document ? [] : rows));
  rng.shuffle(sameDoc);
  rng.shuffle(otherDocs);
  const distractors = [...sameDoc, ...otherDocs].slice(0, Math.max(0, size - answers.length));
  const tagged = [
    ...answers.map((chunk) => ({ answer: true, chunk })),
    ...distractors.map((chunk) => ({ answer: false, chunk })),
  ];
  rng.shuffle(tagged);
  return {
    context: tagged.map((row) => row.chunk),
    answerChunks: tagged.flatMap((row, i) => (row.answer ? [i] : [])),
  };
}

/** One prompt per document: numbered passages and one instruction per question, in order. */
export function taskPrompt(tasks: QaTask[], chunks: string[], sourceName: string | undefined): string {
  const used = [...new Set(tasks.flatMap((task) => task.sourceChunks))].sort((a, b) => a - b);
  const lines = [
    "You write test questions for a document question-answering benchmark.",
    `The passages come from ${sourceName || "a document"}.`,
    `Write exactly ${tasks.length} questions, one per task, in the order given.`,
    'Return a JSON array of objects with string keys "input" (the question) and ' +
      '"expected_output" (a short, complete answer). Use only the passages.',
    "",
    "Tasks:",
  ];
  tasks.forEach((task, i) => {
    const labels = task.sourceChunks.map((chunk) => `P${chunk + 1}`);
    if (task.questionType === "multi_hop") {
      lines.push(`${i + 1}. A question that needs both ${labels[0]} and ${labels[1]} to answer; neither passage alone is enough.`);
    } else if (task.questionType === "unanswerable") {
      lines.push(`${i + 1}. A specific question about a detail stated only in ${labels[0]}. Do not mention the passage.`);
    } else {
      lines.push(`${i + 1}. A question answered fully by ${labels[0]}.`);
    }
  });
  lines.push("", "Passages:", ...used.map((i) => `P${i + 1}: ${chunks[i]}`));
  return lines.join("\n");
}
