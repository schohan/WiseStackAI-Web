import { describe, expect, it } from "vitest";
import { matcherPromptReturnPath } from "./matcher-prompt-return";

const workspaceId = "ws1";
const expected = "/app/workspaces/ws1/model-matcher/new";

describe("matcherPromptReturnPath", () => {
	it("accepts this workspace's new-match path", () => {
		expect(matcherPromptReturnPath(workspaceId, expected)).toBe(expected);
		expect(matcherPromptReturnPath(workspaceId, `${expected}?promptId=p1`)).toBe(expected);
	});

	it("rejects other paths and absolute urls", () => {
		expect(matcherPromptReturnPath(workspaceId, "/app/workspaces/ws1/prompts")).toBeNull();
		expect(matcherPromptReturnPath(workspaceId, "/app/workspaces/other/model-matcher/new")).toBeNull();
		expect(matcherPromptReturnPath(workspaceId, "https://evil.example/app/workspaces/ws1/model-matcher/new")).toBeNull();
		expect(matcherPromptReturnPath(workspaceId, "//evil.example/app/workspaces/ws1/model-matcher/new")).toBeNull();
		expect(matcherPromptReturnPath(workspaceId, null)).toBeNull();
	});
});
