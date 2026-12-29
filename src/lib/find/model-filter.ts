import type { ModelAccessGap } from "./model-access";
import { matchesDiscoveryTasks, type DiscoveryTask } from "../features/model-registry/workflows/catalog/discovery-categories";

/**
 * One model filter for every picker (benchmark, Quick Compare, collections) and for the server.
 *
 * Layer 1, org: the organization's model access lists (creators and hosting providers, see
 * `model-access.ts`). Hard.
 * Layer 2, scenario: the scenario's discovery task. Soft: the picker shows how many it hides and
 * lets the person show them all, because catalog capability tags are incomplete.
 *
 * The server enforces layer 1 only.
 */

export interface ModelFilterLayers<M> {
	/** Layer 1: which of the org's model access lists hides the model, or null when it passes. */
	orgGap?: (model: M) => ModelAccessGap | null;
	/** Layer 2: the scenario's discovery tasks. Null or omitted means General (no task filter). */
	scenarioTasks?: readonly DiscoveryTask[] | null;
	discoveryCapabilitiesOf: (model: M) => readonly string[];
	/** Show models outside the scenario as well. Layer 1 still applies. */
	showAllScenario?: boolean;
}

export interface ModelFilterResult<M> {
	/** Models that pass layer 1: the most a picker may ever offer. */
	allowed: M[];
	/** Allowed models that also fit the scenario, or all allowed ones when showing all. */
	visible: M[];
	hiddenByOrg: number;
	/** Layer 1 split by the list that hid each model. */
	hiddenByOrgList: Record<ModelAccessGap, number>;
	/** Allowed models outside the scenario, whether or not they are currently shown. */
	outsideScenario: number;
}

export function filterModels<M>(models: readonly M[], layers: ModelFilterLayers<M>): ModelFilterResult<M> {
	const hiddenByOrgList: Record<ModelAccessGap, number> = { creator: 0, host: 0 };
	const allowed: M[] = [];
	for (const model of models) {
		const orgGap = layers.orgGap?.(model) ?? null;
		if (orgGap) {
			hiddenByOrgList[orgGap] += 1;
		} else {
			allowed.push(model);
		}
	}
	const tasks = layers.scenarioTasks;
	const fit = tasks?.length
		? allowed.filter((model) => matchesDiscoveryTasks(tasks, layers.discoveryCapabilitiesOf(model)))
		: allowed;
	return {
		allowed,
		visible: layers.showAllScenario ? allowed : fit,
		hiddenByOrg: hiddenByOrgList.creator + hiddenByOrgList.host,
		hiddenByOrgList,
		outsideScenario: allowed.length - fit.length,
	};
}
