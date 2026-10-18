import { describe, expect, it } from "vitest";
import {
  applyInferenceCapabilityFilters,
  sortAdminInferenceRows,
  summarizeInferenceProviders,
} from "./inference-provider-groups";

describe("summarizeInferenceProviders", () => {
  it("counts a model once per provider and once per capability", () => {
    const providers = summarizeInferenceProviders([
      {
        inferenceId: "openai/gpt-4o",
        providerLabel: "openai",
        capabilities: ["Chat", "Text-to-text"],
      },
      {
        inferenceId: "openai/text-embedding-3-small",
        providerLabel: "openai",
        capabilities: ["Embedding"],
      },
      {
        inferenceId: "anthropic/claude",
        providerLabel: "anthropic",
        capabilities: ["Chat"],
      },
    ]);

    expect(providers.map((group) => [group.providerPrefix, group.count])).toEqual([
      ["openai", 2],
      ["anthropic", 1],
    ]);

    const openai = providers[0]!;
    expect(openai.capabilities).toEqual(
      expect.arrayContaining([
        { label: "Chat", count: 1 },
        { label: "Text-to-text", count: 1 },
        { label: "Embedding", count: 1 },
      ]),
    );
    expect(openai.capabilities.reduce((sum, cap) => sum + cap.count, 0)).toBeGreaterThan(
      openai.count,
    );
  });

  it("omits capabilities that no model in the provider has", () => {
    const [group] = summarizeInferenceProviders([
      {
        inferenceId: "mistral/mistral-large",
        providerLabel: "mistral",
        capabilities: ["Chat"],
      },
    ]);
    expect(group?.capabilities.map((cap) => cap.label)).toEqual(["Chat"]);
  });
});

describe("applyInferenceCapabilityFilters", () => {
  const rows = [
    {
      inferenceId: "openai/gpt-4o",
      capabilities: ["Chat", "Vision"],
    },
    {
      inferenceId: "openai/text-embedding-3-small",
      capabilities: ["Embedding"],
    },
  ];

  it("keeps faceted counts on the full set and narrows rows with AND matching", () => {
    const result = applyInferenceCapabilityFilters(rows, ["Chat", "Vision"]);
    expect(result.rows.map((row) => row.inferenceId)).toEqual(["openai/gpt-4o"]);
    expect(result.capabilityCounts.Chat).toBe(1);
    expect(result.capabilityCounts.Embedding).toBe(1);
    expect(result.capabilityCounts.Vision).toBe(1);
  });

  it("returns every row when no capability is selected", () => {
    const result = applyInferenceCapabilityFilters(rows, []);
    expect(result.rows).toHaveLength(2);
    expect(result.capabilityCounts.Chat).toBe(1);
  });
});

describe("sortAdminInferenceRows", () => {
  const rows = [
    { name: "Beta", updatedAt: "2024-01-01T00:00:00.000Z", firstPromotedAt: "2024-03-01T00:00:00.000Z" },
    { name: "Alpha", updatedAt: "2024-06-01T00:00:00.000Z" },
    { name: "Gamma" },
  ];

  it("sorts by last updated descending and keeps undated rows last", () => {
    const sorted = sortAdminInferenceRows(rows, "updatedAt", "desc");
    expect(sorted.map((row) => row.name)).toEqual(["Alpha", "Beta", "Gamma"]);
  });

  it("sorts by name when the sort key is not a date", () => {
    const sorted = sortAdminInferenceRows(rows, "name", "asc");
    expect(sorted.map((row) => row.name)).toEqual(["Alpha", "Beta", "Gamma"]);
  });
});
