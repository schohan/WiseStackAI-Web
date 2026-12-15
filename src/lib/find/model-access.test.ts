import { describe, expect, it } from "vitest";
import {
	allowedHosts,
	hostIdFromEndpoint,
	modelAccessGap,
	pricedHost,
	readModelAccess,
	type ModelAccess,
	type ModelAccessFacts,
} from "./model-access";

const bedrock = { id: "amazon-bedrock", name: "Amazon Bedrock", inputPer1m: 3, outputPer1m: 15 };
const together = { id: "together", name: "Together", inputPer1m: 1, outputPer1m: 2 };
const claude: ModelAccessFacts = { creatorSlug: "anthropic", hosts: [bedrock] };
const llama: ModelAccessFacts = { creatorSlug: "meta-llama", hosts: [bedrock, together] };
const deepseek: ModelAccessFacts = { creatorSlug: "deepseek", hosts: [together] };
const unknownHosts: ModelAccessFacts = { creatorSlug: "openai" };

const access = (creators: Partial<ModelAccess["creators"]>, hosts: Partial<ModelAccess["hosts"]> = {}): ModelAccess => ({
	creators: { mode: "deny", ids: [], ...creators },
	hosts: { mode: "deny", ids: [], ...hosts },
});

describe("modelAccessGap", () => {
	it("passes everything with no lists", () => {
		for (const model of [claude, llama, deepseek, unknownHosts]) expect(modelAccessGap(model, access({}))).toBeNull();
		expect(modelAccessGap(deepseek, null)).toBeNull();
	});

	it("applies a creator deny list and a creator allow list", () => {
		expect(modelAccessGap(deepseek, access({ ids: ["deepseek"] }))).toBe("creator");
		expect(modelAccessGap(claude, access({ ids: ["deepseek"] }))).toBeNull();
		expect(modelAccessGap(claude, access({ mode: "allow", ids: ["anthropic"] }))).toBeNull();
		expect(modelAccessGap(llama, access({ mode: "allow", ids: ["anthropic"] }))).toBe("creator");
	});

	it("passes a model when any of its hosts is allowed, and fails unknown hosts", () => {
		const onlyBedrock = access({}, { mode: "allow", ids: ["amazon-bedrock"] });
		expect(modelAccessGap(llama, onlyBedrock)).toBeNull();
		expect(modelAccessGap(deepseek, onlyBedrock)).toBe("host");
		expect(modelAccessGap(unknownHosts, onlyBedrock)).toBe("host");
		expect(modelAccessGap(unknownHosts, access({}, { ids: ["together"] }))).toBe("host");
		expect(modelAccessGap(llama, access({}, { ids: ["together"] }))).toBeNull();
	});

	it("reports the creator first when both lists fail", () => {
		expect(modelAccessGap(deepseek, access({ ids: ["deepseek"] }, { mode: "allow", ids: ["amazon-bedrock"] }))).toBe("creator");
	});
});

describe("allowedHosts and pricedHost", () => {
	it("lists allowed hosts and prices at the cheapest one", () => {
		expect(allowedHosts(llama, access({}))).toBeNull();
		expect(allowedHosts(llama, access({}, { ids: ["amazon-bedrock"] }))).toEqual([together]);
		expect(pricedHost(llama, access({}, { mode: "allow", ids: ["amazon-bedrock", "together"] }))).toEqual(together);
		expect(pricedHost(llama, access({}))).toBeNull();
	});
});

describe("hostIdFromEndpoint and readModelAccess", () => {
	it("takes OpenRouter's slug from the tag, else slugs the name", () => {
		expect(hostIdFromEndpoint("amazon-bedrock/us-east-1", "Amazon Bedrock")).toBe("amazon-bedrock");
		expect(hostIdFromEndpoint("", "Google Vertex")).toBe("google-vertex");
	});

	it("normalizes ids and rejects malformed input", () => {
		expect(readModelAccess({ creators: { mode: "deny", ids: [" DeepSeek ", "deepseek"] } })).toEqual({
			creators: { mode: "deny", ids: ["deepseek"] },
			hosts: { mode: "deny", ids: [] },
		});
		expect(readModelAccess(undefined)?.creators.ids).toEqual([]);
		expect(readModelAccess({ creators: { mode: "block", ids: [] } })).toBeNull();
		expect(readModelAccess({ hosts: { mode: "allow", ids: ["bad id!"] } })).toBeNull();
		expect(readModelAccess([])).toBeNull();
	});
});
