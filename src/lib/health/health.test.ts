import { describe, expect, it } from "vitest";
import { livenessResponse, readinessResponse } from "./health";

describe("public health checks", () => {
  it("reports liveness without touching dependencies", async () => {
    const res = livenessResponse();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("is ready when the database answers", async () => {
    const res = await readinessResponse(async () => ({ ok: 1 }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ready" });
  });

  it("is unavailable when the database fails or hangs, without saying why", async () => {
    const failed = await readinessResponse(async () => {
      throw new Error("connect ECONNREFUSED 10.0.0.5:27017");
    });
    expect(failed.status).toBe(503);
    expect(await failed.text()).toBe(JSON.stringify({ status: "unavailable" }));

    const hung = await readinessResponse(() => new Promise(() => undefined), 20);
    expect(hung.status).toBe(503);
  });
});
