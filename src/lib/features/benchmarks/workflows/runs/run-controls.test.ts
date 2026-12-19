import { describe, expect, it } from "vitest";
import { readRunControls, refusedRunControl, runControlProblem, withRunControl } from "./run-controls";

describe("run settings", () => {
  it("accepts what a provider accepts and explains the rest", () => {
    expect(runControlProblem("temperature", 0)).toBeNull();
    expect(runControlProblem("temperature", undefined)).toBeNull();
    expect(runControlProblem("temperature", 9)).toBe("Temperature must be a number from 0 to 2.");
    expect(runControlProblem("runsPerSample", 1.5)).toBe("Answers per case must be a whole number from 1 to 10.");
    expect(runControlProblem("maxCostUsd", 0)).toBe("Cost per answer must be an amount above 0.");
    expect(runControlProblem("seed", Number.NaN)).toMatch(/^Seed must be/);
  });

  it("refuses a run with a setting out of range", () => {
    expect(refusedRunControl({ runsPerSample: 1 })).toBeNull();
    expect(refusedRunControl({ runsPerSample: 1, temperature: 9 })).toMatch(/Temperature/);
    expect(refusedRunControl({ runsPerSample: 1, parameters: { max_tokens: 0 } })).toMatch(/Longest answer/);
    expect(refusedRunControl({ runsPerSample: 1, temperature: "hot" as never })).toMatch(/Temperature/);
  });

  it("still runs a benchmark saved when more cases at once were allowed", () => {
    expect(refusedRunControl({ runsPerSample: 1, concurrency: 50 })).toBeNull();
    expect(refusedRunControl({ runsPerSample: 1, concurrency: 0 })).toMatch(/Cases at once/);
  });

  it("changes one setting and keeps the others", () => {
    const start = { runsPerSample: 1, budget: { maxTokens: 10 }, parameters: { top_p: 0.5 } };
    const next = withRunControl(withRunControl(start, "maxCostUsd", 2), "maxReplyTokens", 500);
    expect(next).toEqual({ runsPerSample: 1, budget: { maxTokens: 10, maxCostUsd: 2 }, parameters: { top_p: 0.5, max_tokens: 500 } });
    expect(readRunControls(withRunControl(next, "maxReplyTokens", undefined)).maxReplyTokens).toBeUndefined();
  });
});
