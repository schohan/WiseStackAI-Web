import { describe, expect, it } from "vitest";
import {
  MAX_JOB_DURATION_MS,
  MIN_JOB_DURATION_MS,
  randomJobDurationMs,
} from "../src/scenarios/duration";

describe("randomJobDurationMs", () => {
  it("returns values within the 2–10 minute range", () => {
    for (let i = 0; i < 100; i++) {
      const ms = randomJobDurationMs();
      expect(ms).toBeGreaterThanOrEqual(MIN_JOB_DURATION_MS);
      expect(ms).toBeLessThanOrEqual(MAX_JOB_DURATION_MS);
    }
  });
});
