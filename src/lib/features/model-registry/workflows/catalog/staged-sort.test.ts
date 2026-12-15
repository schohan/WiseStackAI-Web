import { describe, expect, it } from "vitest";
import { compareStagedRows, sortStagedRows } from "./staged-sort";

const rows = [
  {
    displayName: "Beta",
    providerName: "Anthropic",
    inferenceId: "anthropic/beta",
    status: "active",
    fetchedAt: "2024-06-02T00:00:00.000Z",
    hasInferenceModel: true,
  },
  {
    displayName: "Alpha",
    providerName: "OpenAI",
    inferenceId: "openai/alpha",
    status: "preview",
    fetchedAt: "2024-06-01T00:00:00.000Z",
    hasInferenceModel: false,
  },
];

describe("staged-sort", () => {
  it("sorts by displayName ascending", () => {
    const sorted = sortStagedRows(rows, "displayName", "asc");
    expect(sorted.map((r) => r.displayName)).toEqual(["Alpha", "Beta"]);
  });

  it("sorts by fetchedAt descending", () => {
    const sorted = sortStagedRows(rows, "fetchedAt", "desc");
    expect(sorted.map((r) => r.displayName)).toEqual(["Beta", "Alpha"]);
  });

  it("sorts booleans for hasInferenceModel", () => {
    expect(
      compareStagedRows(rows[0], rows[1], "hasInferenceModel", "asc"),
    ).toBeGreaterThan(0);
  });
});
