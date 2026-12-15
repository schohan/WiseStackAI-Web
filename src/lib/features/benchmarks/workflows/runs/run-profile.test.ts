import { describe, expect, it } from "vitest";
import {
  QUICK_CHECK_CASES,
  applyRunProfile,
  casesToRun,
  detectRunProfile,
  limitCases,
  normalizeCaseLimit,
  readRunProfile,
} from "./run-profile";

describe("run profiles", () => {
  it("sets repetitions and temperature, and keeps every other control", () => {
    const current = { runsPerSample: 1, seed: 7, timeoutSeconds: 30, caseLimit: QUICK_CHECK_CASES, temperature: 0.7 };
    expect(applyRunProfile("consistency", current)).toEqual({
      runsPerSample: 3, temperature: 0, seed: 7, timeoutSeconds: 30, caseLimit: QUICK_CHECK_CASES, runProfile: "consistency",
    });
    expect(applyRunProfile("balanced", current)).toEqual({
      runsPerSample: 1, seed: 7, timeoutSeconds: 30, caseLimit: QUICK_CHECK_CASES, runProfile: "balanced",
    });
  });

  it("reads the profile back from the settings, and calls hand edits custom", () => {
    expect(detectRunProfile({ runsPerSample: 1 })).toBe("balanced");
    expect(detectRunProfile({ runsPerSample: 0 })).toBe("balanced");
    expect(detectRunProfile({ runsPerSample: 3, temperature: 0 })).toBe("consistency");
    expect(detectRunProfile({ runsPerSample: 2 })).toBe("custom");
    expect(detectRunProfile({ runsPerSample: 1, temperature: 0.2 })).toBe("custom");
    expect(detectRunProfile({ runsPerSample: 3, temperature: 0.5 })).toBe("custom");
  });

  it("accepts only known profile names", () => {
    expect(readRunProfile("consistency")).toBe("consistency");
    expect(readRunProfile("lowest_cost")).toBeUndefined();
    expect(readRunProfile(3)).toBeUndefined();
  });
});

describe("case limit", () => {
  it("keeps the first N cases so result indexes still point at the same cases", () => {
    const cases = Array.from({ length: 30 }, (_, index) => index);
    expect(limitCases(cases, 20)).toEqual(cases.slice(0, 20));
    expect(limitCases(cases, 50)).toBe(cases);
    expect(limitCases(cases, undefined)).toBe(cases);
  });

  it("counts the cases a run sends, for estimates", () => {
    expect(casesToRun(94, 20)).toBe(20);
    expect(casesToRun(9, 20)).toBe(9);
    expect(casesToRun(94, undefined)).toBe(94);
  });

  it("treats anything but a positive whole number as no limit", () => {
    for (const bad of [0, -5, 2.5, "20", null, Number.NaN]) {
      expect(normalizeCaseLimit(bad)).toBeUndefined();
      expect(casesToRun(40, bad as number)).toBe(40);
    }
    expect(normalizeCaseLimit(20)).toBe(20);
  });
});
