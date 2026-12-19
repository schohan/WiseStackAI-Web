/** How cases name their files. No database or storage here, so the upload form can use it too. */

/**
 * Images and PDF pages attached to test cases and Quick Compares. They go to vision models as
 * they are: reading the document is part of what users test, so there is no OCR step.
 */
export const CASE_FILE_TYPES = [
  { mimeType: "image/png", extensions: [".png"], magic: (b: Buffer) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mimeType: "image/jpeg", extensions: [".jpg", ".jpeg"], magic: (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mimeType: "image/webp", extensions: [".webp"], magic: (b: Buffer) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP" },
  { mimeType: "image/gif", extensions: [".gif"], magic: (b: Buffer) => b.subarray(0, 4).toString("latin1") === "GIF8" },
  { mimeType: "application/pdf", extensions: [".pdf"], magic: (b: Buffer) => b.subarray(0, 5).toString("latin1") === "%PDF-" },
] as const;

export type CaseFileMimeType = (typeof CASE_FILE_TYPES)[number]["mimeType"];

/** How a case refers to a file. */
export interface CaseFile {
  fileId: string;
  name: string;
  mimeType: CaseFileMimeType;
}

export function parseCaseFiles(value: unknown): CaseFile[] | { error: string } {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return { error: '"files" must be an array' };
  const files: CaseFile[] = [];
  for (const item of value) {
    const row = item as Partial<CaseFile> | null;
    if (!row || typeof row !== "object" || typeof row.fileId !== "string" || !/^[0-9a-f]{24}$/i.test(row.fileId)) {
      return { error: '"files" items need a valid "fileId"' };
    }
    if (!CASE_FILE_TYPES.some((type) => type.mimeType === row.mimeType)) {
      return { error: `"files" item ${row.fileId} has an unsupported type` };
    }
    files.push({ fileId: row.fileId, name: typeof row.name === "string" && row.name ? row.name : "file", mimeType: row.mimeType as CaseFileMimeType });
  }
  return files;
}
