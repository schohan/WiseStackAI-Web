import { fileStorage } from "../../config";
import type { FileStorageProvider } from "./types";
import { LocalFileStorageProvider } from "./local-file-storage";
import { S3FileStorageProvider } from "./s3-file-storage";

let instance: FileStorageProvider | null = null;

export function getFileStorageProvider(): FileStorageProvider {
  if (instance) return instance;

  const provider = fileStorage.provider;
  if (provider === "local") {
    instance = new LocalFileStorageProvider(fileStorage.localPath);
    return instance;
  }
  if (provider === "s3") {
    const bucket = fileStorage.s3Bucket;
    if (!bucket) throw new Error('FILE_STORAGE_PROVIDER "s3" needs FILE_STORAGE_S3_BUCKET.');
    instance = new S3FileStorageProvider({
      bucket,
      prefix: fileStorage.s3Prefix,
      region: fileStorage.s3Region,
      endpoint: fileStorage.s3Endpoint,
      forcePathStyle: fileStorage.s3ForcePathStyle,
    });
    return instance;
  }

  throw new Error(`FILE_STORAGE_PROVIDER "${provider}" is not implemented. Use "local" or "s3".`);
}

export function resetFileStorageProviderForTests(): void {
  instance = null;
}
