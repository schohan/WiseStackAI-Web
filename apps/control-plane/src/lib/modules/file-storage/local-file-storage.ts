import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { createFileToken } from "./signed-file-token";
import type { FileMeta, FileStorageProvider, StoredFileRef } from "./types";

export interface LocalSigningOptions {
  /** Origin the execution plane reaches the control plane on, e.g. http://localhost:4321. */
  baseUrl: string;
  secret: string;
}

export class LocalFileStorageProvider implements FileStorageProvider {
  constructor(
    private readonly basePath: string,
    private readonly signing?: LocalSigningOptions,
  ) {}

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

  /** An HTTP link served by `/api/files/<token>` when signing is configured, else a file:// path. */
  async getSignedUrl(
    ref: StoredFileRef,
    opts?: { expiresInSeconds?: number },
  ): Promise<string> {
    if (!this.signing) return `file://${resolve(this.basePath, ref.storageKey)}`;
    const expiresAt = Math.floor(Date.now() / 1000) + (opts?.expiresInSeconds ?? 3600);
    const token = createFileToken({ storageKey: ref.storageKey, mimeType: ref.mimeType, expiresAt }, this.signing.secret);
    return `${this.signing.baseUrl.replace(/\/$/, "")}/api/files/${token}`;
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
