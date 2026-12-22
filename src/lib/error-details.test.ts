import { describe, expect, it } from "vitest";
import { describeError, errorDetailsVisible } from "./error-details";

describe("errorDetailsVisible", () => {
  it("shows details under the dev server and in dev and test environments", () => {
    expect(errorDetailsVisible(true, undefined)).toBe(true);
    expect(errorDetailsVisible(false, "dev")).toBe(true);
    expect(errorDetailsVisible(false, "test")).toBe(true);
  });

  it("hides them everywhere else, including when no environment is named", () => {
    for (const environment of ["staging", "production", "", "something", undefined]) {
      expect(errorDetailsVisible(false, environment ?? "")).toBe(false);
    }
  });
});

describe("describeError", () => {
  it("includes the causes", () => {
    const text = describeError(new Error("outer", { cause: new Error("connect ECONNREFUSED") }));
    expect(text).toContain("outer");
    expect(text).toContain("Caused by: Error: connect ECONNREFUSED");
  });

  it("removes the user name and password from a URL", () => {
    const text = describeError(new Error("bad url mongodb+srv://admin:p%40ss@db.example.net/app"));
    expect(text).toContain("mongodb+srv://[redacted]@db.example.net/app");
    expect(text).not.toContain("p%40ss");
  });

  it("copes with no error", () => {
    expect(describeError(null)).toBe("No error was recorded.");
  });
});
