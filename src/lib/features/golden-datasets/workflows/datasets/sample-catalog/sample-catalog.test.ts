import { describe, expect, it } from "vitest";
import { GOLDEN_DATASET_CASE_KINDS } from "../golden-dataset.schema";
import { GoldenDatasetService } from "../golden-dataset.service";
import { CURATED_SAMPLE_CATALOG as SAMPLE_DATASET_CATALOG, loadSamplePreview, loadSampleRows } from ".";
import { expectedText, inputText } from "../../../../../../components/datasets/record-text";

const TEMPLATED_INPUT = /Context chunk \d+|Doc excerpt \d+|Task \d+:|Meeting snippet \d+|Prompt variant \d+|Earnings note Q\d:|Policy Q\d:/i;

describe("curated sample catalog", () => {
  it("loads canonical, scenario-tagged rows for every catalog entry", async () => {
    for (const entry of SAMPLE_DATASET_CATALOG) {
      const rows = await loadSampleRows(entry.id);

      expect(rows).toHaveLength(entry.sampleCount);
      expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
      expect(new Set(rows.map((row) => JSON.stringify(row.input))).size).toBe(rows.length);
      expect(new Set(rows.map((row) => JSON.stringify(row.expected))).size).toBeGreaterThan(1);
      expect(GoldenDatasetService.parseSamples(rows, "json")).toEqual(rows);

      for (const row of rows) {
        expect(row.id).toMatch(new RegExp(`^${entry.id.toLowerCase()}-\\d{2}$`));
        expect(GOLDEN_DATASET_CASE_KINDS).toContain(row.kind);
        expect(JSON.stringify(row.input)).not.toMatch(TEMPLATED_INPUT);
        expect(row.metadata).toMatchObject({
          scenarioId: entry.id,
          catalog: "curated",
        });
        expect(row.tags).toContain(entry.id.toLowerCase());
        expect(row.tags.length).toBeGreaterThan(1);
        expect(new Set(row.tags).size).toBe(row.tags.length);

        if (row.kind === "rag") {
          const input = row.input as {
            query?: string;
            retrieved_contexts?: Array<{ id?: string; source?: string; content?: string }>;
          };
          const context = row.context as {
            reference_contexts?: Array<{ id?: string }>;
            reference_context_ids?: string[];
          };
          const expectedValue = row.expected.type === "equals" ? row.expected.value : null;
          const citations =
            expectedValue && typeof expectedValue === "object" && !Array.isArray(expectedValue)
              ? (expectedValue as { citations?: string[] }).citations ?? []
              : [];

          expect(input.query).toEqual(expect.any(String));
          expect(input.query?.toLowerCase()).not.toContain("context chunk");
          expect(input.retrieved_contexts?.length).toBeGreaterThan(0);
          for (const chunk of input.retrieved_contexts ?? []) {
            expect(chunk.id).toEqual(expect.any(String));
            expect(chunk.source).toEqual(expect.any(String));
            expect(chunk.content).toEqual(expect.any(String));
            expect(chunk.content?.length).toBeGreaterThan(20);
          }
          const retrievedIds = new Set((input.retrieved_contexts ?? []).map((chunk) => chunk.id));
          expect(citations.length).toBeGreaterThan(0);
          for (const citation of citations) {
            expect(retrievedIds.has(citation)).toBe(true);
          }
          expect(context.reference_context_ids).toEqual(citations);
          expect(context.reference_contexts?.map((chunk) => chunk.id)).toEqual(citations);
        }

        if (row.kind === "agent") {
          expect(row.expected).toMatchObject({
            type: "equals",
            value: {
              expected_tools: expect.arrayContaining([
                expect.objectContaining({
                  tool_name: expect.any(String),
                  arguments: expect.any(Object),
                }),
              ]),
            },
          });
        }
      }
    }
  });

  it("formats structured sample rows into preview text", async () => {
    for (const entry of SAMPLE_DATASET_CATALOG) {
      const preview = await loadSamplePreview(entry.id, 5);
      expect(preview.length).toBeGreaterThan(0);
      for (const row of preview) {
        const input = inputText(row.input);
        const expected = expectedText(row.expected);
        expect(input.length).toBeGreaterThan(0);
        expect(expected.length).toBeGreaterThan(0);
        expect(input.slice(0, 120)).toBeTypeOf("string");
        expect(expected.slice(0, 120)).toBeTypeOf("string");
      }
    }
  });
});

describe("document samples", () => {
  it("offers receipt, invoice and image Q&A samples whose bundled images store and validate", async () => {
    const { DOCUMENT_SAMPLE_CATALOG, materializeBundledFiles, SAMPLE_DATASET_CATALOG: all } = await import(".");
    const { extractionDatasetProblem } = await import("../../../../../dataset-task-types");
    expect(DOCUMENT_SAMPLE_CATALOG.map((entry) => entry.id).sort()).toEqual(["IMAGE_QA", "INVOICE_EXTRACTION", "RECEIPT_EXTRACTION"]);
    expect(all).toEqual(expect.arrayContaining(DOCUMENT_SAMPLE_CATALOG));

    for (const entry of DOCUMENT_SAMPLE_CATALOG) {
      const rows = await loadSampleRows(entry.id);
      expect(rows).toHaveLength(entry.sampleCount);
      const uploads: string[] = [];
      const stored = await materializeBundledFiles(rows, async (name, data) => {
        uploads.push(name);
        expect(data.subarray(1, 4).toString("latin1")).toBe("PNG");
        return { fileId: "6b0c7f93b3baa4de8e21d4" + String(uploads.length).padStart(2, "0"), name, mimeType: "image/png" };
      });
      expect(new Set(uploads).size).toBe(uploads.length);
      expect(GoldenDatasetService.parseSamples(stored, "json")).toHaveLength(rows.length);
      for (const row of stored) expect(row.files?.[0]?.fileId).toMatch(/^[a-f0-9]{24}$/);
      if (entry.taskType === "field_extraction") {
        expect(extractionDatasetProblem(entry.fieldSchema, stored)).toBeNull();
      }
    }
  });
});
