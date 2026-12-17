import { describe, expect, it } from "vitest";
import { attachmentLimitProblem, choiceNameProblem, choiceNoteProblem, formatMegabytes } from "./quick-compare-rules";

const MB = 1024 * 1024;
const limits = { maxFiles: 2, maxTotalBytes: 10 * MB };

describe("attachmentLimitProblem", () => {
	it("accepts files within both limits", () => {
		expect(attachmentLimitProblem([], limits)).toBeNull();
		expect(attachmentLimitProblem([{ sizeBytes: 4 * MB }, { sizeBytes: 6 * MB }], limits)).toBeNull();
	});

	it("names how many files to remove", () => {
		expect(attachmentLimitProblem([{}, {}, {}], limits)).toBe("Attach up to 2 files. Remove 1 to continue.");
	});

	it("names the total limit and the current total", () => {
		expect(attachmentLimitProblem([{ sizeBytes: 6 * MB }, { sizeBytes: 5 * MB }], limits)).toBe(
			"Attachments can add up to 10 MB; these come to 11 MB.",
		);
	});

	it("counts a file with no known size as zero", () => {
		expect(attachmentLimitProblem([{ sizeBytes: 9 * MB }, {}], limits)).toBeNull();
	});
});

describe("choice names", () => {
	it("requires a name and caps its length", () => {
		expect(choiceNameProblem("  ")).toMatch(/^Name this choice/);
		expect(choiceNameProblem("Support apology email")).toBeNull();
		expect(choiceNameProblem("x".repeat(81))).toBe("Keep the name to 80 characters.");
	});

	it("caps the note", () => {
		expect(choiceNoteProblem("")).toBeNull();
		expect(choiceNoteProblem("x".repeat(501))).toBe("Keep the note to 500 characters.");
	});
});

describe("formatMegabytes", () => {
	it("rounds large sizes, keeps one decimal under 10 MB, and uses KB under 1 MB", () => {
		expect(formatMegabytes(100 * MB)).toBe("100 MB");
		expect(formatMegabytes(2.5 * MB)).toBe("2.5 MB");
		expect(formatMegabytes(300 * 1024)).toBe("300 KB");
		expect(formatMegabytes(103)).toBe("1 KB");
	});
});
