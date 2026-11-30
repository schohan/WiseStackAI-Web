import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { FileMeta, FileStorageProvider, StoredFileRef } from "./types";

export interface S3StorageOptions {
  bucket: string;
  /** Optional key prefix, e.g. "uploads/". */
  prefix?: string;
  client?: S3Client;
  region?: string;
}

/**
 * Production storage. Credentials and region come from the standard AWS environment
 * (AWS_REGION, AWS_ACCESS_KEY_ID / role credentials). Downloads are presigned GET URLs.
 */
export class S3FileStorageProvider implements FileStorageProvider {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly prefix: string;

  constructor(options: S3StorageOptions) {
    this.bucket = options.bucket;
    this.prefix = options.prefix ? options.prefix.replace(/^\/+/, "").replace(/\/?$/, "/") : "";
    this.client = options.client ?? new S3Client(options.region ? { region: options.region } : {});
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
        ServerSideEncryption: "AES256",
      }),
    );
    return { storageProvider: "s3", storageKey, mimeType: meta.mimeType, originalName: meta.originalName, sizeBytes: meta.sizeBytes };
  }

  async getSignedUrl(ref: StoredFileRef, opts?: { expiresInSeconds?: number }): Promise<string> {
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.bucket, Key: ref.storageKey }), {
      expiresIn: opts?.expiresInSeconds ?? 3600,
    });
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
