/**
 * Word overlap with an expected answer: the scorer behind `accuracy` and `completeness`
 * ("Reference overlap"), and what the record detail uses to say which words an answer missed.
 * Both must split words the same way, so they share this file.
 */

const WORD = /[a-z0-9]+/g;

/** The distinct lower-case words of a text (letters and digits; everything else separates). */
export function overlapTokens(value: string): Set<string> {
  return new Set(value.toLowerCase().match(WORD) ?? []);
}

/** Expected words absent from the answer, once each, in the order they appear in the expected text. */
export function missingWords(actual: string, expected: string): string[] {
  const got = overlapTokens(actual);
  return [...overlapTokens(expected)].filter((word) => !got.has(word));
}

/** The expected text split into word and non-word pieces, each word marked when the answer lacks it. */
export function markMissingWords(actual: string, expected: string): { text: string; missing: boolean }[] {
  const got = overlapTokens(actual);
  const pieces: { text: string; missing: boolean }[] = [];
  let last = 0;
  for (const match of expected.matchAll(/[a-z0-9]+/gi)) {
    const index = match.index ?? 0;
    if (index > last) pieces.push({ text: expected.slice(last, index), missing: false });
    pieces.push({ text: match[0], missing: !got.has(match[0].toLowerCase()) });
    last = index + match[0].length;
  }
  if (last < expected.length) pieces.push({ text: expected.slice(last), missing: false });
  return pieces;
}
