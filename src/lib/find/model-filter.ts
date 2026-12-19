import type { ModelAccessGap } from "./model-access";
import { matchesDiscoveryTasks, type DiscoveryTask } from "../features/model-registry/workflows/catalog/discovery-categories";

/**
 * One model filter for every picker (benchmark, Quick Compare, collections) and for the server.
 *
 * Layer 1, org: the organization's model access lists (creators and hosting providers, see
 * `model-access.ts`). Hard.
 * Layer 2, project: the project's compliance requirements. Hard.
 * Layer 3, scenario: the scenario's discovery task. Soft: the picker shows how many it hides and
 * lets the person show them all, because catalog capability tags are incomplete.
 *
 * The server enforces layers 1 and 2 only.
 */

export interface ModelComplianceFacts {
	hipaa?: boolean;
	gdpr?: boolean;
	soc2?: boolean;
	dataResidency?: string[];
}

export interface ComplianceRequirementsInput {
	hipaa?: boolean;
	gdpr?: boolean;
	soc2?: boolean;
	dataResidency?: string[];
}

/** What a model lacks against the project's requirements, in words ("HIPAA", "data residency EU"). Empty when it passes. */
export function complianceGaps(
	model: ModelComplianceFacts | undefined,
	required: ComplianceRequirementsInput | null | undefined,
): string[] {
	if (!required) return [];
	const facts = model ?? {};
	const gaps: string[] = [];
	if (required.hipaa && !facts.hipaa) gaps.push("HIPAA");
	if (required.gdpr && !facts.gdpr) gaps.push("GDPR");
	if (required.soc2 && !facts.soc2) gaps.push("SOC 2");
	const regions = (facts.dataResidency ?? []).map((region) => region.toLowerCase());
	for (const region of required.dataResidency ?? []) {
		if (!regions.includes(region.toLowerCase())) gaps.push(`data residency ${region}`);
	}
	return gaps;
}

/** How many active models share the same listed compliance, so the page can count matches as boxes change. */
export interface ComplianceProfile {
	facts: ModelComplianceFacts;
	count: number;
}

/** A model the project has chosen or approved, with what the registry lists for it. */
export interface ComplianceModelInUse {
	/** The model choice's or benchmark's name. */
	name: string;
	model: string;
	kind: "chosen" | "approved";
	facts: ModelComplianceFacts;
}

export interface ComplianceOptions {
	profiles: ComplianceProfile[];
	/** Regions the registry lists for any active model. */
	regions: string[];
	inUse: ComplianceModelInUse[];
}

/** What requiring `required` would do: how many active models pass, and which models in use would not. */
export function complianceEffect(options: ComplianceOptions, required: ComplianceRequirementsInput) {
	const total = options.profiles.reduce((sum, profile) => sum + profile.count, 0);
	const meeting = options.profiles
		.filter((profile) => complianceGaps(profile.facts, required).length === 0)
		.reduce((sum, profile) => sum + profile.count, 0);
	const failing = options.inUse.flatMap((row) => {
		const gaps = complianceGaps(row.facts, required);
		return gaps.length > 0 ? [{ ...row, gaps }] : [];
	});
	return { total, meeting, failing };
}

/** Groups models by their listed compliance. */
export function complianceProfiles(models: readonly (ModelComplianceFacts | undefined)[]): ComplianceProfile[] {
	const groups = new Map<string, ComplianceProfile>();
	for (const model of models) {
		const facts = {
			hipaa: model?.hipaa === true,
			gdpr: model?.gdpr === true,
			soc2: model?.soc2 === true,
			dataResidency: [...(model?.dataResidency ?? [])].sort(),
		};
		const key = JSON.stringify(facts);
		const group = groups.get(key);
		if (group) group.count += 1;
		else groups.set(key, { facts, count: 1 });
	}
	return [...groups.values()];
}

/** True when the project asks for anything, so the picker can say the list is filtered. */
export function hasComplianceRequirements(required: ComplianceRequirementsInput | null | undefined): boolean {
	return Boolean(required && (required.hipaa || required.gdpr || required.soc2 || required.dataResidency?.length));
}

export interface ModelFilterLayers<M> {
	/** Layer 1: which of the org's model access lists hides the model, or null when it passes. */
	orgGap?: (model: M) => ModelAccessGap | null;
	/** Layer 2: the project's compliance requirements. */
	compliance?: ComplianceRequirementsInput | null;
	complianceOf: (model: M) => ModelComplianceFacts | undefined;
	/** Layer 3: the scenario's discovery tasks. Null or omitted means General (no task filter). */
	scenarioTasks?: readonly DiscoveryTask[] | null;
	discoveryCapabilitiesOf: (model: M) => readonly string[];
	/** Show models outside the scenario as well. Layers 1 and 2 still apply. */
	showAllScenario?: boolean;
}

export interface ModelFilterResult<M> {
	/** Models that pass layers 1 and 2: the most a picker may ever offer. */
	allowed: M[];
	/** Allowed models that also fit the scenario, or all allowed ones when showing all. */
	visible: M[];
	hiddenByOrg: number;
	/** Layer 1 split by the list that hid each model. */
	hiddenByOrgList: Record<ModelAccessGap, number>;
	hiddenByProject: number;
	/** Allowed models outside the scenario, whether or not they are currently shown. */
	outsideScenario: number;
}

export function filterModels<M>(models: readonly M[], layers: ModelFilterLayers<M>): ModelFilterResult<M> {
	const hiddenByOrgList: Record<ModelAccessGap, number> = { creator: 0, host: 0 };
	let hiddenByProject = 0;
	const allowed: M[] = [];
	for (const model of models) {
		const orgGap = layers.orgGap?.(model) ?? null;
		if (orgGap) {
			hiddenByOrgList[orgGap] += 1;
		} else if (complianceGaps(layers.complianceOf(model), layers.compliance).length > 0) {
			hiddenByProject += 1;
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
		hiddenByProject,
		outsideScenario: allowed.length - fit.length,
	};
}
