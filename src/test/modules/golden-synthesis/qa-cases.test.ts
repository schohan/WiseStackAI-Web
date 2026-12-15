import { describe, expect, it } from "vitest";
import {
  assembleContext,
  chunkText,
  planTasks,
  questionMix,
  seededRng,
  taskPrompt,
} from "../../../lib/features/golden-synthesis/workflows/synthesis/qa-cases";

describe("document Q&A cases", () => {
  it("merges short paragraphs and splits long ones", () => {
    const text = [...Array(3).fill("Short one."), "A sentence here. ".repeat(80)].join("\n\n");
    const chunks = chunkText(text, 200);
    expect(chunks[0]).toBe("Short one.\nShort one.\nShort one.");
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.every((chunk) => chunk.length <= 400)).toBe(true);
  });

  it("falls back to line breaks for text without blank lines", () => {
    expect(chunkText("line one\nline two", 5)).toEqual(["line one", "line two"]);
  });

  it("matches the question shares and spreads the types", () => {
    const mix = questionMix(20, 0.15, 0.2, 10);
    expect(mix.filter((kind) => kind === "unanswerable")).toHaveLength(3);
    expect(mix.filter((kind) => kind === "multi_hop")).toHaveLength(4);
    expect(mix.filter((kind) => kind === "lookup")).toHaveLength(13);
    expect(mix.slice(0, 10)).toContain("unanswerable");
    expect(questionMix(4, 0.15, 0.5, 1)).not.toContain("multi_hop");
  });

  it("uses two distinct chunks for a multi-hop question", () => {
    const tasks = planTasks(["multi_hop", "lookup", "unanswerable"], 3, seededRng("1"));
    expect(new Set(tasks[0]!.sourceChunks).size).toBe(2);
    expect(tasks.slice(1).every((task) => task.sourceChunks.length === 1)).toBe(true);
  });

  it("hides the answer among distractors from the same document first", () => {
    const documents = [Array.from({ length: 6 }, (_, i) => `a${i}`), Array.from({ length: 6 }, (_, i) => `b${i}`)];
    const { context, answerChunks } = assembleContext({ questionType: "lookup", sourceChunks: [2] }, 0, documents, 6, seededRng("3"));
    expect(context).toHaveLength(6);
    expect(answerChunks.map((i) => context[i])).toEqual(["a2"]);
    expect(context.filter((chunk) => chunk.startsWith("a"))).toHaveLength(6);
  });

  it("keeps both chunks of a multi-hop case and drops the source of an unanswerable one", () => {
    const documents = [Array.from({ length: 4 }, (_, i) => `a${i}`), Array.from({ length: 4 }, (_, i) => `b${i}`)];
    const multi = assembleContext({ questionType: "multi_hop", sourceChunks: [0, 3] }, 0, documents, 5, seededRng("2"));
    expect(multi.answerChunks.map((i) => multi.context[i]).sort()).toEqual(["a0", "a3"]);
    const none = assembleContext({ questionType: "unanswerable", sourceChunks: [1] }, 0, documents, 5, seededRng("2"));
    expect(none.answerChunks).toEqual([]);
    expect(none.context).not.toContain("a1");
    expect(none.context).toHaveLength(5);
  });

  it("draws the same cases for the same seed", () => {
    const plan = (seed: string) => planTasks(questionMix(6, 0.2, 0.3, 8), 8, seededRng(seed));
    expect(plan("job:0")).toEqual(plan("job:0"));
    expect(plan("job:0")).not.toEqual(plan("job:1"));
  });

  it("lists only the passages its tasks need", () => {
    const prompt = taskPrompt(
      [
        { questionType: "multi_hop", sourceChunks: [0, 2] },
        { questionType: "unanswerable", sourceChunks: [4] },
      ],
      ["c0", "c1", "c2", "c3", "c4"],
      "faq.md",
    );
    expect(prompt).toContain("needs both P1 and P3");
    expect(prompt).toContain("stated only in P5");
    expect(prompt).toContain("P1: c0");
    expect(prompt).toContain("P5: c4");
    expect(prompt).not.toContain("P2: c1");
  });
});
