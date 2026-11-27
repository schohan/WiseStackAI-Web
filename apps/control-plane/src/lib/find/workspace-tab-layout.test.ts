import { describe, expect, it } from "vitest";
import {
	WORKSPACE_TAB_PANEL_CLASS,
	STANDALONE_APP_PAGE_CLASS,
	STANDALONE_NARROW_PAGE_CLASS,
	workspaceTabPageClass,
	workspaceTabNarrowPageClass,
} from "./workspace-tab-layout";

describe("workspace-tab-layout", () => {
	it("uses full width inside workspace tabs", () => {
		expect(workspaceTabPageClass(true)).toBe(WORKSPACE_TAB_PANEL_CLASS);
		expect(workspaceTabNarrowPageClass(true)).toBe(WORKSPACE_TAB_PANEL_CLASS);
	});

	it("uses standalone page chrome outside workspace shell", () => {
		expect(workspaceTabPageClass(false)).toBe(STANDALONE_APP_PAGE_CLASS);
		expect(workspaceTabNarrowPageClass(false)).toBe(STANDALONE_NARROW_PAGE_CLASS);
	});
});
