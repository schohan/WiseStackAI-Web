import { describe, expect, it } from "vitest";
import {
	PROJECT_TAB_PANEL_CLASS,
	STANDALONE_APP_PAGE_CLASS,
	STANDALONE_NARROW_PAGE_CLASS,
	projectTabPageClass,
	projectTabNarrowPageClass,
} from "./project-tab-layout";

describe("project-tab-layout", () => {
	it("uses full width inside project tabs", () => {
		expect(projectTabPageClass(true)).toBe(PROJECT_TAB_PANEL_CLASS);
		expect(projectTabNarrowPageClass(true)).toBe(PROJECT_TAB_PANEL_CLASS);
	});

	it("uses standalone page chrome outside project shell", () => {
		expect(projectTabPageClass(false)).toBe(STANDALONE_APP_PAGE_CLASS);
		expect(projectTabNarrowPageClass(false)).toBe(STANDALONE_NARROW_PAGE_CLASS);
	});
});
