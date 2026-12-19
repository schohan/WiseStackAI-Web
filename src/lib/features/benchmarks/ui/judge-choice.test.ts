import { describe, expect, it } from "vitest";
import { canJudge, startingJudge, suggestedJudges } from "./judge-choice";

const model = (identifier: string, creatorSlug: string) => ({ _id: identifier, displayName: identifier, identifier, creatorSlug, capabilities: ["Text-to-text", "Chat"] });
const aion = model("aion-3.5", "aion-labs");
const opus = model("claude-opus-5.5", "anthropic");
const sol = model("openai/gpt-6.2-sol", "openai");
const choices = [aion, sol, opus];

describe("startingJudge", () => {
  it("never starts with a model nobody suggested, such as the first by name", () => {
    expect(suggestedJudges(choices)).toEqual([opus, sol]);
    expect(startingJudge([aion], new Set())).toBeNull();
    expect(startingJudge(choices, new Set(), aion._id)?.model).toBe(opus);
  });

  it("keeps the project's last judge, unless it is being compared", () => {
    expect(startingJudge(choices, new Set(), sol._id)).toMatchObject({ model: sol, reason: "The judge this project used last." });
    expect(startingJudge(choices, new Set([sol._id]), sol._id)?.model).toBe(opus);
  });

  it("prefers another maker than the models compared", () => {
    const sonnet = model("claude-sonnet-5.5", "anthropic");
    expect(startingJudge([...choices, sonnet], new Set([sonnet._id]))?.model).toBe(sol);
    expect(startingJudge([opus, sonnet], new Set([sonnet._id]))?.model).toBe(opus);
    expect(startingJudge([opus], new Set([opus._id]))).toBeNull();
  });

  it("leaves out models that don't answer in text", () => {
    expect(canJudge({ capabilities: ["Text-to-image", "Structured outputs"] })).toBe(false);
    expect(canJudge({ capabilities: ["Text-to-text", "Chat", "Vision"] })).toBe(true);
  });
});
