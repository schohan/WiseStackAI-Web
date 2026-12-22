import { createServer, type AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const target = vi.hoisted(() => ({ url: "" }));
vi.mock("./config", async (original) => ({
  ...(await original<typeof import("./config")>()),
  databaseEnv: { get DATABASE_URL() { return target.url; } },
}));

/** A port nothing listens on. */
async function closedPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

describe("isDatabaseReachable", () => {
  beforeEach(() => {
    vi.resetModules();
    // Unit tests normally never connect by themselves.
    vi.stubEnv("VITEST", "false");
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("SKIP_MONGO_AUTO_CONNECT", "false");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("gives up after the wait, not after the driver's 10 seconds", async () => {
    target.url = `mongodb://127.0.0.1:${await closedPort()}/app?replicaSet=rs0`;
    const { isDatabaseReachable } = await import("./db-config");
    const startedAt = performance.now();
    expect(await isDatabaseReachable(200)).toBe(false);
    expect(performance.now() - startedAt).toBeLessThan(2_000);
  });

  it("connects, and reports no problem", async () => {
    target.url = process.env.DATABASE_URL!;
    const { isDatabaseReachable, getDatabaseProblem, getMongoClient } = await import("./db-config");
    expect(await isDatabaseReachable(10_000)).toBe(true);
    expect(getDatabaseProblem()).toBeNull();
    await getMongoClient().close();
  });
});
