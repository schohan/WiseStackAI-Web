import { describe, expect, it } from "vitest";
import { complianceGaps, filterModels, hasComplianceRequirements } from "./model-filter";

interface Model {
	id: string;
	creator: string;
	compliance?: { hipaa?: boolean; gdpr?: boolean; soc2?: boolean; dataResidency?: string[] };
	discovery: string[];
}

const models: Model[] = [
	{ id: "chat-hipaa", creator: "acme", compliance: { hipaa: true, dataResidency: ["EU"] }, discovery: ["chat"] },
	{ id: "chat-plain", creator: "acme", discovery: ["chat"] },
	{ id: "embed-hipaa", creator: "acme", compliance: { hipaa: true, dataResidency: ["eu"] }, discovery: ["embedding"] },
	{ id: "chat-denied", creator: "deepseek", compliance: { hipaa: true, dataResidency: ["EU"] }, discovery: ["chat"] },
];

const base = {
	complianceOf: (model: Model) => model.compliance,
	discoveryCapabilitiesOf: (model: Model) => model.discovery,
};
const chatTasks = [{ id: "chat", label: "Chat", rules: [["chat"]] }];
const ids = (list: Model[]) => list.map((model) => model.id);

describe("complianceGaps", () => {
	it("lists what a model lacks, matching regions without case", () => {
		expect(complianceGaps({ hipaa: true, dataResidency: ["eu"] }, { hipaa: true, dataResidency: ["EU"] })).toEqual([]);
		expect(complianceGaps(undefined, { hipaa: true, soc2: true, dataResidency: ["US"] })).toEqual([
			"HIPAA",
			"SOC 2",
			"data residency US",
		]);
		expect(complianceGaps(undefined, null)).toEqual([]);
		expect(hasComplianceRequirements({ hipaa: false, dataResidency: [] })).toBe(false);
		expect(hasComplianceRequirements({ gdpr: true })).toBe(true);
	});
});

describe("filterModels", () => {
	it("passes everything with no layers set", () => {
		const result = filterModels(models, base);
		expect(ids(result.visible)).toEqual(ids(models));
		expect(result).toMatchObject({ hiddenByOrg: 0, hiddenByProject: 0, outsideScenario: 0 });
	});

	it("layer 1 hides models the org has not approved", () => {
		const result = filterModels(models, { ...base, orgGap: (model) => (model.creator === "deepseek" ? "creator" : null) });
		expect(ids(result.allowed)).not.toContain("chat-denied");
		expect(result.hiddenByOrg).toBe(1);
		expect(result.hiddenByOrgList).toEqual({ creator: 1, host: 0 });
	});

	it("layer 2 hides models that miss the project's compliance requirements", () => {
		const result = filterModels(models, { ...base, compliance: { hipaa: true, dataResidency: ["EU"] } });
		expect(ids(result.allowed)).toEqual(["chat-hipaa", "embed-hipaa", "chat-denied"]);
		expect(result.hiddenByProject).toBe(1);
	});

	it("layer 3 narrows to the scenario but can show all, never past layers 1 and 2", () => {
		const scenario = filterModels(models, { ...base, scenarioTasks: chatTasks });
		expect(ids(scenario.visible)).toEqual(["chat-hipaa", "chat-plain", "chat-denied"]);
		expect(scenario.outsideScenario).toBe(1);
		const all = filterModels(models, { ...base, scenarioTasks: chatTasks, showAllScenario: true });
		expect(ids(all.visible)).toEqual(ids(models));
		expect(all.outsideScenario).toBe(1);
	});

	it("applies all three layers together, counting each model once at the first layer that hides it", () => {
		const result = filterModels(models, {
			...base,
			orgGap: (model) => (model.creator === "deepseek" ? "host" : null),
			compliance: { hipaa: true },
			scenarioTasks: chatTasks,
		});
		expect(ids(result.visible)).toEqual(["chat-hipaa"]);
		expect(result).toMatchObject({ hiddenByOrg: 1, hiddenByOrgList: { creator: 0, host: 1 }, hiddenByProject: 1, outsideScenario: 1 });
	});
});
