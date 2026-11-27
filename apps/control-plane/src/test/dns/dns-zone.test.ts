import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  OUTPUT_PATH,
  checkFixture,
  publishZone,
  renderZone,
} from "../../../../../scripts/dns/zone-lib.ts";

const env = {
  AGENT_HOST: "example.com",
  PUBLIC_ORIGIN: "https://app.example.com",
};

describe("dns zone scripts", () => {
  afterEach(async () => {
    await rm(OUTPUT_PATH, { force: true });
  });

  it("matches the golden file without opening a socket", async () => {
    const fetchImpl = vi.fn();
    const text = await renderZone({
      env,
      capFile: "scripts/dns/fixtures/cap.json",
      fetchImpl,
      write: false,
    });
    const golden = await readFile("scripts/dns/fixtures/agent-access.zone", "utf8");
    expect(text).toBe(golden);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("refuses to render without AGENT_HOST and does not write the zone", async () => {
    await expect(
      renderZone({
        env: { PUBLIC_ORIGIN: "https://app.example.com" },
        capFile: "scripts/dns/fixtures/cap.json",
        write: true,
      }),
    ).rejects.toThrow(/AGENT_HOST/);
    await expect(stat(OUTPUT_PATH)).rejects.toThrow();
  });

  it("does not call fetch on a dry-run publish", async () => {
    const fetchImpl = vi.fn();
    const zoneText = await renderZone({
      env,
      capFile: "scripts/dns/fixtures/cap.json",
      write: false,
    });
    const result = await publishZone({ apply: false, zoneText, fetchImpl });
    expect(result.applied).toBe(false);
    expect(result.changes.length).toBeGreaterThan(0);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("fails verification when cap-sha256 does not match the fixture", async () => {
    const dir = await mkdtemp(join(tmpdir(), "dns-"));
    const errors = checkFixture(
      [
        {
          name: "_wisestack._mcp._agents.example.com",
          type: "SVCB",
          alpn: "mcp",
          port: "443",
          cap: "https://app.example.com/.well-known/wisestack-capabilities.json",
          capSha256: "deadbeef",
        },
        {
          name: "_wisestack._a2a._agents.example.com",
          type: "SVCB",
          alpn: "a2a",
          port: "443",
          cap: "https://app.example.com/.well-known/agent-card.json",
        },
        { name: "_index._agents.example.com", type: "TXT", value: "v=aid1; agents=wisestack" },
        { name: "_ans.agent.example.com", type: "TXT", value: "v=ans1; version=v1.0.0; p=mcp,a2a" },
      ],
      "abc123",
    );
    expect(errors).toContain("cap-sha256 mismatch");
    await rm(dir, { recursive: true, force: true });
  });
});
