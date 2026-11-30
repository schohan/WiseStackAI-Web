import { randomUUID } from "node:crypto";
import { type Db, ObjectId } from "mongodb";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { getFileStorageProvider } from "../../../../modules/file-storage";
import { safeFileName } from "../../../../modules/file-storage/safe-file-name";
import type { StoredFileRef } from "../../../../modules/file-storage/types";
import {
  DATASET_SOURCE_DOCUMENTS_COLLECTION,
  type DatasetSourceDocument,
} from "../../../golden-synthesis/workflows/synthesis/golden-synthesis.schema";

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

export class CaseFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CaseFileError";
  }
}

export function isImageMimeType(mimeType: string): boolean {
  return mimeType.startsWith("image/");
}

/** The file's real type from its first bytes, so a renamed file can't pass as an image. */
export function detectCaseFileType(data: Buffer): CaseFileMimeType | null {
  return CASE_FILE_TYPES.find((type) => type.magic(data))?.mimeType ?? null;
}

export function parseCaseFiles(value: unknown): CaseFile[] | { error: string } {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return { error: '"files" must be an array' };
  const files: CaseFile[] = [];
  for (const item of value) {
    const row = item as Partial<CaseFile> | null;
    if (!row || typeof row !== "object" || typeof row.fileId !== "string" || !ObjectId.isValid(row.fileId)) {
      return { error: '"files" items need a valid "fileId"' };
    }
    if (!CASE_FILE_TYPES.some((type) => type.mimeType === row.mimeType)) {
      return { error: `"files" item ${row.fileId} has an unsupported type` };
    }
    files.push({ fileId: row.fileId, name: typeof row.name === "string" && row.name ? row.name : "file", mimeType: row.mimeType as CaseFileMimeType });
  }
  return files;
}

function refOf(doc: DatasetSourceDocument): StoredFileRef {
  return {
    storageProvider: doc.storageProvider,
    storageKey: doc.storageKey,
    mimeType: doc.mimeType,
    originalName: doc.originalName,
    sizeBytes: doc.sizeBytes,
  };
}

export class CaseFileService {
  constructor(
    private readonly db: Db,
    private readonly orgId: ObjectId,
  ) {}

  private col() {
    return this.db.collection<DatasetSourceDocument>(DATASET_SOURCE_DOCUMENTS_COLLECTION);
  }

  async upload(
    input: { teamId: ObjectId | null; fileName: string; data: Buffer },
    ctx: { actorId: ObjectId; headers: Headers },
  ): Promise<CaseFile & { sizeBytes: number }> {
    const mimeType = detectCaseFileType(input.data);
    if (!mimeType) throw new CaseFileError("Upload a PNG, JPEG, WebP or GIF image, or a PDF.");
    const name = safeFileName(input.fileName);
    const ref = await getFileStorageProvider().put(this.orgId.toString(), `case-files/${randomUUID()}-${name}`, input.data, {
      mimeType,
      originalName: name,
      sizeBytes: input.data.length,
    });
    const now = new Date();
    const doc: DatasetSourceDocument = {
      _id: new ObjectId(),
      organizationId: this.orgId,
      teamId: input.teamId,
      createdBy: ctx.actorId,
      originalName: name,
      mimeType,
      sizeBytes: input.data.length,
      storageProvider: ref.storageProvider,
      storageKey: ref.storageKey,
      status: "uploaded",
      purpose: "case_file",
      createdAt: now,
      updatedAt: now,
    };
    await this.col().insertOne(doc);
    await new AuditLogRepository(this.db).log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "dataset.file.uploaded",
        resourceType: "datasetSourceDocument",
        resourceId: doc._id,
        after: { originalName: name, mimeType },
        headers: ctx.headers,
      }),
    );
    return { fileId: doc._id.toString(), name, mimeType, sizeBytes: doc.sizeBytes };
  }

  /** The stored file, or null when it is missing, expired or belongs to another organisation. */
  async find(fileId: string): Promise<DatasetSourceDocument | null> {
    if (!ObjectId.isValid(fileId)) return null;
    const doc = await this.col().findOne({ _id: new ObjectId(fileId), organizationId: this.orgId, purpose: "case_file" });
    return doc && doc.status !== "expired" ? doc : null;
  }

  async read(fileId: string): Promise<{ data: Buffer; mimeType: string; name: string } | null> {
    const doc = await this.find(fileId);
    if (!doc) return null;
    return { data: await getFileStorageProvider().read(refOf(doc)), mimeType: doc.mimeType, name: doc.originalName };
  }

  /**
   * Download links for the execution plane, one per file id. Ids that are missing or expired
   * are returned separately so a run can stop with a clear reason instead of dropping images.
   */
  async downloadUrls(fileIds: string[], expiresInSeconds = 6 * 3600): Promise<{ urls: Map<string, string>; missing: string[] }> {
    const unique = [...new Set(fileIds)];
    const valid = unique.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
    const docs = await this.col()
      .find({ _id: { $in: valid }, organizationId: this.orgId, purpose: "case_file", status: { $ne: "expired" } })
      .toArray();
    const storage = getFileStorageProvider();
    const urls = new Map<string, string>();
    for (const doc of docs) urls.set(doc._id.toString(), await storage.getSignedUrl(refOf(doc), { expiresInSeconds }));
    return { urls, missing: unique.filter((id) => !urls.has(id)) };
  }
}

/**
 * Deletes case files older than each organisation's file retention setting. The rows stay,
 * marked expired, so cases that used them can say why their file is gone.
 */
export async function purgeExpiredCaseFiles(db: Db, now = new Date()): Promise<{ expired: number }> {
  const orgs = await db
    .collection<{ _id: ObjectId; settings?: { operational?: { fileRetentionDays?: number | null } } }>("organizations")
    .find({ "settings.operational.fileRetentionDays": { $gt: 0 } }, { projection: { "settings.operational.fileRetentionDays": 1 } })
    .toArray();
  const storage = getFileStorageProvider();
  const col = db.collection<DatasetSourceDocument>(DATASET_SOURCE_DOCUMENTS_COLLECTION);
  let expired = 0;
  for (const org of orgs) {
    const days = org.settings?.operational?.fileRetentionDays ?? 0;
    const cutoff = new Date(now.getTime() - days * 86_400_000);
    const docs = await col
      .find({ organizationId: org._id, purpose: "case_file", status: { $ne: "expired" }, createdAt: { $lt: cutoff } })
      .limit(500)
      .toArray();
    for (const doc of docs) {
      await storage.delete(refOf(doc)).catch(() => undefined);
      await col.updateOne({ _id: doc._id }, { $set: { status: "expired", updatedAt: now } });
      expired += 1;
    }
  }
  return { expired };
}
