import { describe, expect, it } from "vitest";
import { quickComparePromptReturnPath } from "./quick-compare-prompt-return";

const workspaceId = "ws1";
const expected = "/app/workspaces/ws1/quick-compare/new";

describe("quickComparePromptReturnPath", () => {
	it("accepts this workspace's new-match path", () => {
		expect(quickComparePromptReturnPath(workspaceId, expected)).toBe(expected);
		expect(quickComparePromptReturnPath(workspaceId, `${expected}?promptId=p1`)).toBe(expected);
	});

	it("rejects other paths and absolute urls", () => {
		expect(quickComparePromptReturnPath(workspaceId, "/app/workspaces/ws1/prompts")).toBeNull();
		expect(quickComparePromptReturnPath(workspaceId, "/app/workspaces/other/quick-compare/new")).toBeNull();
		expect(quickComparePromptReturnPath(workspaceId, "https://evil.example/app/workspaces/ws1/quick-compare/new")).toBeNull();
		expect(quickComparePromptReturnPath(workspaceId, "//evil.example/app/workspaces/ws1/quick-compare/new")).toBeNull();
		expect(quickComparePromptReturnPath(workspaceId, null)).toBeNull();
	});
});
