import { describe, expect, it } from "vitest";
import { parseTheme, themeDocumentState } from "./theme";

describe("parseTheme", () => {
	it("accepts the three appearance choices", () => {
		expect(parseTheme("system")).toBe("system");
		expect(parseTheme("light")).toBe("light");
		expect(parseTheme("dark")).toBe("dark");
	});

	it("rejects anything else so the default stays system", () => {
		expect(parseTheme(undefined)).toBeNull();
		expect(parseTheme("")).toBeNull();
		expect(parseTheme("sepia")).toBeNull();
	});
});

describe("themeDocumentState", () => {
	it("leaves system unresolved for the boot script", () => {
		expect(themeDocumentState("system")).toEqual({
			className: "",
			colorScheme: "light dark",
		});
	});

	it("pins light and dark before paint", () => {
		expect(themeDocumentState("light").className).toBe("");
		expect(themeDocumentState("light").colorScheme).toBe("light");
		expect(themeDocumentState("dark")).toEqual({
			className: "dark",
			colorScheme: "dark",
		});
	});
});
