import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { FileMeta, FileStorageProvider, StoredFileRef } from "./types";

export interface S3StorageOptions {
  bucket: string;
  /** Optional key prefix, e.g. "uploads/". */
  prefix?: string;
  client?: S3Client;
  region?: string;
  /** S3-compatible endpoint (SeaweedFS, MinIO, R2, GCS). Unset: AWS. */
  endpoint?: string;
  forcePathStyle?: boolean;
}

/**
 * Object storage: AWS S3, or any S3-compatible store given an `endpoint` (SeaweedFS, Cloudflare R2,
 * GCS through its S3 API). Credentials and region come from the standard AWS environment
 * (AWS_REGION, AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY, or role credentials). The worker reads
 * files back with `read`.
 */
export class S3FileStorageProvider implements FileStorageProvider {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly prefix: string;
  /** AWS takes the SSE-S3 header; other stores encrypt at rest themselves and self-hosted ones may reject it. */
  private readonly sendEncryptionHeader: boolean;

  constructor(options: S3StorageOptions) {
    this.bucket = options.bucket;
    this.prefix = options.prefix ? options.prefix.replace(/^\/+/, "").replace(/\/?$/, "/") : "";
    this.sendEncryptionHeader = !options.endpoint;
    this.client =
      options.client ??
      new S3Client({
        ...(options.region ? { region: options.region } : {}),
        ...(options.endpoint ? { endpoint: options.endpoint } : {}),
        ...(options.forcePathStyle ? { forcePathStyle: true } : {}),
      });
  }

  async put(orgId: string, key: string, data: Buffer, meta: FileMeta): Promise<StoredFileRef> {
    const storageKey = `${this.prefix}${orgId}/${key}`;
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
        Body: data,
        ContentType: meta.mimeType,
        ContentLength: meta.sizeBytes,
        ...(this.sendEncryptionHeader ? { ServerSideEncryption: "AES256" as const } : {}),
      }),
    );
    return { storageProvider: "s3", storageKey, mimeType: meta.mimeType, originalName: meta.originalName, sizeBytes: meta.sizeBytes };
  }

  async delete(ref: StoredFileRef): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: ref.storageKey }));
  }

  async read(ref: StoredFileRef): Promise<Buffer> {
    const response = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: ref.storageKey }));
    if (!response.Body) throw new Error(`S3 object ${ref.storageKey} has no body`);
    return Buffer.from(await response.Body.transformToByteArray());
  }
}
