import { describe, expect, it } from "vitest";
import { GOLDEN_DATASET_CASE_KINDS } from "../golden-dataset.schema";
import { GoldenDatasetService } from "../golden-dataset.service";
import { SAMPLE_DATASET_CATALOG, loadSampleRows } from ".";

describe("curated sample catalog", () => {
  it("loads canonical, scenario-tagged rows for every catalog entry", async () => {
    for (const entry of SAMPLE_DATASET_CATALOG) {
      const rows = await loadSampleRows(entry.id);

      expect(rows).toHaveLength(entry.sampleCount);
      expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
      expect(GoldenDatasetService.parseSamples(rows, "json")).toEqual(rows);

      for (const row of rows) {
        expect(row.id).toMatch(new RegExp(`^${entry.id.toLowerCase()}-\\d{2}$`));
        expect(GOLDEN_DATASET_CASE_KINDS).toContain(row.kind);
        expect(row.metadata).toMatchObject({
          scenarioId: entry.id,
          catalog: "curated",
        });
        expect(row.tags).toContain(entry.id.toLowerCase());
        expect(row.tags.length).toBeGreaterThan(1);
      }
    }
  });
});
