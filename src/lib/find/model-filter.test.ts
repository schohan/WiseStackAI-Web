import { describe, expect, it } from "vitest";
import { filterModels } from "./model-filter";

interface Model {
	id: string;
	creator: string;
	discovery: string[];
}

const models: Model[] = [
	{ id: "chat-a", creator: "acme", discovery: ["chat"] },
	{ id: "chat-b", creator: "acme", discovery: ["chat"] },
	{ id: "embed-a", creator: "acme", discovery: ["embedding"] },
	{ id: "chat-denied", creator: "deepseek", discovery: ["chat"] },
];

const base = {
	discoveryCapabilitiesOf: (model: Model) => model.discovery,
};
const chatTasks = [{ id: "chat", label: "Chat", rules: [["chat"]] }];
const ids = (list: Model[]) => list.map((model) => model.id);

describe("filterModels", () => {
	it("passes everything with no layers set", () => {
		const result = filterModels(models, base);
		expect(ids(result.visible)).toEqual(ids(models));
		expect(result).toMatchObject({ hiddenByOrg: 0, outsideScenario: 0 });
	});

	it("layer 1 hides models the org has not approved", () => {
		const result = filterModels(models, { ...base, orgGap: (model) => (model.creator === "deepseek" ? "creator" : null) });
		expect(ids(result.allowed)).not.toContain("chat-denied");
		expect(result.hiddenByOrg).toBe(1);
		expect(result.hiddenByOrgList).toEqual({ creator: 1, host: 0 });
	});

	it("layer 2 narrows to the scenario but can show all, never past layer 1", () => {
		const scenario = filterModels(models, { ...base, scenarioTasks: chatTasks });
		expect(ids(scenario.visible)).toEqual(["chat-a", "chat-b", "chat-denied"]);
		expect(scenario.outsideScenario).toBe(1);
		const all = filterModels(models, { ...base, scenarioTasks: chatTasks, showAllScenario: true });
		expect(ids(all.visible)).toEqual(ids(models));
		expect(all.outsideScenario).toBe(1);
	});

	it("applies both layers together, counting each model once at the first layer that hides it", () => {
		const result = filterModels(models, {
			...base,
			orgGap: (model) => (model.creator === "deepseek" ? "host" : null),
			scenarioTasks: chatTasks,
		});
		expect(ids(result.visible)).toEqual(["chat-a", "chat-b"]);
		expect(result).toMatchObject({ hiddenByOrg: 1, hiddenByOrgList: { creator: 0, host: 1 }, outsideScenario: 1 });
	});
});
