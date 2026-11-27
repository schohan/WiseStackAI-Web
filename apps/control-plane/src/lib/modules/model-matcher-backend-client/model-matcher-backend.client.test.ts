import { afterEach, describe, expect, it, vi } from "vitest";
import { ModelMatcherBackendError } from "./model-matcher-backend.schema";
import { ModelMatcherBackendClient } from "./model-matcher-backend.client";

describe("ModelMatcherBackendClient status contract", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("accepts a status body that omits unset fields", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              job_id: "job-1",
              status: "queued",
              progress: 0,
              started_at: "2026-10-21T16:11:16.000000+00:00",
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
      ),
    );

    const client = new ModelMatcherBackendClient("http://plane.test", "token");
    await expect(client.getStatus("job-1")).resolves.toMatchObject({
      job_id: "job-1",
      status: "queued",
    });
  });

  it("reports null status fields as a bad gateway response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              job_id: "job-1",
              status: "queued",
              progress: 0,
              message: null,
              started_at: "2026-10-21T16:11:16.000000+00:00",
              completed_at: null,
              error_message: null,
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
      ),
    );
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const client = new ModelMatcherBackendClient("http://plane.test", "token");

    const error = await client.getStatus("job-1").catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ModelMatcherBackendError);
    expect(error).toMatchObject({ statusCode: 502, code: "invalid_response" });
    expect((error as ModelMatcherBackendError).message).toContain("completed_at");
    expect(errorSpy).toHaveBeenCalled();
  });
});
