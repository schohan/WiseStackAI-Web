export type StorageProvider = "local" | "s3" | "gcs";

export interface FileMeta {
  mimeType: string;
  originalName: string;
  sizeBytes: number;
}

export interface StoredFileRef {
  storageProvider: StorageProvider;
  storageKey: string;
  mimeType: string;
  originalName: string;
  sizeBytes: number;
}

export interface FileStorageProvider {
  put(
    orgId: string,
    key: string,
    data: Buffer,
    meta: FileMeta,
  ): Promise<StoredFileRef>;

  /** Local provider returns a file:// path; cloud providers return signed HTTPS URLs. */
  getSignedUrl(ref: StoredFileRef, opts?: { expiresInSeconds?: number }): Promise<string>;

  delete(ref: StoredFileRef): Promise<void>;

  read(ref: StoredFileRef): Promise<Buffer>;
}
