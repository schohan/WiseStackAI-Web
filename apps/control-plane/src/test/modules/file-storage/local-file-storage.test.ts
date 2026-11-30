import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LocalFileStorageProvider } from "../../../lib/modules/file-storage/local-file-storage";
import { resetFileStorageProviderForTests } from "../../../lib/modules/file-storage";
import { S3FileStorageProvider } from "../../../lib/modules/file-storage/s3-file-storage";
import { createFileToken, verifyFileToken } from "../../../lib/modules/file-storage/signed-file-token";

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
    const url = await storage.getSignedUrl(ref);
    expect(url.startsWith("file://")).toBe(true);
    const path = url.replace("file://", "");
    const disk = await readFile(path);
    expect(disk.toString()).toBe("hello world");
  });

  it("hands out signed HTTP links when signing is configured", async () => {
    dir = await mkdtemp(join(tmpdir(), "ws-upload-"));
    const storage = new LocalFileStorageProvider(dir, { baseUrl: "http://cp.test/", secret: "s3cret" });
    const ref = await storage.put("org1", "r.png", Buffer.from("png"), { mimeType: "image/png", originalName: "r.png", sizeBytes: 3 });
    const url = await storage.getSignedUrl(ref, { expiresInSeconds: 60 });
    expect(url.startsWith("http://cp.test/api/files/")).toBe(true);
    const claims = verifyFileToken(url.split("/api/files/")[1], "s3cret");
    expect(claims).toMatchObject({ storageKey: join("org1", "r.png"), mimeType: "image/png" });
  });
});

describe("signed file tokens", () => {
  const claims = { storageKey: "org1/a.png", mimeType: "image/png", expiresAt: 2_000 };

  it("verifies its own tokens and rejects tampering, other secrets and expiry", () => {
    const token = createFileToken(claims, "k");
    expect(verifyFileToken(token, "k", 1_000)).toEqual(claims);
    expect(verifyFileToken(token, "other", 1_000)).toBeNull();
    expect(verifyFileToken(token, "k", 3_000)).toBeNull();
    const [payload, signature] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ k: "org2/b.png", m: "image/png", e: 2_000 })).toString("base64url");
    expect(verifyFileToken(`${forged}.${signature}`, "k", 1_000)).toBeNull();
    expect(verifyFileToken(`${payload}.${signature}.x`, "k", 1_000)).toBeNull();
  });

  it("refuses keys that leave the data folder", () => {
    for (const storageKey of ["../etc/passwd", "/etc/passwd", "org1/../../x"]) {
      expect(verifyFileToken(createFileToken({ ...claims, storageKey }, "k"), "k", 1_000)).toBeNull();
    }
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
});
