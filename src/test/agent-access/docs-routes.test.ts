import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dev } from "astro";
import { listCapabilities } from "../../lib/agent-access/catalog.js";

describe("public docs routes", () => {
  let server: Awaited<ReturnType<typeof dev>>;
  let origin: string;

  beforeAll(async () => {
    server = await dev({
      root: fileURLToPath(new URL("../../../", import.meta.url)),
      logLevel: "silent",
      server: { port: 4477, host: "127.0.0.1" },
    });
    origin = `http://127.0.0.1:${server.address.port}`;
  }, 90_000);

  afterAll(async () => {
    await server?.stop();
  }, 30_000);

  it("serves every catalog page and rejects unknown ids", async () => {
    const pages = [
      "/docs",
      "/docs/quickstart",
      "/docs/authentication",
      "/docs/errors",
      "/docs/mcp",
      "/docs/api",
      ...listCapabilities().flatMap((entry) => [`/docs/mcp/${entry.mcpTool}`, `/docs/api/${entry.id}`]),
    ];
    for (const path of pages) {
      const response = await fetch(`${origin}${path}`);
      expect(response.status, path).toBe(200);
      const html = await response.text();
      expect(html).not.toContain("available inside the app once you're signed in");
    }

    const operation = await fetch(`${origin}/docs/api/find-cheap-models`);
    const operationHtml = await operation.text();
    const entry = listCapabilities().find((item) => item.id === "find-cheap-models");
    expect(operationHtml).toContain(entry?.rest.path);
    expect(operationHtml).toContain(entry?.permission);

    expect((await fetch(`${origin}/docs/mcp/not-a-tool`)).status).toBe(404);
    expect((await fetch(`${origin}/docs/api/not-an-op`)).status).toBe(404);
    expect((await fetch(`${origin}/docs/mcp/find-cheap-models`)).status).toBe(404);
  }, 60_000);
});
