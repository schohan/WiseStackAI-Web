/** A word-level diff of two answers, for showing what changed between a baseline and a re-run. */

export interface DiffPart {
  kind: "same" | "added" | "removed";
  text: string;
}

/** Above this many words on either side the diff is skipped; the answers are shown as they are. */
export const WORD_DIFF_LIMIT = 1500;

function tokens(text: string): string[] {
  // Words with the spaces after them, so joining the parts gives the text back.
  return text.match(/\S+\s*|\s+/g) ?? [];
}

function merge(parts: DiffPart[], kind: DiffPart["kind"], text: string) {
  const last = parts.at(-1);
  if (last?.kind === kind) last.text += text;
  else parts.push({ kind, text });
}

/**
 * Parts in reading order, by longest common subsequence of words (whitespace ignored when matching).
 * Null when either side is longer than `WORD_DIFF_LIMIT` words.
 */
export function wordDiff(before: string, after: string): DiffPart[] | null {
  const a = tokens(before);
  const b = tokens(after);
  if (a.length > WORD_DIFF_LIMIT || b.length > WORD_DIFF_LIMIT) return null;
  const key = (token: string) => token.trim();
  // lengths[i][j]: LCS of a[i..] and b[j..].
  const lengths: Uint16Array[] = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      lengths[i][j] = key(a[i]) === key(b[j]) ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
  }
  const parts: DiffPart[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (key(a[i]) === key(b[j])) {
      merge(parts, "same", b[j]);
      i += 1;
      j += 1;
    } else if (lengths[i + 1][j] >= lengths[i][j + 1]) {
      merge(parts, "removed", a[i]);
      i += 1;
    } else {
      merge(parts, "added", b[j]);
      j += 1;
    }
  }
  while (i < a.length) merge(parts, "removed", a[i++]);
  while (j < b.length) merge(parts, "added", b[j++]);
  return parts;
}
