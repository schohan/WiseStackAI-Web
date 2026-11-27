import { describe, expect, it } from "vitest";
import { executionPlaneError } from "./error-body";

describe("executionPlaneError", () => {
  it("reads a flat mock body", () => {
    expect(executionPlaneError({ error: "not_found", job_id: "job_1" })).toEqual({
      code: "not_found",
      issues: undefined,
      contract: undefined,
    });
  });

  it("unwraps a FastAPI detail object", () => {
    expect(
      executionPlaneError({
        detail: { error: "not_found", job_id: "job_1" },
      }),
    ).toEqual({
      code: "not_found",
      issues: undefined,
      contract: undefined,
    });
  });

  it("keeps schema issues from a detail object", () => {
    const issues = [{ loc: ["run_id"], msg: "required" }];
    expect(
      executionPlaneError({
        detail: { error: "schema_violation", contract: "EvalRunRequest", issues },
      }),
    ).toEqual({
      code: "schema_violation",
      issues,
      contract: "EvalRunRequest",
    });
  });

  it("keeps a FastAPI validation list as issues", () => {
    const detail = [{ loc: ["body"], msg: "field required", type: "missing" }];
    expect(executionPlaneError({ detail })).toEqual({
      code: undefined,
      issues: detail,
      contract: undefined,
    });
  });
});
