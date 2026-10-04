import { describe, expect, it } from "vitest";
import { isNavGroupActive, isNavLinkActive, marketingNav, visibleMarketingNav } from "./nav";

describe("visibleMarketingNav", () => {
	it("adds Dashboard only for a signed-in user", () => {
		const signedOut = visibleMarketingNav(false).map((entry) => entry.label);
		const signedIn = visibleMarketingNav(true).map((entry) => entry.label);

		expect(signedOut).toEqual(["Features", "Pricing", "Docs", "Contact"]);
		expect(signedIn).toEqual(["Dashboard", "Features", "Pricing", "Docs", "Contact"]);
	});

	it("points Dashboard at the app home", () => {
		const dashboard = marketingNav.find((entry) => entry.label === "Dashboard");
		expect(dashboard).toMatchObject({ kind: "link", href: "/app", signedInOnly: true });
	});
});

describe("isNavLinkActive", () => {
	const docsHrefs = ["/docs", "/docs/quickstart", "/docs/api", "/changelog"];

	it("highlights the docs page that matches, not the overview", () => {
		expect(isNavLinkActive("/docs", "/docs", docsHrefs)).toBe(true);
		expect(isNavLinkActive("/docs/quickstart", "/docs", docsHrefs)).toBe(false);
		expect(isNavLinkActive("/docs/quickstart", "/docs/quickstart", docsHrefs)).toBe(true);
		expect(isNavLinkActive("/docs/api/rank-models", "/docs/api", docsHrefs)).toBe(true);
		expect(isNavLinkActive("/changelog", "/changelog", docsHrefs)).toBe(true);
	});

	it("treats the dashboard as the app home only", () => {
		expect(isNavLinkActive("/app", "/app")).toBe(true);
		expect(isNavLinkActive("/app/workspaces", "/app")).toBe(true);
		expect(isNavLinkActive("/", "/app")).toBe(false);
		expect(isNavLinkActive("/features", "/features")).toBe(true);
		expect(isNavLinkActive("/contact", "/pricing")).toBe(false);
	});
});

describe("isNavGroupActive", () => {
	it("marks Docs active on guide, reference, and changelog pages", () => {
		const docs = marketingNav.find((entry) => entry.kind === "group" && entry.label === "Docs");
		expect(docs?.kind).toBe("group");
		if (docs?.kind !== "group") return;

		expect(isNavGroupActive("/docs/mcp", docs.links)).toBe(true);
		expect(isNavGroupActive("/changelog", docs.links)).toBe(true);
		expect(isNavGroupActive("/pricing", docs.links)).toBe(false);
	});
});
