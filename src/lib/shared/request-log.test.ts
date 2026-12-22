import { describe, expect, it } from "vitest";
import { serializeError } from "./logger";
import { loggablePath } from "./request-log";

describe("loggablePath", () => {
  it("keeps the ids support searches for and drops the query string", () => {
    expect(loggablePath("/api/orgs/6b24116c9ecfedd083e096c1/projects?token=abc")).toBe(
      "/api/orgs/6b24116c9ecfedd083e096c1/projects",
    );
    expect(loggablePath("/runs/34520a24-a6e0-418f-9489-c36b107e7d55")).toBe("/runs/34520a24-a6e0-418f-9489-c36b107e7d55");
    expect(loggablePath("/docs/how-to-compare-two-models")).toBe("/docs/how-to-compare-two-models");
  });

  it("hides secrets that travel in a path", () => {
    expect(loggablePath("/api/auth/reset-password/Zk3vQ9xLm2Rt8WbYc5NdPf7H")).toBe("/api/auth/reset-password/[redacted]");
    expect(loggablePath(`/invite/${"a1".repeat(32)}`)).toBe("/invite/[redacted]");
  });
});

describe("serializeError", () => {
  it("keeps the cause and leaves out request bodies and headers", () => {
    const err = Object.assign(new Error("refused", { cause: new Error("timed out") }), {
      statusCode: 502,
      request: { headers: { authorization: "Bearer sk-live" } },
    });
    const kept = serializeError(err);
    expect(kept).toMatchObject({ type: "Error", message: "refused", statusCode: 502, cause: { message: "timed out" } });
    expect(JSON.stringify(kept)).not.toContain("sk-live");
  });
});
