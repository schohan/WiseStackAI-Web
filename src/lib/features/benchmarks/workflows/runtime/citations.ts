/** Citations in model answers. Chunks reach the model numbered [1], [2], ... and answers cite them. */
export { numberChunks } from "../../../../prompt-template-render";

const CITATION = /\[(\d+(?:\s*,\s*\d+)*)\]/g;
const SENTENCE_BREAK = /(?<=[.!?])\s+|\n+/;

export interface CitedSentence {
  sentence: string;
  /** 1-based chunk numbers, as the model wrote them. */
  chunks: number[];
}

function withoutCitations(text: string): string {
  return text.replace(CITATION, "");
}

/**
 * Sentences that cite at least one chunk. A citation standing alone after a sentence
 * ("... 14 days. [2]") belongs to that sentence.
 */
export function citedSentences(answer: string): CitedSentence[] {
  const sentences: string[] = [];
  for (const raw of answer.split(SENTENCE_BREAK)) {
    const part = raw.trim();
    if (!part) continue;
    if (sentences.length > 0 && !withoutCitations(part).replace(/^[ .;,]+|[ .;,]+$/g, "")) {
      sentences[sentences.length - 1] = `${sentences[sentences.length - 1]} ${part}`;
    } else {
      sentences.push(part);
    }
  }
  const cited: CitedSentence[] = [];
  for (const sentence of sentences) {
    const numbers = [...sentence.matchAll(CITATION)].flatMap((match) => match[1].split(",").map((n) => Number(n.trim())));
    if (numbers.length === 0) continue;
    const text = withoutCitations(sentence).trim().replace(/\s+([.!?,;])/g, "$1");
    cited.push({ sentence: text, chunks: [...new Set(numbers)] });
  }
  return cited;
}
