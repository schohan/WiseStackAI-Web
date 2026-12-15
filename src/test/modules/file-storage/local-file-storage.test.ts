import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LocalFileStorageProvider } from "../../../lib/modules/file-storage/local-file-storage";
import { resetFileStorageProviderForTests } from "../../../lib/modules/file-storage";
import { S3FileStorageProvider } from "../../../lib/modules/file-storage/s3-file-storage";

describe("LocalFileStorageProvider", () => {
  let dir: string;

  afterEach(async () => {
    resetFileStorageProviderForTests();
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it("round-trips put and read", async () => {
    dir = await mkdtemp(join(tmpdir(), "ws-upload-"));
    const storage = new LocalFileStorageProvider(dir);
    const data = Buffer.from("hello world");
    const ref = await storage.put("org1", "doc-1.txt", data, {
      mimeType: "text/plain",
      originalName: "doc-1.txt",
      sizeBytes: data.length,
    });
    const read = await storage.read(ref);
    expect(read.toString()).toBe("hello world");
  });

});

describe("S3FileStorageProvider", () => {
  it("puts encrypted objects under the org prefix and reads them back", async () => {
    const sent: Array<{ name: string; input: Record<string, unknown> }> = [];
    const client = {
      send: async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
        sent.push({ name: command.constructor.name, input: command.input });
        return command.constructor.name === "GetObjectCommand"
          ? { Body: { transformToByteArray: async () => new Uint8Array(Buffer.from("img")) } }
          : {};
      },
    };
    const storage = new S3FileStorageProvider({ bucket: "b", prefix: "uploads", client: client as never });
    const ref = await storage.put("org1", "r.png", Buffer.from("img"), { mimeType: "image/png", originalName: "r.png", sizeBytes: 3 });
    expect(ref).toMatchObject({ storageProvider: "s3", storageKey: "uploads/org1/r.png" });
    expect(sent[0]).toMatchObject({ name: "PutObjectCommand", input: { Bucket: "b", Key: "uploads/org1/r.png", ContentType: "image/png", ServerSideEncryption: "AES256" } });
    expect((await storage.read(ref)).toString()).toBe("img");
    await storage.delete(ref);
    expect(sent.map((call) => call.name)).toEqual(["PutObjectCommand", "GetObjectCommand", "DeleteObjectCommand"]);
  });

  it("leaves out the AWS-only encryption header for an S3-compatible endpoint", async () => {
    const sent: Array<Record<string, unknown>> = [];
    const client = { send: async (command: { input: Record<string, unknown> }) => (sent.push(command.input), {}) };
    const storage = new S3FileStorageProvider({ bucket: "b", endpoint: "http://minio:9000", client: client as never });
    await storage.put("org1", "r.png", Buffer.from("img"), { mimeType: "image/png", originalName: "r.png", sizeBytes: 3 });
    expect(sent[0]).not.toHaveProperty("ServerSideEncryption");
  });

  it("builds a path-style client for MinIO", async () => {
    const storage = new S3FileStorageProvider({ bucket: "b", endpoint: "http://minio:9000", forcePathStyle: true, region: "us-east-1" });
    const client = (storage as unknown as { client: { config: { forcePathStyle?: boolean; endpoint?: () => Promise<{ hostname: string; port?: number }> } } }).client;
    expect(client.config.forcePathStyle).toBe(true);
    expect((await client.config.endpoint!()).hostname).toBe("minio");
  });
});
