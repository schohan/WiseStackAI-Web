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
import { CASE_FILE_TYPES, type CaseFile, type CaseFileMimeType } from "./case-file-refs";

export { CASE_FILE_TYPES, parseCaseFiles, type CaseFile, type CaseFileMimeType } from "./case-file-refs";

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
