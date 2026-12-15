import type { BenchmarkScenarioSummary } from "./types";

const cache = new Map<string, Promise<BenchmarkScenarioSummary[]>>();

/** Catalog benchmark scenarios for the org. Cached per page load; a failed load is retried next call. */
export function listBenchmarkScenarios(orgId: string): Promise<BenchmarkScenarioSummary[]> {
	const cached = cache.get(orgId);
	if (cached) return cached;
	const pending = fetch(`/api/orgs/${orgId}/benchmark-scenarios`)
		.then(async (res) => {
			if (!res.ok) throw new Error("Could not load scenarios");
			const data = (await res.json()) as { scenarios?: BenchmarkScenarioSummary[] };
			return data.scenarios ?? [];
		})
		.catch((err) => {
			cache.delete(orgId);
			throw err;
		});
	cache.set(orgId, pending);
	return pending;
}

/** Case-insensitive match on title, category and description. */
export function filterScenarios(
	scenarios: BenchmarkScenarioSummary[],
	query: string,
): BenchmarkScenarioSummary[] {
	const q = query.trim().toLowerCase();
	if (!q) return scenarios;
	return scenarios.filter((s) =>
		[s.title, s.category, s.description].some((field) => field?.toLowerCase().includes(q)),
	);
}
