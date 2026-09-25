import { describe, expect, it } from "vitest";
import { skipModelUpdateReason } from "./openrouter-ingest";
import {
  summarizeRefreshRuns,
  worseRefreshOutcome,
  type RefreshOutcomeEvent,
} from "./registry-refresh-outcome.schema";

describe("skipModelUpdateReason", () => {
  it("explains deprecated and complete models", () => {
    expect(skipModelUpdateReason({ status: "deprecated", dataQuality: "partial" })).toBe(
      "Model is deprecated",
    );
    expect(skipModelUpdateReason({ status: "active", dataQuality: "complete" })).toBe(
      "Data quality is complete",
    );
    expect(skipModelUpdateReason({ status: "active", dataQuality: "partial" })).toBeNull();
  });
});

describe("summarizeRefreshRuns", () => {
  const events: RefreshOutcomeEvent[] = [
    {
      jobId: "job-old",
      at: "2024-06-01T00:00:00.000Z",
      outcome: "created",
      phase: "ingest",
    },
    {
      jobId: "job-new",
      at: "2024-06-02T00:00:00.000Z",
      outcome: "updated",
      phase: "ingest",
    },
    {
      jobId: "job-new",
      at: "2024-06-02T00:05:00.000Z",
      outcome: "error",
      phase: "endpoints",
      message: "timeout",
    },
    {
      jobId: "job-skip",
      at: "2024-06-03T00:00:00.000Z",
      outcome: "skipped",
      phase: "ingest",
      message: "Data quality is complete",
    },
  ];

  it("keeps the worst outcome for a run and orders runs newest first", () => {
    const runs = summarizeRefreshRuns(events, 8);
    expect(runs.map((run) => run.jobId)).toEqual(["job-skip", "job-new", "job-old"]);
    expect(runs[1]).toMatchObject({
      jobId: "job-new",
      outcome: "error",
      message: "timeout",
      at: "2024-06-02T00:05:00.000Z",
    });
    expect(runs[0]?.outcome).toBe("skipped");
  });

  it("prefers error over updated when merging outcomes", () => {
    expect(worseRefreshOutcome("updated", "error")).toBe("error");
    expect(worseRefreshOutcome("error", "updated")).toBe("error");
  });
});
