import { EMPTY_MODEL_ACCESS, modelAccessGap, type ModelAccess, type ModelAccessFacts } from "./model-access";

const cache = new Map<string, Promise<ModelAccess>>();

/** The org's model access lists, fetched once per page load and org. Falls back to no lists on error. */
export function fetchModelAccess(orgId: string): Promise<ModelAccess> {
	let pending = cache.get(orgId);
	if (!pending) {
		pending = fetch(`/api/orgs/${orgId}/model-access`)
			.then(async (res) => (res.ok ? ((await res.json()) as { access: ModelAccess }).access : EMPTY_MODEL_ACCESS))
			.catch(() => EMPTY_MODEL_ACCESS);
		cache.set(orgId, pending);
	}
	return pending;
}

/** Picker wording for a model the org's lists hide. */
export function modelAccessGapLabel(model: ModelAccessFacts, access: ModelAccess | null): string | null {
	const gap = modelAccessGap(model, access);
	if (gap === "creator") return "creator not allowed by your organization";
	if (gap === "host") return "no hosting provider allowed by your organization";
	return null;
}
