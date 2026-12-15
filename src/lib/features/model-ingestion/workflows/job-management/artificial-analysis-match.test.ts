import { describe, expect, it } from "vitest";
import { aaExactKeys, indexAaModels } from "./artificial-analysis-ingest";
import type { ArtificialAnalysisModel } from "./artificial-analysis-client";

const aa = (slug: string) => ({ id: slug, slug, name: slug }) as ArtificialAnalysisModel;

describe("Artificial Analysis slug matching", () => {
  it("strips the provider, variant and date stamp", () => {
    const keys = aaExactKeys("anthropic/claude-3.5-sonnet-20241022:beta");
    expect(keys).toContain("claude-3-5-sonnet");
    expect(keys).toContain("claude-3-5-sonnet-20241022");
  });

  it("matches exact keys first, then the same tokens in another order", () => {
    const index = indexAaModels([aa("claude-4-5-sonnet"), aa("llama-3-1-instruct-405b"), aa("gpt-4o")]);
    expect(index.find(aaExactKeys("openai/gpt-4o"))?.slug).toBe("gpt-4o");
    expect(index.find(aaExactKeys("anthropic/claude-sonnet-4.5"))?.slug).toBe("claude-4-5-sonnet");
    expect(index.find(aaExactKeys("meta-llama/llama-3.1-405b-instruct"))?.slug).toBe(
      "llama-3-1-instruct-405b",
    );
    expect(index.find(aaExactKeys("openai/gpt-5"))).toBeUndefined();
  });

  it("skips an order-free key that two AA models share", () => {
    const index = indexAaModels([aa("model-a-b"), aa("model-b-a")]);
    expect(index.find(aaExactKeys("x/a-model-b"))).toBeUndefined();
    expect(index.find(aaExactKeys("x/model-b-a"))?.slug).toBe("model-b-a");
  });
});
