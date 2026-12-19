import { describe, expect, it } from "vitest";
import { nameFromFile, passagesOf } from "./intake-text";

describe("nameFromFile", () => {
	it("turns a file name into words", () => {
		expect(nameFromFile("support_questions-v2.csv")).toBe("Support questions v2");
		expect(nameFromFile("Q3.report.final.pdf")).toBe("Q3.report.final");
	});
});

describe("passagesOf", () => {
	it("splits on lines of three dashes only", () => {
		expect(passagesOf("One\n---\nTwo - with --- dashes\n\n--- \nThree\n---\n")).toEqual(["One", "Two - with --- dashes", "Three"]);
		expect(passagesOf("  \n---\n ")).toEqual([]);
	});
});
