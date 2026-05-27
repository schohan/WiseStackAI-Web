import { describe, expect, it } from "vitest";
import { isTeamContextExemptPath } from "./team-context";

describe("isTeamContextExemptPath", () => {
	it("exempts org admin routes", () => {
		expect(isTeamContextExemptPath("/app/settings")).toBe(true);
		expect(isTeamContextExemptPath("/app/settings/billing")).toBe(true);
		expect(isTeamContextExemptPath("/app/teams")).toBe(true);
		expect(isTeamContextExemptPath("/app/members")).toBe(true);
		expect(isTeamContextExemptPath("/app/admin/tenants")).toBe(true);
	});

	it("requires team context on workflow routes", () => {
		expect(isTeamContextExemptPath("/app/workspaces")).toBe(false);
		expect(isTeamContextExemptPath("/app/evaluations")).toBe(false);
		expect(isTeamContextExemptPath("/app/datasets")).toBe(false);
	});
});
