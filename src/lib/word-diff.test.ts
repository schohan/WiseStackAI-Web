import { describe, expect, it } from "vitest";
import { wordDiff, WORD_DIFF_LIMIT } from "./word-diff";

describe("wordDiff", () => {
  it("marks removed and added words and keeps the shared ones", () => {
    expect(wordDiff("We are sorry for the outage.", "We are very sorry for the delay.")).toEqual([
      { kind: "same", text: "We are " },
      { kind: "added", text: "very " },
      { kind: "same", text: "sorry for the " },
      { kind: "removed", text: "outage." },
      { kind: "added", text: "delay." },
    ]);
  });

  it("rebuilds each side from its parts", () => {
    const before = "One two three\nfour five";
    const after = "One three\nfour six five";
    const parts = wordDiff(before, after)!;
    expect(parts.filter((part) => part.kind !== "added").map((part) => part.text).join("")).toBe(before);
    expect(parts.filter((part) => part.kind !== "removed").map((part) => part.text).join("")).toBe(after);
  });

  it("handles empty sides", () => {
    expect(wordDiff("", "new words")).toEqual([{ kind: "added", text: "new words" }]);
    expect(wordDiff("old", "")).toEqual([{ kind: "removed", text: "old" }]);
  });

  it("gives up on very long answers", () => {
    expect(wordDiff("word ".repeat(WORD_DIFF_LIMIT + 1), "word")).toBeNull();
  });
});
