/** Route builders for Model Registry (browse + collections). */

export type RegistryTab = "browse" | "collections";

export const REGISTRY_ROUTES = {
	hub: "/app/registry",
	tab: (tab: RegistryTab, query?: Record<string, string>) => {
		const params = new URLSearchParams({ tab });
		if (query) {
			for (const [key, value] of Object.entries(query)) {
				if (value) params.set(key, value);
			}
		}
		return `/app/registry?${params.toString()}`;
	},
	collections: (collectionId?: string) =>
		REGISTRY_ROUTES.tab("collections", collectionId ? { collectionId } : undefined),
	modelDetail: (modelRef: string) => `/app/registry/${encodeURIComponent(modelRef)}`,
} as const;

export function isRegistryPath(pathname: string): boolean {
	return (
		pathname === "/app/registry" ||
		pathname.startsWith("/app/registry/") ||
		pathname === "/app/collections" ||
		pathname.startsWith("/app/collections/")
	);
}

export function parseRegistryTab(search: string): RegistryTab {
	const tab = new URLSearchParams(search).get("tab");
	return tab === "collections" ? "collections" : "browse";
}
