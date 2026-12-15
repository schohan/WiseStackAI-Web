import { describe, expect, it } from "vitest";
import { quickComparePromptReturnPath } from "./quick-compare-prompt-return";

const projectId = "ws1";
const expected = "/app/projects/ws1/shortlist/new";

describe("quickComparePromptReturnPath", () => {
	it("accepts this project's new-match path", () => {
		expect(quickComparePromptReturnPath(projectId, expected)).toBe(expected);
		expect(quickComparePromptReturnPath(projectId, `${expected}?promptId=p1`)).toBe(expected);
	});

	it("rejects other paths and absolute urls", () => {
		expect(quickComparePromptReturnPath(projectId, "/app/projects/ws1/prompts")).toBeNull();
		expect(quickComparePromptReturnPath(projectId, "/app/projects/other/shortlist/new")).toBeNull();
		expect(quickComparePromptReturnPath(projectId, "https://evil.example/app/projects/ws1/shortlist/new")).toBeNull();
		expect(quickComparePromptReturnPath(projectId, "//evil.example/app/projects/ws1/shortlist/new")).toBeNull();
		expect(quickComparePromptReturnPath(projectId, null)).toBeNull();
	});
});
