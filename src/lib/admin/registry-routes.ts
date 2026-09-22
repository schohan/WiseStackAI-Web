/** Route builders for admin Model Registry (staged, inference, refresh). */

export type AdminRegistryTab = "staged" | "inference" | "refresh" | "scoring";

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
	if (tab === "scoring") return "scoring";
	return "staged";
}

export function parseAdminRegistryStagedModelId(search: string): string {
	return new URLSearchParams(search).get("stagedModelId")?.trim() ?? "";
}

export function parseAdminRegistryInferenceRef(search: string): string {
	return new URLSearchParams(search).get("inferenceRef")?.trim() ?? "";
}
