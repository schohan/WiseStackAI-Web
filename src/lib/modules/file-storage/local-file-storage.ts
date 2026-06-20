import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { FileMeta, FileStorageProvider, StoredFileRef } from "./types";

export class LocalFileStorageProvider implements FileStorageProvider {
  constructor(private readonly basePath: string) {}

  async put(
    orgId: string,
    key: string,
    data: Buffer,
    meta: FileMeta,
  ): Promise<StoredFileRef> {
    const storageKey = join(orgId, key);
    const fullPath = resolve(this.basePath, storageKey);
    await mkdir(dirname(fullPath), { recursive: true });
    await writeFile(fullPath, data);

    return {
      storageProvider: "local",
      storageKey,
      mimeType: meta.mimeType,
      originalName: meta.originalName,
      sizeBytes: meta.sizeBytes,
    };
  }

  async getSignedUrl(
    ref: StoredFileRef,
    _opts?: { expiresInSeconds?: number },
  ): Promise<string> {
    const fullPath = resolve(this.basePath, ref.storageKey);
    return `file://${fullPath}`;
  }

  async delete(ref: StoredFileRef): Promise<void> {
    const fullPath = resolve(this.basePath, ref.storageKey);
    await unlink(fullPath).catch(() => undefined);
  }

  async read(ref: StoredFileRef): Promise<Buffer> {
    const fullPath = resolve(this.basePath, ref.storageKey);
    return await readFile(fullPath);
  }
}
