import type { DatasetFormat, DatasetImportSource } from "./golden-dataset.schema";

export interface ImportRequest {
  format: DatasetFormat;
  data: unknown;
  source?: DatasetImportSource;
}

/**
 * The file part of a dataset upload body: `format`, `samples` and an optional `source`.
 * JSON sends an array of rows; CSV and JSONL may send the file text so the server parses it.
 */
export function readImportRequest(body: Record<string, unknown>): ImportRequest | { error: string } {
  const format = body.format;
  if (format !== "json" && format !== "csv" && format !== "jsonl") {
    return { error: "format must be 'json', 'csv', or 'jsonl'" };
  }
  if (body.source !== undefined && body.source !== "production_logs") {
    return { error: "source must be 'production_logs' when set" };
  }
  const samples = body.samples;
  const textAllowed = format !== "json";
  if (!Array.isArray(samples) && !(textAllowed && typeof samples === "string")) {
    return { error: textAllowed ? "samples must be an array or the file text" : "samples must be an array" };
  }
  return { format, data: samples, ...(body.source ? { source: body.source } : {}) };
}
