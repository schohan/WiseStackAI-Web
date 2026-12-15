/** Human-readable label for RBAC role slugs (e.g. org_admin → Org Admin). */
export function formatRoleName(name: string): string {
	return name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
