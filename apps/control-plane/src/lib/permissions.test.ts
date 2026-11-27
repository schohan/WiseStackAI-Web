import { describe, expect, it } from "vitest";
import {
	canCreateDataset,
	canDeleteDataset,
	canEditDataset,
	canReadModelMatcher,
	canRunEvaluations,
	canRunModelMatcher,
	hasPermission,
} from "./permissions";

const orgMemberKeys = [
	"preset.create",
	"preset.read",
	"dataset.create",
	"dataset.read",
	"evaluation.run",
	"evaluation.read",
];

describe("permissions", () => {
	it("grants dataset and evaluation access to org_member permission set", () => {
		const ctx = { permissionKeys: orgMemberKeys };
		expect(canCreateDataset(ctx)).toBe(true);
		expect(canRunEvaluations(ctx)).toBe(true);
		expect(canEditDataset(ctx)).toBe(false);
		expect(canDeleteDataset(ctx)).toBe(false);
	});

	it("grants workspace creators dataset access via preset.create", () => {
		const ctx = { permissionKeys: ["preset.create"] };
		expect(canCreateDataset(ctx)).toBe(true);
		expect(canRunEvaluations(ctx)).toBe(true);
	});

	it("denies viewers dataset create and evaluation run", () => {
		const ctx = { permissionKeys: ["preset.read", "dataset.read", "evaluation.read"] };
		expect(canCreateDataset(ctx)).toBe(false);
		expect(canRunEvaluations(ctx)).toBe(false);
	});

	it("treats superadmin as having all permissions", () => {
		const ctx = { permissionKeys: [], isSuperadmin: true };
		expect(hasPermission(ctx, "dataset.create")).toBe(true);
		expect(canRunEvaluations(ctx)).toBe(true);
		expect(canRunModelMatcher(ctx)).toBe(true);
		expect(canReadModelMatcher(ctx)).toBe(true);
	});

	it("gates trial run on modelMatcher.run", () => {
		expect(canRunModelMatcher({ permissionKeys: ["modelMatcher.run"] })).toBe(true);
		expect(canRunModelMatcher({ permissionKeys: ["modelMatcher.read"] })).toBe(false);
		expect(canReadModelMatcher({ permissionKeys: ["modelMatcher.read"] })).toBe(true);
	});
});
