import { describe, expect, it } from "vitest";
import { markMissingWords, missingWords, overlapTokens } from "./text-overlap";

const expected = "Travel over $2,000 needs approval from your director and the finance business partner.";
const answer = "Travel over $2,000 needs approval from your director";

describe("text overlap", () => {
  it("splits on anything but letters and digits, ignoring case", () => {
    expect([...overlapTokens("Travel over $2,000!")]).toEqual(["travel", "over", "2", "000"]);
  });

  it("lists the expected words an answer leaves out, once each, in order", () => {
    expect(missingWords(answer, expected)).toEqual(["and", "the", "finance", "business", "partner"]);
    expect(missingWords(expected, expected)).toEqual([]);
    expect(missingWords("THE the", "the The")).toEqual([]);
  });

  it("marks missing words in the expected text and keeps everything else", () => {
    const pieces = markMissingWords(answer, expected);
    expect(pieces.map((piece) => piece.text).join("")).toBe(expected);
    expect(pieces.filter((piece) => piece.missing).map((piece) => piece.text)).toEqual([
      "and", "the", "finance", "business", "partner",
    ]);
  });
});
