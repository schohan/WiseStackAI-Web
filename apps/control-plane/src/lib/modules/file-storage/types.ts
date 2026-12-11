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

  delete(ref: StoredFileRef): Promise<void>;

  read(ref: StoredFileRef): Promise<Buffer>;
}
