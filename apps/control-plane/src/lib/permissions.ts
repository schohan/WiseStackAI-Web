import type { PermissionKey } from "./modules/rbac/rbac.schema";

export interface PermissionContext {
	permissionKeys?: string[];
	isSuperadmin?: boolean;
}

export function hasPermission(
	ctx: PermissionContext,
	permission: PermissionKey,
): boolean {
	if (ctx.isSuperadmin) return true;
	return ctx.permissionKeys?.includes(permission) ?? false;
}

/** Users who can create workspaces should be able to import/upload datasets. */
export function canCreateDataset(ctx: PermissionContext): boolean {
	return hasPermission(ctx, "dataset.create") || hasPermission(ctx, "preset.create");
}

/** Users who can create workspaces should be able to run benchmarks. */
export function canRunBenchmarks(ctx: PermissionContext): boolean {
	return hasPermission(ctx, "benchmark.run") || hasPermission(ctx, "preset.create");
}

export function canReadQuickCompare(ctx: PermissionContext): boolean {
	return hasPermission(ctx, "quickCompare.read");
}

export function canRunQuickCompare(ctx: PermissionContext): boolean {
	return hasPermission(ctx, "quickCompare.run");
}

export function canReadPrompt(ctx: PermissionContext): boolean {
	return hasPermission(ctx, "prompt.read");
}

export function canCreatePrompt(ctx: PermissionContext): boolean {
	return hasPermission(ctx, "prompt.create");
}

export function canEditDataset(ctx: PermissionContext): boolean {
	return hasPermission(ctx, "dataset.update");
}

export function canDeleteDataset(ctx: PermissionContext): boolean {
	return hasPermission(ctx, "dataset.delete");
}

export function canUpdateModelCollection(ctx: PermissionContext): boolean {
	return hasPermission(ctx, "collection.update") || hasPermission(ctx, "preset.update");
}

export function canDeleteModelCollection(ctx: PermissionContext): boolean {
	return hasPermission(ctx, "collection.delete") || hasPermission(ctx, "preset.delete");
}
