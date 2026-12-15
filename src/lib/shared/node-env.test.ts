import { describe, expect, it } from "vitest";
import {
  isDeployEnv,
  isDevelopmentEnv,
  isProductionEnv,
  isStagingEnv,
  isTestEnv,
  normalizeNodeEnv,
} from "./node-env";

describe("node-env", () => {
  it("accepts short and full names, ignoring case and spaces", () => {
    for (const v of ["dev", "development", " DEV ", "Development"]) expect(normalizeNodeEnv(v)).toBe("development");
    for (const v of ["prod", "production", "PROD", " Production "]) expect(normalizeNodeEnv(v)).toBe("production");
    for (const v of ["stage", "staging", "STAGE", " Staging "]) expect(normalizeNodeEnv(v)).toBe("staging");
    for (const v of ["test", "TEST", " Test "]) expect(normalizeNodeEnv(v)).toBe("test");
  });

  it("treats anything else as other", () => {
    for (const v of [undefined, null, "", "local", "produ", "testing"]) expect(normalizeNodeEnv(v)).toBe("other");
    expect(isProductionEnv("staging")).toBe(false);
    expect(isDevelopmentEnv(undefined)).toBe(false);
    expect(isTestEnv("prod")).toBe(false);
  });

  it("has a predicate per mode", () => {
    expect(isProductionEnv("prod")).toBe(true);
    expect(isDevelopmentEnv("dev")).toBe(true);
    expect(isStagingEnv("stage")).toBe(true);
    expect(isTestEnv("test")).toBe(true);
    expect(isDeployEnv("stage")).toBe(true);
    expect(isDeployEnv("prod")).toBe(true);
    expect(isDeployEnv("dev")).toBe(false);
    expect(isDeployEnv("test")).toBe(false);
  });
});
