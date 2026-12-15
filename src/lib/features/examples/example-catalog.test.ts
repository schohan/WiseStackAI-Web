import { describe, expect, it } from "vitest";
import {
  EXAMPLE_JOBS,
  IMAGE_EXAMPLE_PROMPT,
  matchPromptForJob,
  pickCandidates,
  pickJudge,
  rowsForJob,
} from "./example-catalog";
import { exampleLiveReady, exampleMockScenario } from "./example-live";
import { isLiveRunCategory } from "../quick-compare/workflows/quick-compare/live-run-categories";

describe("example catalog", () => {
  it("uses topic, legal, document Q&A, and image generation", () => {
    const ids = EXAMPLE_JOBS.map((job) => `${job.kind}:${job.scenarioId}`);
    expect(ids).not.toContain("benchmark:CODE_GENERATION");
    expect(ids).not.toContain("model-match:CODE_GENERATION");
    expect(ids).toContain("benchmark:DOC_QA");
    expect(ids).toContain("model-match:DOC_QA");
    expect(ids).toContain("model-match:IMAGE_GENERATION");
    expect(ids.filter((id) => id.startsWith("benchmark:"))).toEqual([
      "benchmark:TOPIC_CLASSIFICATION",
      "benchmark:LEGAL_SUMMARIZATION",
      "benchmark:DOC_QA",
    ]);
  });

  it("keeps the image example as a model match with a fixed prompt", () => {
    const image = EXAMPLE_JOBS.find((job) => job.scenarioId === "IMAGE_GENERATION");
    expect(image?.kind).toBe("model-match");
    expect(image?.categoryId).toBe("text-to-image");
    expect(matchPromptForJob(image!).prompt).toBe(IMAGE_EXAMPLE_PROMPT);
    expect(isLiveRunCategory("text-to-image")).toBe(true);
    expect(isLiveRunCategory("text-to-speech")).toBe(false);
  });

  it("runs the ticket-routing example with a routing policy and exact checks", async () => {
    const job = EXAMPLE_JOBS.find((example) => example.key === "benchmark:TOPIC_CLASSIFICATION")!;
    const rows = await rowsForJob(job);
    expect(rows).toHaveLength(3);
    expect(rows[0].context).toContain("billing / subscriptions");
    expect(job.metrics).toContain("routing_ticket_pass");
    expect(matchPromptForJob(job, rows[0]).prompt).toContain("without losing projects");
  });

  it("picks a judge that is not one of the scored models", () => {
    const ranked = [
      { inferenceId: "a" },
      { inferenceId: "b" },
      { inferenceId: "c" },
      { inferenceId: "judge" },
    ];
    const candidates = pickCandidates(ranked);
    expect(pickJudge(ranked, candidates)?.inferenceId).toBe("judge");
    const docQa = EXAMPLE_JOBS.find((job) => job.key === "benchmark:DOC_QA");
    expect(docQa?.needsJudge).toBe(true);
    expect(docQa?.metrics).toContain("faithfulness");
  });

  it("uses the mock plane unless live matching is configured", () => {
    expect(exampleMockScenario({ INFERENCE_MODE: "mock" })).toBe("success-realistic");
    expect(exampleLiveReady({ INFERENCE_MODE: "mock", OPENROUTER_API_KEY: "sk-test", FEATURE_OPENROUTER_QUICK_COMPARE: "true" })).toBe(false);
    expect(
      exampleMockScenario({
        OPENROUTER_API_KEY: "sk-test",
        FEATURE_OPENROUTER_QUICK_COMPARE: "false",
      }),
    ).toBe("success-realistic");
    expect(
      exampleMockScenario({
        OPENROUTER_API_KEY: "sk-test",
        FEATURE_OPENROUTER_QUICK_COMPARE: "true",
      }),
    ).toBeUndefined();
  });
});
