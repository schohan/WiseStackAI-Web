/** Route builders for Model Registry and Model Collections. */

export const REGISTRY_ROUTES = {
	hub: "/app/registry",
	modelDetail: (modelRef: string) => `/app/registry/${encodeURIComponent(modelRef)}`,
	collections: (collectionId?: string) => {
		if (!collectionId) return "/app/collections";
		const params = new URLSearchParams({ collection: collectionId });
		return `/app/collections?${params.toString()}`;
	},
} as const;

export function isRegistryPath(pathname: string): boolean {
	return pathname === "/app/registry" || pathname.startsWith("/app/registry/");
}

export function isModelCollectionsPath(pathname: string): boolean {
	return pathname === "/app/collections" || pathname.startsWith("/app/collections/");
}
