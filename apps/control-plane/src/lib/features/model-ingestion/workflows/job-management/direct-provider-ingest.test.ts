import { describe, expect, it } from "vitest";
import {
  parseAnthropicModelList,
  parseOpenAiCompatibleModelList,
  stagedExternalId,
  stagedIdentifier,
} from "./direct-provider-ingest";

describe("direct provider model lists", () => {
  it("stages models as catalogSlug/modelId", () => {
    expect(stagedExternalId("openai", "gpt-4o")).toBe("openai/gpt-4o");
    expect(stagedIdentifier("openai", "gpt-4o")).toBe("gpt-4o");
    expect(stagedIdentifier("openai", "openai/gpt-4o")).toBe("gpt-4o");
  });

  it("reads OpenAI-compatible and Anthropic model payloads", () => {
    expect(
      parseOpenAiCompatibleModelList({
        data: [{ id: "gpt-4o" }, { id: "grok-2", name: "Grok 2" }],
      }),
    ).toEqual([
      { id: "gpt-4o", displayName: "gpt-4o" },
      { id: "grok-2", displayName: "Grok 2" },
    ]);
    expect(
      parseAnthropicModelList({
        data: [{ id: "claude-3-5-sonnet", display_name: "Claude 3.5 Sonnet" }],
      }),
    ).toEqual([{ id: "claude-3-5-sonnet", displayName: "Claude 3.5 Sonnet" }]);
  });
});
