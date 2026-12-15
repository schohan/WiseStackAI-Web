import { BENCHMARK_SCENARIO_SEEDS } from "../modules/benchmark-scenarios/benchmark-scenario.catalog";

const TITLES = new Map(BENCHMARK_SCENARIO_SEEDS.map((scenario) => [scenario.id, scenario.title]));

/**
 * The scenario's title for cards, results and briefs. An id the catalog no longer has shows as
 * itself; a missing id shows `fallback` ("General" for a Quick Compare, "No scenario" for an old benchmark).
 */
export function scenarioLabel(id: string | null | undefined, fallback = "General"): string {
	if (!id) return fallback;
	return TITLES.get(id) ?? id;
}
