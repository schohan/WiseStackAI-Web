import { describe, expect, it } from "vitest";
import {
  distinctServedModel,
  formatRunModel,
  formatRunModelList,
  runModelDetail,
  runModelTitle,
} from "./run-model";

describe("run model labels", () => {
  it("describes a live model, a mock runner, and a missing snapshot", () => {
    expect(
      formatRunModel({
        requestedInferenceId: "openai/gpt-4o-mini",
        displayName: "GPT-4o mini",
        providerSlug: "openai",
        runner: "live",
      }),
    ).toBe("GPT-4o mini (openai/gpt-4o-mini)");

    expect(
      formatRunModel({
        requestedInferenceId: "openai/gpt-4o-mini",
        displayName: "GPT-4o mini",
        providerSlug: "openai",
        runner: "live",
        servedModel: "openai/gpt-4o-mini-2024-07-18",
      }),
    ).toBe("GPT-4o mini (openai/gpt-4o-mini) · served openai/gpt-4o-mini-2024-07-18");

    expect(
      formatRunModel({
        requestedInferenceId: "openai/gpt-4o-mini",
        displayName: "GPT-4o mini",
        providerSlug: "openai",
        runner: "mock",
      }),
    ).toBe("Mock runner (configured GPT-4o mini, openai/gpt-4o-mini, not called)");

    expect(
      formatRunModel({
        requestedInferenceId: null,
        displayName: null,
        providerSlug: null,
        runner: "mock",
      }),
    ).toBe("Mock runner (no model called)");

    expect(formatRunModel(null)).toBe("Model was not recorded");
    expect(formatRunModelList([])).toBe("Model was not recorded");
  });

  it("falls back to the catalog name, then the stored id", () => {
    expect(runModelTitle(undefined, "Catalog name")).toBe("Catalog name");
    expect(runModelTitle(undefined, null)).toBe("Unknown model");
    expect(runModelDetail(undefined, { fallbackId: "abc123" })).toBe("Unknown model (abc123)");
    expect(
      runModelDetail(
        {
          requestedInferenceId: "openai/gpt-4o-mini",
          displayName: "GPT-4o mini",
          providerSlug: "openai",
          runner: "live",
        },
        { servedModel: "openai/gpt-4o-mini-2024-07-18" },
      ),
    ).toBe("openai/gpt-4o-mini · served openai/gpt-4o-mini-2024-07-18");
  });

  it("keeps a served id only when it differs from the request", () => {
    expect(distinctServedModel(["openai/gpt-4o-mini"], "openai/gpt-4o-mini")).toBeUndefined();
    expect(distinctServedModel(["openai/gpt-4o-mini-2024", "openai/gpt-4o-mini-2024"], "openai/gpt-4o-mini")).toBe(
      "openai/gpt-4o-mini-2024",
    );
  });
});
