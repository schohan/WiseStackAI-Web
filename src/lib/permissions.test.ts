import { describe, expect, it } from "vitest";
import {
	canCreateDataset,
	canDeleteDataset,
	canEditDataset,
	canReadQuickCompare,
	canRunBenchmarks,
	canRunQuickCompare,
	hasPermission,
} from "./permissions";

const orgMemberKeys = [
	"project.create",
	"project.read",
	"dataset.create",
	"dataset.read",
	"benchmark.run",
	"benchmark.read",
];

describe("permissions", () => {
	it("grants dataset and benchmark access to org_member permission set", () => {
		const ctx = { permissionKeys: orgMemberKeys };
		expect(canCreateDataset(ctx)).toBe(true);
		expect(canRunBenchmarks(ctx)).toBe(true);
		expect(canEditDataset(ctx)).toBe(false);
		expect(canDeleteDataset(ctx)).toBe(false);
	});

	it("grants project creators dataset access via project.create", () => {
		const ctx = { permissionKeys: ["project.create"] };
		expect(canCreateDataset(ctx)).toBe(true);
		expect(canRunBenchmarks(ctx)).toBe(true);
	});

	it("denies viewers dataset create and benchmark run", () => {
		const ctx = { permissionKeys: ["project.read", "dataset.read", "benchmark.read"] };
		expect(canCreateDataset(ctx)).toBe(false);
		expect(canRunBenchmarks(ctx)).toBe(false);
	});

	it("treats superadmin as having all permissions", () => {
		const ctx = { permissionKeys: [], isSuperadmin: true };
		expect(hasPermission(ctx, "dataset.create")).toBe(true);
		expect(canRunBenchmarks(ctx)).toBe(true);
		expect(canRunQuickCompare(ctx)).toBe(true);
		expect(canReadQuickCompare(ctx)).toBe(true);
	});

	it("gates trial run on quickCompare.run", () => {
		expect(canRunQuickCompare({ permissionKeys: ["quickCompare.run"] })).toBe(true);
		expect(canRunQuickCompare({ permissionKeys: ["quickCompare.read"] })).toBe(false);
		expect(canReadQuickCompare({ permissionKeys: ["quickCompare.read"] })).toBe(true);
	});
});
