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

/** Users who can create workspaces should be able to run evaluations. */
export function canRunEvaluations(ctx: PermissionContext): boolean {
	return hasPermission(ctx, "evaluation.run") || hasPermission(ctx, "preset.create");
}

export function canReadTrials(ctx: PermissionContext): boolean {
	return hasPermission(ctx, "trial.read");
}

export function canRunTrials(ctx: PermissionContext): boolean {
	return hasPermission(ctx, "trial.run");
}

export function canEditDataset(ctx: PermissionContext): boolean {
	return hasPermission(ctx, "dataset.update");
}

export function canDeleteDataset(ctx: PermissionContext): boolean {
	return hasPermission(ctx, "dataset.delete");
}
