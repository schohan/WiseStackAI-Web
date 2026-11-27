import type { FileStorageProvider } from "./types";
import { LocalFileStorageProvider } from "./local-file-storage";

let instance: FileStorageProvider | null = null;

export function getFileStorageProvider(): FileStorageProvider {
  if (instance) return instance;

  const provider = process.env.FILE_STORAGE_PROVIDER ?? "local";
  if (provider === "local") {
    const basePath = process.env.FILE_STORAGE_LOCAL_PATH ?? "./data/uploads";
    instance = new LocalFileStorageProvider(basePath);
    return instance;
  }

  // S3/GCS providers can be added when production credentials are configured.
  throw new Error(
    `FILE_STORAGE_PROVIDER "${provider}" is not implemented yet. Use "local" for development.`,
  );
}

export function resetFileStorageProviderForTests(): void {
  instance = null;
}
