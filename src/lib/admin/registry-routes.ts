/** Route builders for admin Model Registry (staged, inference, refresh). */

export type AdminRegistryTab = "staged" | "inference" | "refresh";

export const ADMIN_REGISTRY_ROUTES = {
	hub: "/app/admin/registry",
	tab: (tab: AdminRegistryTab, query?: Record<string, string>) => {
		const params = new URLSearchParams({ tab });
		if (query) {
			for (const [key, value] of Object.entries(query)) {
				if (value) params.set(key, value);
			}
		}
		return `/app/admin/registry?${params.toString()}`;
	},
} as const;

export function parseAdminRegistryTab(search: string): AdminRegistryTab {
	const tab = new URLSearchParams(search).get("tab");
	if (tab === "inference") return "inference";
	if (tab === "refresh") return "refresh";
	return "staged";
}
