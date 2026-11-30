import { describe, expect, it } from "vitest";
import { readImportRequest } from "./import-request";

describe("readImportRequest", () => {
  it("accepts arrays for every format and file text for CSV and JSONL", () => {
    expect(readImportRequest({ format: "json", samples: [] })).toEqual({ format: "json", data: [] });
    expect(readImportRequest({ format: "csv", samples: "a,b", source: "production_logs" })).toEqual({
      format: "csv",
      data: "a,b",
      source: "production_logs",
    });
  });

  it("rejects unknown formats, sources and JSON text", () => {
    expect(readImportRequest({ format: "xml", samples: [] })).toHaveProperty("error");
    expect(readImportRequest({ format: "json", samples: [], source: "ragas" })).toHaveProperty("error");
    expect(readImportRequest({ format: "json", samples: "[]" })).toHaveProperty("error");
  });
});
