import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LocalFileStorageProvider } from "../../../lib/modules/file-storage/local-file-storage";
import { resetFileStorageProviderForTests } from "../../../lib/modules/file-storage";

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
});
